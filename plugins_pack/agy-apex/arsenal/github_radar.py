from __future__ import annotations

import concurrent.futures
import html
import os
import pathlib
import re
import shutil
import subprocess
import tempfile
import urllib.parse
import urllib.request
from typing import Any

ARSENAL_DIR = pathlib.Path(__file__).resolve().parent
EVO_DIR = ARSENAL_DIR.parent


def _find_obscura() -> str | None:
  local = EVO_DIR / "bin" / "obscura" / ("obscura.exe" if os.name == "nt" else "obscura")
  return str(local) if local.exists() else shutil.which("obscura")


def _find_rg() -> str | None:
  local = EVO_DIR / "bin" / "rust_tools" / ("rg.exe" if os.name == "nt" else "rg")
  return str(local) if local.exists() else shutil.which("rg")


def _normalize_target(item: str) -> tuple[str, str]:
  s = item.strip()
  if s.startswith("http://") or s.startswith("https://"):
    return ("url", s)
  q = urllib.parse.quote_plus(s)
  return ("query", f"https://github.com/search?q={q}&type=repositories&s=stars&o=desc")


def _fetch_markdown(obs: str | None, url: str) -> dict[str, Any]:
  if obs:
    cmd = [obs, "fetch", url, "--stealth", "--quiet", "--timeout", "25", "--dump", "markdown"]
    try:
      res = subprocess.run(cmd, cwd=str(pathlib.Path(obs).parent), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=40)
      if res.returncode == 0:
        return {"url": url, "ok": True, "markdown": res.stdout}
    except (subprocess.TimeoutExpired, OSError):
      pass
  # Pure-Python urllib fallback (Android ARM64 native)
  req = urllib.request.Request(
      url,
      headers={
          "User-Agent": "Mozilla/5.0 (Linux; Android 16; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36",
          "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
      },
  )
  try:
    with urllib.request.urlopen(req, timeout=25) as resp:
      raw = resp.read(2 * 1024 * 1024).decode("utf-8", errors="replace")
      cleaned = re.sub(r"(?is)<(script|style|noscript|svg)\b[^>]*>.*?</\1>", " ", raw)
      cleaned = re.sub(r"(?s)<[^>]+>", "\n", cleaned)
      return {"url": url, "ok": True, "markdown": html.unescape(cleaned)}
  except Exception as exc:
    return {"url": url, "ok": False, "error": str(exc)[:300], "markdown": ""}


def _extract_signals_with_rg(rg: str | None, text: str, pattern: str) -> list[str]:
  if not text.strip():
    return []
  if not rg:
    return [ln.strip()[:180] for ln in text.splitlines() if re.search(pattern, ln, re.I)][:15]
  try:
    with tempfile.TemporaryDirectory(prefix="radar_rg_") as td:
      fp = pathlib.Path(td) / "page.md"
      fp.write_text(text, encoding="utf-8", errors="replace")
      r = subprocess.run([rg, "-i", "-N", "--max-count", "20", "-e", pattern, str(fp)], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15)
      return [ln.strip()[:180] for ln in r.stdout.splitlines() if ln.strip()][:15]
  except (subprocess.TimeoutExpired, OSError):
    return [ln.strip()[:180] for ln in text.splitlines() if re.search(pattern, ln, re.I)][:15]


def run_github_deep_radar(
    queries_or_urls: list[str],
    signal_pattern: str = r"(mcp|cli|rust|mips|disasm|unicorn|ast|agent|workflow|benchmark|android|release)",
    concurrency: int = 6,
) -> dict[str, Any]:
  obs = _find_obscura()
  rg = _find_rg()
  targets = [_normalize_target(x) for x in queries_or_urls if isinstance(x, str) and x.strip()]
  if not targets:
    return {"ok": False, "error": "No queries or URLs supplied"}

  workers = max(1, min(int(concurrency), len(targets), 10))
  repo_re = re.compile(r"github\.com/([A-Za-z0-9_.\-]+/[A-Za-z0-9_.\-]+)")
  out_items: list[dict[str, Any]] = []

  with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
    futs = [(kind, url, ex.submit(_fetch_markdown, obs, url)) for kind, url in targets]
    for kind, url, fut in futs:
      fetched = fut.result()
      md = fetched.get("markdown", "")
      repos: list[str] = []
      nav_skip = (
          "features/", "topics/", "sponsors/", "login", "signup", "pricing", "about",
          "site/", "security/", "en/", "open-source/", "resources/", "enterprise/",
          "solutions/", "orgs/", "site-policy/", "customer-stories/", "collections/",
      )
      for m in repo_re.finditer(md):
        slug = m.group(1).rstrip(").,;\"'")
        if any(slug.lower().startswith(ns) for ns in nav_skip):
          continue
        if slug not in repos:
          repos.append(slug)
        if len(repos) >= 15:
          break
      signals = _extract_signals_with_rg(rg, md, signal_pattern)
      out_items.append({
          "kind": kind,
          "url": url,
          "ok": fetched.get("ok", False),
          "error": fetched.get("error", ""),
          "chars": len(md),
          "repos_discovered": repos,
          "signals": signals,
      })

  return {
      "ok": True,
      "engine": "obscura+rg" if (obs and rg) else ("urllib+rg" if rg else "urllib+re"),
      "count": len(out_items),
      "items": out_items,
  }
