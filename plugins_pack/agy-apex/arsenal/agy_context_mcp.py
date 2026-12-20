from __future__ import annotations

import argparse
import ast
import concurrent.futures
import datetime
import fnmatch
import html
import json
import os
import pathlib
import re
import shutil
import sqlite3
import subprocess
import sys
import urllib.parse
import urllib.request
from typing import Any

ARSENAL_DIR = pathlib.Path(__file__).resolve().parent
EVO_DIR = ARSENAL_DIR.parent


def _default_memory_db() -> pathlib.Path:
  env_db = os.environ.get("AGY_MEMORY_DB", "").strip()
  if env_db:
    return pathlib.Path(env_db)
  home = pathlib.Path(os.environ.get("HOME") or str(pathlib.Path.home()))
  return home / ".gemini" / "agy_memory.db"


MEMORY_DB = _default_memory_db()

SKIP_DIRS = {
    ".git", ".hg", ".svn", "node_modules", "__pycache__", ".pytest_cache",
    ".mypy_cache", ".ruff_cache", ".venv", ".venv_tools", "venv", "dist",
    "build", "target", "bin", "tmp", "archive_nami", "releases",
}

SKIP_FILES = {
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
    "Cargo.lock", "poetry.lock", "uv.lock",
}

BINARY_EXTS = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".svgz",
    ".zip", ".tar", ".gz", ".7z", ".rar", ".iso", ".bin", ".exe", ".dll",
    ".so", ".dylib", ".pyd", ".pyc", ".o", ".a", ".lib", ".pdb", ".wasm",
    ".mp3", ".wav", ".flac", ".ogg", ".mp4", ".mkv", ".avi", ".pdf",
    ".ttf", ".otf", ".woff", ".woff2", ".db", ".db-wal", ".db-shm", ".sqlite",
    ".apk", ".dex", ".jar",
}

TEXT_CODE_EXTS = {
    ".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
    ".rs", ".go", ".c", ".h", ".cpp", ".hpp", ".cc", ".cs",
    ".java", ".kt", ".kts", ".ps1", ".sh", ".bash", ".xml", ".gradle",
    ".json", ".toml", ".yaml", ".yml", ".md", ".sql", ".html", ".css",
}

NON_PY_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("js_fn", re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(")),
    ("js_cls", re.compile(r"^\s*(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_$]+)\b")),
    ("js_arrow", re.compile(r"^\s*(?:export\s+)?(?:const|let)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s+)?\([^)]*\)\s*=>")),
    ("rs_item", re.compile(r"^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:fn|struct|enum|trait|impl)\s+([A-Za-z0-9_]+)")),
    ("go_item", re.compile(r"^\s*(?:func(?:\s*\([^)]*\))?\s+|type\s+)([A-Za-z0-9_]+)")),
    ("java_cls", re.compile(r"^\s*(?:public|private|protected)?\s*(?:static\s+)?(?:final\s+)?(?:abstract\s+)?(?:class|interface|enum|record)\s+([A-Za-z0-9_]+)")),
    ("kt_fn", re.compile(r"^\s*(?:(?:public|private|protected|internal|override|suspend|inline)\s+)*fun\s+(?:<[^>]+>\s+)?([A-Za-z0-9_]+)\s*\(")),
    ("c_fn", re.compile(r"^(?:static\s+|inline\s+|extern\s+|const\s+)*[A-Za-z_][A-Za-z0-9_*\s]+\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;]*\)\s*\{?\s*$")),
    ("sh_fn", re.compile(r"^\s*(?:function\s+)?([A-Za-z_][A-Za-z0-9_-]*)\s*\(\s*\)\s*\{")),
]


def _find_obscura_exe() -> str | None:
  local = EVO_DIR / "bin" / "obscura" / ("obscura.exe" if os.name == "nt" else "obscura")
  if local.exists():
    return str(local)
  return shutil.which("obscura")


def _find_rust_tool(name: str) -> str | None:
  exe_name = f"{name}.exe" if os.name == "nt" and not name.endswith(".exe") else name
  local = EVO_DIR / "bin" / "rust_tools" / exe_name
  if local.exists():
    return str(local)
  return shutil.which(exe_name) or shutil.which(name)


def _is_local_url(url: str) -> bool:
  try:
    host = (urllib.parse.urlparse(url).hostname or "").lower()
  except Exception:
    return False
  return host in ("localhost", "127.0.0.1", "::1") or host.startswith("192.168.") or host.startswith("10.")


def _iter_files(root: pathlib.Path, max_files: int = 400) -> list[pathlib.Path]:
  found: list[pathlib.Path] = []
  if root.is_file():
    return [root]
  for dirpath, dirnames, filenames in os.walk(root):
    dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.startswith(".git"))
    for fname in sorted(filenames):
      if fname in SKIP_FILES:
        continue
      p = pathlib.Path(dirpath) / fname
      if p.suffix.lower() in BINARY_EXTS:
        continue
      found.append(p)
      if len(found) >= max_files:
        return found
  return found


def _extract_py_symbols(src: str) -> list[dict[str, Any]]:
  try:
    tree = ast.parse(src)
  except SyntaxError as exc:
    return [{"kind": "syntax_error", "name": str(exc.msg), "start": exc.lineno or 1, "end": exc.lineno or 1}]
  symbols: list[dict[str, Any]] = []
  for node in tree.body:
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
      start = min([node.lineno] + [d.lineno for d in node.decorator_list])
      end = getattr(node, "end_lineno", node.lineno) or node.lineno
      kind = "async def" if isinstance(node, ast.AsyncFunctionDef) else "def"
      symbols.append({"kind": kind, "name": node.name, "start": start, "end": end})
    elif isinstance(node, ast.ClassDef):
      start = min([node.lineno] + [d.lineno for d in node.decorator_list])
      end = getattr(node, "end_lineno", node.lineno) or node.lineno
      symbols.append({"kind": "class", "name": node.name, "start": start, "end": end})
      for child in node.body:
        if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
          c_start = min([child.lineno] + [d.lineno for d in child.decorator_list])
          c_end = getattr(child, "end_lineno", child.lineno) or child.lineno
          c_kind = "async method" if isinstance(child, ast.AsyncFunctionDef) else "method"
          symbols.append({"kind": c_kind, "name": f"{node.name}.{child.name}", "start": c_start, "end": c_end})
  return symbols


def _extract_generic_symbols(lines: list[str], ext: str) -> list[dict[str, Any]]:
  symbols: list[dict[str, Any]] = []
  if ext == ".md":
    for idx, line in enumerate(lines, 1):
      if line.startswith("#"):
        heading = line.lstrip("#").strip()
        if heading:
          symbols.append({"kind": "heading", "name": heading[:60], "start": idx, "end": idx})
    return symbols[:40]
  for idx, line in enumerate(lines, 1):
    for kind, pat in NON_PY_PATTERNS:
      m = pat.match(line)
      if m:
        name = m.group(1)
        if name not in ("if", "for", "while", "switch", "catch", "return"):
          symbols.append({"kind": kind, "name": name, "start": idx, "end": idx})
        break
  return symbols


def tool_ast_code_map(root_path: str, max_files: int = 200, include_ext: str = "") -> dict[str, Any]:
  root = pathlib.Path(root_path).expanduser().resolve()
  if not root.exists():
    return {"ok": False, "error": f"Path not found: {root}"}
  ext_filter = {e.strip().lower() for e in include_ext.split(",") if e.strip()} if include_ext else None
  files = _iter_files(root, max_files=max(1, min(int(max_files), 1000)))

  out_lines: list[str] = [f"# AST Code Map: {root.as_posix()}"]
  total_source_chars = 0
  indexed_files = 0
  total_symbols = 0

  for fpath in files:
    ext = fpath.suffix.lower()
    if ext_filter and ext not in ext_filter:
      continue
    if not ext_filter and ext not in TEXT_CODE_EXTS:
      continue
    try:
      text = fpath.read_text(encoding="utf-8", errors="replace")
    except Exception:
      continue
    total_source_chars += len(text)
    lines = text.splitlines()
    rel = fpath.relative_to(root).as_posix() if root.is_dir() else fpath.name
    syms = _extract_py_symbols(text) if ext == ".py" else _extract_generic_symbols(lines, ext)
    indexed_files += 1
    total_symbols += len(syms)
    sym_summary = ", ".join(
        f"{s['name']}:L{s['start']}-{s['end']}" if s["end"] > s["start"] else f"{s['name']}:L{s['start']}"
        for s in syms[:36]
    )
    if len(syms) > 36:
      sym_summary += f", ... (+{len(syms) - 36} more)"
    out_lines.append(f"- **{rel}** ({len(lines)} lines): {sym_summary or '(no top-level symbols)'}")

  map_text = "\n".join(out_lines)
  savings_pct = round(100.0 * (1.0 - (len(map_text) / max(1, total_source_chars))), 1)
  return {
      "ok": True,
      "root": root.as_posix(),
      "indexed_files": indexed_files,
      "total_symbols": total_symbols,
      "source_chars": total_source_chars,
      "map_chars": len(map_text),
      "token_savings_est_pct": max(0.0, savings_pct),
      "map": map_text,
  }


def tool_surgical_slice(file_path: str, symbol_name: str, context_lines: int = 2) -> dict[str, Any]:
  p = pathlib.Path(file_path).expanduser().resolve()
  if not p.is_file():
    return {"ok": False, "error": f"File not found: {p}"}
  text = p.read_text(encoding="utf-8", errors="replace")
  lines = text.splitlines()
  ext = p.suffix.lower()
  ctx = max(0, min(int(context_lines), 20))

  start_line = None
  end_line = None
  matched_name = ""

  if ext == ".py":
    for s in _extract_py_symbols(text):
      if s["name"] == symbol_name or s["name"].endswith("." + symbol_name):
        start_line, end_line, matched_name = s["start"], s["end"], s["name"]
        break
  else:
    for s in _extract_generic_symbols(lines, ext):
      if s["name"] == symbol_name:
        start_line, matched_name = s["start"], s["name"]
        depth = 0
        seen_brace = False
        end_line = min(len(lines), start_line + 80)
        for i in range(start_line - 1, min(len(lines), start_line + 400)):
          ln = lines[i]
          if "{" in ln:
            seen_brace = True
            depth += ln.count("{")
          if "}" in ln:
            depth -= ln.count("}")
          if seen_brace and depth <= 0:
            end_line = i + 1
            break
        break

  if start_line is None or end_line is None:
    return {"ok": False, "error": f"Symbol {symbol_name!r} not found in {p.name}"}

  lo = max(1, start_line - ctx)
  hi = min(len(lines), end_line + ctx)
  numbered = "\n".join(f"{ln_no:>5}: {lines[ln_no - 1]}" for ln_no in range(lo, hi + 1))
  return {
      "ok": True,
      "file": p.as_posix(),
      "symbol": matched_name,
      "start_line": lo,
      "end_line": hi,
      "total_file_lines": len(lines),
      "code": numbered,
  }


def tool_repo_digest(root_path: str, include_globs: list[str] | None = None, max_chars: int = 60000) -> dict[str, Any]:
  root = pathlib.Path(root_path).expanduser().resolve()
  if not root.exists():
    return {"ok": False, "error": f"Path not found: {root}"}
  budget = max(2000, min(int(max_chars), 250000))
  files = _iter_files(root, max_files=500)
  priority_names = {"README.md", "AGENTS.md", "GEMINI.md", "plugin.json", "mcp_config.json", "SKILL.md", "pyproject.toml", "package.json", "Cargo.toml"}

  def sort_key(fp: pathlib.Path) -> tuple[int, str]:
    rel = fp.relative_to(root).as_posix() if root.is_dir() else fp.name
    pri = 0 if fp.name in priority_names else (1 if fp.suffix.lower() in (".py", ".ts", ".js", ".rs", ".go", ".java", ".kt") else 2)
    return (pri, rel)

  filtered: list[pathlib.Path] = []
  for fp in sorted(files, key=sort_key):
    rel = fp.relative_to(root).as_posix() if root.is_dir() else fp.name
    if include_globs:
      if not any(fnmatch.fnmatch(rel, g) or fnmatch.fnmatch(fp.name, g) for g in include_globs):
        continue
    elif fp.suffix.lower() not in TEXT_CODE_EXTS:
      continue
    filtered.append(fp)

  tree_lines = [f"- {fp.relative_to(root).as_posix() if root.is_dir() else fp.name}" for fp in filtered[:200]]
  sections: list[str] = [
      f"# Repo Digest: {root.as_posix()}",
      f"Files matched: {len(filtered)}",
      "## File Tree",
      "\n".join(tree_lines),
      "## Contents",
  ]
  used = sum(len(s) + 1 for s in sections)
  included_count = 0
  truncated = False

  for fp in filtered:
    try:
      content = fp.read_text(encoding="utf-8", errors="replace")
    except Exception:
      continue
    rel = fp.relative_to(root).as_posix() if root.is_dir() else fp.name
    block = f"\n### FILE: {rel}\n```\n{content}\n```\n"
    if used + len(block) > budget:
      remaining = budget - used - 120
      if remaining > 400:
        sections.append(f"\n### FILE: {rel} (truncated)\n```\n{content[:remaining]}\n... [TRUNCATED]\n```\n")
        included_count += 1
      truncated = True
      break
    sections.append(block)
    used += len(block)
    included_count += 1

  digest = "\n".join(sections)
  return {
      "ok": True,
      "root": root.as_posix(),
      "files_matched": len(filtered),
      "files_included": included_count,
      "chars": len(digest),
      "est_tokens": max(1, len(digest) // 4),
      "truncated": truncated,
      "digest": digest,
  }


def _open_memory_db(db_path: pathlib.Path = MEMORY_DB) -> sqlite3.Connection:
  db_path.parent.mkdir(parents=True, exist_ok=True)
  conn = sqlite3.connect(str(db_path), timeout=10.0)
  try:
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS memories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          project TEXT NOT NULL,
          topic TEXT NOT NULL,
          key TEXT NOT NULL,
          summary TEXT NOT NULL,
          tags TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL,
          UNIQUE(project, topic, key)
        );
        """
    )
    conn.execute(
        """
        CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
          project, topic, key, summary, tags,
          content='memories',
          content_rowid='id'
        );
        """
    )
    conn.executescript(
        """
        CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
          INSERT INTO memories_fts(rowid, project, topic, key, summary, tags)
          VALUES (new.id, new.project, new.topic, new.key, new.summary, new.tags);
        END;
        CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
          INSERT INTO memories_fts(memories_fts, rowid, project, topic, key, summary, tags)
          VALUES ('delete', old.id, old.project, old.topic, old.key, old.summary, old.tags);
        END;
        CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
          INSERT INTO memories_fts(memories_fts, rowid, project, topic, key, summary, tags)
          VALUES ('delete', old.id, old.project, old.topic, old.key, old.summary, old.tags);
          INSERT INTO memories_fts(rowid, project, topic, key, summary, tags)
          VALUES (new.id, new.project, new.topic, new.key, new.summary, new.tags);
        END;
        """
    )
  except Exception:
    conn.close()
    raise
  return conn


def tool_memory_store(project: str, topic: str, key: str, summary: str, tags: str = "", db_path: pathlib.Path = MEMORY_DB) -> dict[str, Any]:
  now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
  conn = _open_memory_db(db_path)
  try:
    conn.execute(
        """
        INSERT INTO memories(project, topic, key, summary, tags, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(project, topic, key) DO UPDATE SET
          summary = excluded.summary,
          tags = excluded.tags,
          updated_at = excluded.updated_at
        """,
        (project.strip(), topic.strip(), key.strip(), summary.strip(), tags.strip(), now),
    )
    conn.commit()
    row = conn.execute(
        "SELECT id, updated_at FROM memories WHERE project=? AND topic=? AND key=?",
        (project.strip(), topic.strip(), key.strip()),
    ).fetchone()
    return {"ok": True, "id": row[0], "project": project.strip(), "topic": topic.strip(), "key": key.strip(), "updated_at": row[1]}
  finally:
    conn.close()


def _sanitize_fts_query(raw: str) -> str:
  tokens = re.findall(r"[A-Za-z0-9_\u0400-\u04FF]+", raw)
  if not tokens:
    return ""
  return " OR ".join(f'"{t}"*' for t in tokens[:10])


def tool_memory_recall(query: str = "", project: str = "", limit: int = 8, db_path: pathlib.Path = MEMORY_DB) -> dict[str, Any]:
  lim = max(1, min(int(limit), 50))
  conn = _open_memory_db(db_path)
  try:
    fts_q = _sanitize_fts_query(query)
    if fts_q:
      if project.strip():
        rows = conn.execute(
            """
            SELECT m.id, m.project, m.topic, m.key, m.summary, m.tags, m.updated_at
            FROM memories_fts f JOIN memories m ON m.id = f.rowid
            WHERE memories_fts MATCH ? AND m.project = ?
            ORDER BY bm25(memories_fts), m.updated_at DESC LIMIT ?
            """,
            (fts_q, project.strip(), lim),
        ).fetchall()
      else:
        rows = conn.execute(
            """
            SELECT m.id, m.project, m.topic, m.key, m.summary, m.tags, m.updated_at
            FROM memories_fts f JOIN memories m ON m.id = f.rowid
            WHERE memories_fts MATCH ?
            ORDER BY bm25(memories_fts), m.updated_at DESC LIMIT ?
            """,
            (fts_q, lim),
        ).fetchall()
    else:
      if project.strip():
        rows = conn.execute(
            "SELECT id, project, topic, key, summary, tags, updated_at FROM memories WHERE project=? ORDER BY updated_at DESC LIMIT ?",
            (project.strip(), lim),
        ).fetchall()
      else:
        rows = conn.execute(
            "SELECT id, project, topic, key, summary, tags, updated_at FROM memories ORDER BY updated_at DESC LIMIT ?",
            (lim,),
        ).fetchall()
    items = [
        {"id": r[0], "project": r[1], "topic": r[2], "key": r[3], "summary": r[4], "tags": r[5], "updated_at": r[6]}
        for r in rows
    ]
    return {"ok": True, "count": len(items), "items": items}
  finally:
    conn.close()


def _html_to_readable(raw_html: str, dump: str) -> str:
  if dump == "html":
    return raw_html
  if dump == "links":
    links = re.findall(r'href=["\'](https?://[^"\']+|/[^"\']+)["\']', raw_html, re.I)
    seen: set[str] = set()
    uniq: list[str] = []
    for l in links:
      if l not in seen:
        seen.add(l)
        uniq.append(l)
    return "\n".join(uniq[:200])
  cleaned = re.sub(r"(?is)<(script|style|noscript|svg|head)\b[^>]*>.*?</\1>", " ", raw_html)
  cleaned = re.sub(r"(?i)<br\s*/?>|</(p|div|li|tr|h[1-6]|section|article)>", "\n", cleaned)
  cleaned = re.sub(r"(?s)<[^>]+>", " ", cleaned)
  cleaned = html.unescape(cleaned)
  lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in cleaned.splitlines()]
  return "\n".join(ln for ln in lines if ln)


def _urllib_fetch_one(url: str, dump: str, max_chars: int) -> dict[str, Any]:
  req = urllib.request.Request(
      url,
      headers={
          "User-Agent": "Mozilla/5.0 (Linux; Android 16; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
      },
  )
  try:
    with urllib.request.urlopen(req, timeout=25) as resp:
      raw = resp.read(2 * 1024 * 1024)
      ctype = (resp.headers.get("Content-Type") or "").lower()
      text = raw.decode("utf-8", errors="replace")
      if "html" in ctype or text.lstrip().lower().startswith(("<!doctype", "<html")):
        body = _html_to_readable(text, dump)
      else:
        body = text
      truncated = len(body) > max_chars
      return {"url": url, "ok": True, "engine": "urllib_fallback", "chars": len(body), "truncated": truncated, "content": body[:max_chars]}
  except Exception as exc:
    return {"url": url, "ok": False, "engine": "urllib_fallback", "error": str(exc)[:400]}


def _obscura_fetch_one(obs_exe: str, url: str, dump: str, eval_expr: str, max_chars: int) -> dict[str, Any]:
  cmd = [obs_exe, "fetch", url, "--stealth", "--quiet", "--timeout", "25"]
  if _is_local_url(url):
    cmd.append("--allow-private-network")
  if eval_expr:
    cmd.extend(["--eval", eval_expr])
  else:
    cmd.extend(["--dump", dump])
  try:
    res = subprocess.run(cmd, cwd=str(pathlib.Path(obs_exe).parent), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=40)
  except (subprocess.TimeoutExpired, OSError) as exc:
    return {"url": url, "ok": False, "error": f"obscura fetch failed: {exc}"}
  if res.returncode != 0:
    return {"url": url, "ok": False, "error": (res.stderr or res.stdout).strip()[:400]}
  body = res.stdout
  truncated = len(body) > max_chars
  return {"url": url, "ok": True, "engine": "obscura", "chars": len(body), "truncated": truncated, "content": body[:max_chars]}


def _python_re_search(pattern: str, target: pathlib.Path, glob: str, fixed_strings: bool, cap: int) -> dict[str, Any]:
  flags = re.IGNORECASE if pattern == pattern.lower() else 0
  try:
    rx = re.compile(re.escape(pattern) if fixed_strings else pattern, flags)
  except re.error as exc:
    return {"ok": False, "error": f"Invalid regex: {exc}"}
  matches: list[dict[str, Any]] = []
  g = glob.strip()
  for fp in _iter_files(target, max_files=2000):
    rel = fp.relative_to(target).as_posix() if target.is_dir() else fp.name
    if g and not (fnmatch.fnmatch(rel, g) or fnmatch.fnmatch(fp.name, g)):
      continue
    try:
      text = fp.read_text(encoding="utf-8", errors="replace")
    except Exception:
      continue
    per_file = 0
    for idx, line in enumerate(text.splitlines(), 1):
      if rx.search(line):
        matches.append({"file": fp.as_posix(), "line": idx, "text": line[:240]})
        per_file += 1
        if len(matches) >= cap or per_file >= 20:
          break
    if len(matches) >= cap:
      break
  return {"ok": True, "engine": "python_re_fallback", "count": len(matches), "matches": matches}


def tool_fast_rg_search(pattern: str, path: str, glob: str = "", fixed_strings: bool = False, max_results: int = 80) -> dict[str, Any]:
  target = pathlib.Path(path).expanduser().resolve()
  if not target.exists():
    return {"ok": False, "error": f"Path not found: {target}"}
  cap = max(1, min(int(max_results), 500))
  rg = _find_rust_tool("rg")
  if not rg:
    return _python_re_search(pattern, target, glob, fixed_strings, cap)
  cmd = [rg, "--json", "--no-heading", "--smart-case", "--max-count", "20"]
  if fixed_strings:
    cmd.append("--fixed-strings")
  if glob.strip():
    cmd.extend(["--glob", glob.strip()])
  cmd.extend(["-e", pattern, str(target)])
  try:
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
  except (subprocess.TimeoutExpired, OSError):
    return _python_re_search(pattern, target, glob, fixed_strings, cap)
  if res.returncode not in (0, 1):
    return {"ok": False, "error": (res.stderr or res.stdout).strip()[:400]}
  matches: list[dict[str, Any]] = []
  for line in res.stdout.splitlines():
    if not line.strip():
      continue
    try:
      ev = json.loads(line)
    except Exception:
      continue
    if ev.get("type") == "match":
      d = ev.get("data") or {}
      fp = ((d.get("path") or {}).get("text") or "").replace("\\", "/")
      ln = int(d.get("line_number") or 0)
      txt = ((d.get("lines") or {}).get("text") or "").rstrip("\r\n")
      matches.append({"file": fp, "line": ln, "text": txt[:240]})
      if len(matches) >= cap:
        break
  return {"ok": True, "engine": "ripgrep", "count": len(matches), "matches": matches}


def tool_structural_ast_search(pattern: str, path: str, lang: str = "python", max_results: int = 50) -> dict[str, Any]:
  target = pathlib.Path(path).expanduser().resolve()
  if not target.exists():
    return {"ok": False, "error": f"Path not found: {target}"}
  cap = max(1, min(int(max_results), 300))
  sg = _find_rust_tool("ast-grep") or _find_rust_tool("sg")
  if not sg:
    # Graceful regex/metavar fallback so Android works out-of-the-box without ast-grep binary
    rx_pat = re.escape(pattern)
    rx_pat = re.sub(r"\\\$\\\$\\\$[A-Za-z0-9_]+", r".*?", rx_pat)
    rx_pat = re.sub(r"\\\$[A-Za-z0-9_]+", r"[A-Za-z0-9_.\\(\\)\\[\\]'\"`]+", rx_pat)
    ext_map = {"python": "*.py", "javascript": "*.js", "typescript": "*.ts", "java": "*.java", "kotlin": "*.kt", "rust": "*.rs", "go": "*.go", "c": "*.c", "cpp": "*.cpp"}
    fb = _python_re_search(rx_pat, target, ext_map.get(lang.lower(), ""), False, cap)
    fb["engine"] = "python_metavar_fallback"
    fb["lang"] = lang
    return fb
  cmd = [sg, "run", "-p", pattern, "-l", lang, "--json=compact", str(target)]
  try:
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
  except (subprocess.TimeoutExpired, OSError) as exc:
    return {"ok": False, "error": f"ast-grep execution error: {exc}"}
  if res.returncode not in (0, 1):
    return {"ok": False, "error": (res.stderr or res.stdout).strip()[:400]}
  raw = res.stdout.strip()
  try:
    items = json.loads(raw) if raw else []
  except json.JSONDecodeError as exc:
    return {"ok": False, "error": f"ast-grep invalid JSON output: {exc}"}
  hits: list[dict[str, Any]] = []
  for it in items[:cap]:
    rng = it.get("range") or {}
    st = rng.get("start") or {}
    en = rng.get("end") or {}
    hits.append({
        "file": str(it.get("file", "")).replace("\\", "/"),
        "start_line": int(st.get("line", 0)) + 1,
        "end_line": int(en.get("line", 0)) + 1,
        "text": str(it.get("text", ""))[:260],
    })
  return {"ok": True, "engine": "ast-grep", "lang": lang, "count": len(hits), "matches": hits}


def tool_profile_transcript(transcript_path: str, top_n: int = 8) -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import context_optimizer  # noqa: E402
  return context_optimizer.profile_transcript(transcript_path, top_n=top_n)


def tool_audit_customization_budget(plugin_dir: str) -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import context_optimizer  # noqa: E402
  return context_optimizer.audit_customization_budget(plugin_dir)


def tool_scan_aob_signature(file_path: str, pattern_hex: str, base_addr: str = "0x08800000", max_hits: int = 50) -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import bin_forensics  # noqa: E402
  return bin_forensics.scan_aob_signature(file_path, pattern_hex, base_addr=base_addr, max_hits=max_hits)


def tool_solve_pointer_chains(snapshots: list[dict[str, Any]], max_depth: int = 3, max_offset: int = 4096, ram_base: str = "0x08800000", static_max_offset: str = "0x00400000", max_chains: int = 200) -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import bin_forensics  # noqa: E402
  return bin_forensics.solve_pointer_chains(snapshots, max_depth=max_depth, max_offset=max_offset, ram_base=ram_base, static_max_offset=static_max_offset, max_chains=max_chains)


def tool_audit_patch_budget(banks: list[dict[str, Any]]) -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import bin_forensics  # noqa: E402
  return bin_forensics.audit_patch_budget(banks)


def tool_mips32_asm_disasm(mode: str, data_or_asm: str, base_addr: str = "0x08800000", big_endian: bool = False) -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import r2_mips_engine  # noqa: E402
  return r2_mips_engine.mips32_asm_disasm(mode, data_or_asm, base_addr=base_addr, big_endian=big_endian)


def tool_r2_binary_analyze(file_path: str, base_addr: str = "0x08800000", arch: str = "mips", bits: int = 32, big_endian: bool = False, target_addr: str = "") -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import r2_mips_engine  # noqa: E402
  return r2_mips_engine.r2_binary_analyze(file_path, base_addr=base_addr, arch=arch, bits=bits, big_endian=big_endian, target_addr=target_addr)


def tool_r2_binary_diff(file_a: str, file_b: str, max_lines: int = 80) -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import r2_mips_engine  # noqa: E402
  return r2_mips_engine.r2_binary_diff(file_a, file_b, max_lines=max_lines)


def tool_github_deep_radar(queries_or_urls: list[str], signal_pattern: str = r"(mcp|cli|rust|mips|disasm|unicorn|ast|agent|workflow|android)", concurrency: int = 6) -> dict[str, Any]:
  if str(ARSENAL_DIR) not in sys.path:
    sys.path.insert(0, str(ARSENAL_DIR))
  import github_radar  # noqa: E402
  return github_radar.run_github_deep_radar(queries_or_urls, signal_pattern=signal_pattern, concurrency=concurrency)


def tool_obscura_harvest(urls: list[str], dump: str = "markdown", eval_expr: str = "", concurrency: int = 6, max_chars_per_url: int = 12000) -> dict[str, Any]:
  clean_urls = [u.strip() for u in urls if isinstance(u, str) and u.strip()]
  if not clean_urls:
    return {"ok": False, "error": "No valid URLs provided"}
  obs_exe = _find_obscura_exe()
  workers = max(1, min(int(concurrency), len(clean_urls), 12))
  per_cap = max(500, min(int(max_chars_per_url), 80000))
  results: list[dict[str, Any]] = []
  with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
    if obs_exe:
      futs = [ex.submit(_obscura_fetch_one, obs_exe, u, dump, eval_expr, per_cap) for u in clean_urls]
    else:
      futs = [ex.submit(_urllib_fetch_one, u, dump, per_cap) for u in clean_urls]
    for f in futs:
      results.append(f.result())
  return {"ok": True, "engine": "obscura" if obs_exe else "urllib_fallback", "count": len(results), "results": results}


TOOLS_SCHEMA: list[dict[str, Any]] = [
    {
        "name": "ast_code_map",
        "description": "Generate an AST/symbol-level map with exact line spans for a project directory to save 85-94% input tokens before reading files.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "root_path": {"type": "string", "description": "Absolute path to project directory or file."},
                "max_files": {"type": "integer", "default": 200},
                "include_ext": {"type": "string", "default": "", "description": "Optional comma-separated extensions e.g. '.py,.js'"},
            },
            "required": ["root_path"],
        },
    },
    {
        "name": "surgical_slice",
        "description": "Return only the exact source block (with line numbers) of a specific class, method, or function using AST/brace matching.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "file_path": {"type": "string"},
                "symbol_name": {"type": "string", "description": "Function, class, or Class.method name."},
                "context_lines": {"type": "integer", "default": 2},
            },
            "required": ["file_path", "symbol_name"],
        },
    },
    {
        "name": "repo_digest",
        "description": "Repomix-style repository digest packer: skips binaries/lockfiles, ranks key docs/code, and returns a token-budgeted overview.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "root_path": {"type": "string"},
                "include_globs": {"type": "array", "items": {"type": "string"}},
                "max_chars": {"type": "integer", "default": 60000},
            },
            "required": ["root_path"],
        },
    },
    {
        "name": "memory_store",
        "description": "Upsert a persistent cross-session architectural fact, invariant, or bug fix into SQLite WAL + FTS5 memory.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project": {"type": "string"},
                "topic": {"type": "string"},
                "key": {"type": "string"},
                "summary": {"type": "string"},
                "tags": {"type": "string", "default": ""},
            },
            "required": ["project", "topic", "key", "summary"],
        },
    },
    {
        "name": "memory_recall",
        "description": "Query persistent SQLite FTS5 memory across sessions and subagent shifts.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "default": ""},
                "project": {"type": "string", "default": ""},
                "limit": {"type": "integer", "default": 8},
            },
        },
    },
    {
        "name": "obscura_harvest",
        "description": "Fetch one or more web/GitHub URLs concurrently (uses Obscura if installed, otherwise concurrent Python urllib + HTML-to-text extractor).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "urls": {"type": "array", "items": {"type": "string"}},
                "dump": {"type": "string", "enum": ["markdown", "text", "links", "html"], "default": "markdown"},
                "eval_expr": {"type": "string", "default": ""},
                "concurrency": {"type": "integer", "default": 6},
                "max_chars_per_url": {"type": "integer", "default": 12000},
            },
            "required": ["urls"],
        },
    },
    {
        "name": "fast_rg_search",
        "description": "Fast text/regex search via ripgrep (rg --json) when installed, with automatic pure-Python fallback on Android.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "pattern": {"type": "string"},
                "path": {"type": "string"},
                "glob": {"type": "string", "default": ""},
                "fixed_strings": {"type": "boolean", "default": False},
                "max_results": {"type": "integer", "default": 80},
            },
            "required": ["pattern", "path"],
        },
    },
    {
        "name": "structural_ast_search",
        "description": "Syntax-aware pattern search via ast-grep when installed, with automatic metavar regex fallback on Android.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "pattern": {"type": "string"},
                "path": {"type": "string"},
                "lang": {"type": "string", "default": "python"},
                "max_results": {"type": "integer", "default": 50},
            },
            "required": ["pattern", "path"],
        },
    },
    {
        "name": "github_deep_radar",
        "description": "Parallel GitHub repository & search radar with signal extraction (uses Obscura+rg if installed, else Python urllib+re fallback).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "queries_or_urls": {"type": "array", "items": {"type": "string"}},
                "signal_pattern": {"type": "string", "default": "(mcp|cli|rust|mips|disasm|unicorn|ast|agent|workflow|android)"},
                "concurrency": {"type": "integer", "default": 6},
            },
            "required": ["queries_or_urls"],
        },
    },
    {
        "name": "mips32_asm_disasm",
        "description": "Assemble or disassemble MIPS32r2 instructions using radare2 rasm2 (install via `pkg install radare2` on Android).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "mode": {"type": "string", "enum": ["asm", "disasm"]},
                "data_or_asm": {"type": "string"},
                "base_addr": {"type": "string", "default": "0x08800000"},
                "big_endian": {"type": "boolean", "default": False},
            },
            "required": ["mode", "data_or_asm"],
        },
    },
    {
        "name": "r2_binary_analyze",
        "description": "Headless radare2 binary analysis returning JSON functions, strings, disassembly ops, and xrefs.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "file_path": {"type": "string"},
                "base_addr": {"type": "string", "default": "0x08800000"},
                "arch": {"type": "string", "default": "mips"},
                "bits": {"type": "integer", "default": 32},
                "big_endian": {"type": "boolean", "default": False},
                "target_addr": {"type": "string", "default": ""},
            },
            "required": ["file_path"],
        },
    },
    {
        "name": "r2_binary_diff",
        "description": "Fast binary delta comparison via radiff2.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "file_a": {"type": "string"},
                "file_b": {"type": "string"},
                "max_lines": {"type": "integer", "default": 80},
            },
            "required": ["file_a", "file_b"],
        },
    },
    {
        "name": "scan_aob_signature",
        "description": "Wildcard byte-signature scanner (e.g. '3C 04 08 80 ?? ?? 84 24') over mmap binaries returning exact file offsets and virtual addresses.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "file_path": {"type": "string"},
                "pattern_hex": {"type": "string"},
                "base_addr": {"type": "string", "default": "0x08800000"},
                "max_hits": {"type": "integer", "default": 50},
            },
            "required": ["file_path", "pattern_hex"],
        },
    },
    {
        "name": "solve_pointer_chains",
        "description": "Multi-snapshot 4-byte-aligned reverse pointer-chain solver that intersects static chains across RAM dumps.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "snapshots": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {"path": {"type": "string"}, "target_va": {"type": "string"}},
                        "required": ["path", "target_va"],
                    },
                },
                "max_depth": {"type": "integer", "default": 3},
                "max_offset": {"type": "integer", "default": 4096},
                "ram_base": {"type": "string", "default": "0x08800000"},
                "static_max_offset": {"type": "string", "default": "0x00400000"},
                "max_chains": {"type": "integer", "default": 200},
            },
            "required": ["snapshots"],
        },
    },
    {
        "name": "audit_patch_budget",
        "description": "Audit compiled binary patch bank sizes against hard RAM/partition limits to prevent byte overflows.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "banks": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "name": {"type": "string"},
                            "used_bytes": {"type": "integer"},
                            "max_bytes": {"type": "integer"},
                        },
                        "required": ["name", "used_bytes", "max_bytes"],
                    },
                },
            },
            "required": ["banks"],
        },
    },
    {
        "name": "profile_transcript",
        "description": "Offline Antigravity transcript.jsonl token profiler: ranks tool I/O spend, detects duplicate full-file reads, and returns a 0-100 efficiency score.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "transcript_path": {"type": "string"},
                "top_n": {"type": "integer", "default": 8},
            },
            "required": ["transcript_path"],
        },
    },
    {
        "name": "audit_customization_budget",
        "description": "Audit cold-start token footprint of a plugin's rules/AGENTS.md, SKILL.md frontmatter descriptions, and mcp_config.json servers.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "plugin_dir": {"type": "string"},
            },
            "required": ["plugin_dir"],
        },
    },
]


def dispatch_tool(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
  if name == "ast_code_map":
    return tool_ast_code_map(
        root_path=arguments["root_path"],
        max_files=int(arguments.get("max_files", 200)),
        include_ext=str(arguments.get("include_ext", "")),
    )
  if name == "surgical_slice":
    return tool_surgical_slice(
        file_path=arguments["file_path"],
        symbol_name=arguments["symbol_name"],
        context_lines=int(arguments.get("context_lines", 2)),
    )
  if name == "repo_digest":
    return tool_repo_digest(
        root_path=arguments["root_path"],
        include_globs=arguments.get("include_globs"),
        max_chars=int(arguments.get("max_chars", 60000)),
    )
  if name == "memory_store":
    return tool_memory_store(
        project=arguments["project"],
        topic=arguments["topic"],
        key=arguments["key"],
        summary=arguments["summary"],
        tags=str(arguments.get("tags", "")),
    )
  if name == "memory_recall":
    return tool_memory_recall(
        query=str(arguments.get("query", "")),
        project=str(arguments.get("project", "")),
        limit=int(arguments.get("limit", 8)),
    )
  if name == "obscura_harvest":
    return tool_obscura_harvest(
        urls=list(arguments["urls"]),
        dump=str(arguments.get("dump", "markdown")),
        eval_expr=str(arguments.get("eval_expr", "")),
        concurrency=int(arguments.get("concurrency", 6)),
        max_chars_per_url=int(arguments.get("max_chars_per_url", 12000)),
    )
  if name == "fast_rg_search":
    return tool_fast_rg_search(
        pattern=arguments["pattern"],
        path=arguments["path"],
        glob=str(arguments.get("glob", "")),
        fixed_strings=bool(arguments.get("fixed_strings", False)),
        max_results=int(arguments.get("max_results", 80)),
    )
  if name == "structural_ast_search":
    return tool_structural_ast_search(
        pattern=arguments["pattern"],
        path=arguments["path"],
        lang=str(arguments.get("lang", "python")),
        max_results=int(arguments.get("max_results", 50)),
    )
  if name == "github_deep_radar":
    return tool_github_deep_radar(
        queries_or_urls=list(arguments["queries_or_urls"]),
        signal_pattern=str(arguments.get("signal_pattern", r"(mcp|cli|rust|mips|disasm|unicorn|ast|agent|workflow|android)")),
        concurrency=int(arguments.get("concurrency", 6)),
    )
  if name == "mips32_asm_disasm":
    return tool_mips32_asm_disasm(
        mode=arguments["mode"],
        data_or_asm=arguments["data_or_asm"],
        base_addr=str(arguments.get("base_addr", "0x08800000")),
        big_endian=bool(arguments.get("big_endian", False)),
    )
  if name == "r2_binary_analyze":
    return tool_r2_binary_analyze(
        file_path=arguments["file_path"],
        base_addr=str(arguments.get("base_addr", "0x08800000")),
        arch=str(arguments.get("arch", "mips")),
        bits=int(arguments.get("bits", 32)),
        big_endian=bool(arguments.get("big_endian", False)),
        target_addr=str(arguments.get("target_addr", "")),
    )
  if name == "r2_binary_diff":
    return tool_r2_binary_diff(
        file_a=arguments["file_a"],
        file_b=arguments["file_b"],
        max_lines=int(arguments.get("max_lines", 80)),
    )
  if name == "scan_aob_signature":
    return tool_scan_aob_signature(
        file_path=arguments["file_path"],
        pattern_hex=arguments["pattern_hex"],
        base_addr=str(arguments.get("base_addr", "0x08800000")),
        max_hits=int(arguments.get("max_hits", 50)),
    )
  if name == "solve_pointer_chains":
    return tool_solve_pointer_chains(
        snapshots=list(arguments["snapshots"]),
        max_depth=int(arguments.get("max_depth", 3)),
        max_offset=int(arguments.get("max_offset", 4096)),
        ram_base=str(arguments.get("ram_base", "0x08800000")),
        static_max_offset=str(arguments.get("static_max_offset", "0x00400000")),
        max_chains=int(arguments.get("max_chains", 200)),
    )
  if name == "audit_patch_budget":
    return tool_audit_patch_budget(banks=list(arguments["banks"]))
  if name == "profile_transcript":
    return tool_profile_transcript(
        transcript_path=arguments["transcript_path"],
        top_n=int(arguments.get("top_n", 8)),
    )
  if name == "audit_customization_budget":
    return tool_audit_customization_budget(plugin_dir=arguments["plugin_dir"])
  raise ValueError(f"Unknown tool: {name}")


def _write_mcp_response(payload: dict[str, Any], use_content_length: bool) -> None:
  raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
  out = sys.stdout.buffer
  if use_content_length:
    header = f"Content-Length: {len(raw)}\r\n\r\n".encode("ascii")
    out.write(header + raw)
  else:
    out.write(raw + b"\n")
  out.flush()


_EOF_SENTINEL = object()


def _read_mcp_message() -> tuple[Any, bool]:
  inp = sys.stdin.buffer
  while True:
    line = inp.readline()
    if not line:
      return _EOF_SENTINEL, False
    stripped = line.strip()
    if not stripped:
      continue
    low = stripped.lower()
    if low.startswith(b"content-length:") or low.startswith(b"content-type:"):
      headers: dict[str, str] = {}
      cur = stripped
      while True:
        if b":" in cur:
          k, v = cur.split(b":", 1)
          headers[k.strip().lower().decode("ascii", errors="ignore")] = v.strip().decode("ascii", errors="ignore")
        hdr = inp.readline()
        if not hdr or hdr in (b"\r\n", b"\n"):
          break
        cur = hdr.strip()
      if "content-length" not in headers:
        raise ValueError("Missing Content-Length header in framed MCP message")
      length = int(headers["content-length"])
      if length < 0 or length > 32 * 1024 * 1024:
        raise ValueError(f"Invalid Content-Length: {length}")
      body = inp.read(length)
      if len(body) < length:
        return _EOF_SENTINEL, True
      return json.loads(body.decode("utf-8")), True
    return json.loads(stripped.decode("utf-8")), False


def run_mcp_stdio() -> None:
  while True:
    try:
      msg, framed = _read_mcp_message()
    except Exception as exc:
      sys.stderr.write(f"MCP read error: {exc}\n")
      sys.stderr.flush()
      break
    if msg is _EOF_SENTINEL:
      break

    if not isinstance(msg, dict):
      _write_mcp_response(
          {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid Request: expected JSON object"}},
          use_content_length=framed,
      )
      continue

    method = msg.get("method")
    msg_id = msg.get("id")
    params = msg.get("params") if isinstance(msg.get("params"), dict) else {}

    if msg_id is None:
      continue

    try:
      if method == "initialize":
        req_ver = params.get("protocolVersion") or "2024-11-05"
        resp = {
            "jsonrpc": "2.0",
            "id": msg_id,
            "result": {
                "protocolVersion": req_ver,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "agy-apex-context", "version": "2.0.0-android"},
            },
        }
      elif method == "ping":
        resp = {"jsonrpc": "2.0", "id": msg_id, "result": {}}
      elif method == "tools/list":
        resp = {"jsonrpc": "2.0", "id": msg_id, "result": {"tools": TOOLS_SCHEMA}}
      elif method == "tools/call":
        t_name = params.get("name", "")
        t_args = params.get("arguments") or {}
        result = dispatch_tool(t_name, t_args)
        resp = {
            "jsonrpc": "2.0",
            "id": msg_id,
            "result": {
                "content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False, indent=2)}],
                "isError": not bool(result.get("ok", True)),
            },
        }
      else:
        resp = {
            "jsonrpc": "2.0",
            "id": msg_id,
            "error": {"code": -32601, "message": f"Method not found: {method}"},
        }
    except Exception as exc:
      resp = {
          "jsonrpc": "2.0",
          "id": msg_id,
          "error": {"code": -32000, "message": str(exc)},
      }

    _write_mcp_response(resp, use_content_length=framed)


def main() -> None:
  parser = argparse.ArgumentParser(description="agy-apex-context MCP Server & CLI (Android ARM64)")
  parser.add_argument("--cli", dest="cli_tool", default="", help="Invoke one tool directly and print JSON.")
  parser.add_argument("--json-args", default="{}", help="JSON object of arguments for --cli mode.")
  parser.add_argument("--json-file", default="", help="Path to JSON file (or '-' for stdin) with arguments for --cli mode.")
  args = parser.parse_args()
  if args.cli_tool:
    if args.json_file == "-":
      parsed = json.loads(sys.stdin.read().lstrip("\ufeff"))
    elif args.json_file:
      parsed = json.loads(pathlib.Path(args.json_file).read_text(encoding="utf-8-sig"))
    else:
      parsed = json.loads(args.json_args.lstrip("\ufeff"))
    res = dispatch_tool(args.cli_tool, parsed)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    if not res.get("ok", True):
      sys.exit(1)
  else:
    run_mcp_stdio()


if __name__ == "__main__":
  main()
