from __future__ import annotations

import collections
import json
import pathlib
import re
from typing import Any


def _est_tokens(chars: int) -> int:
  return max(0, (chars + 3) // 4)


def profile_transcript(transcript_path: str, top_n: int = 8) -> dict[str, Any]:
  p = pathlib.Path(transcript_path).resolve()
  if not p.is_file():
    return {"ok": False, "error": f"Transcript not found: {p}"}

  cap = max(1, min(int(top_n), 30))
  tool_chars: dict[str, int] = collections.defaultdict(int)
  tool_calls: dict[str, int] = collections.defaultdict(int)
  full_reads_by_file: dict[str, int] = collections.defaultdict(int)
  heavy_steps: list[dict[str, Any]] = []
  total_chars = 0
  total_lines = 0

  with p.open("r", encoding="utf-8", errors="replace") as f:
    for line_no, raw in enumerate(f, 1):
      s = raw.strip()
      if not s:
        continue
      total_lines += 1
      try:
        ev = json.loads(s)
      except Exception:
        continue
      if not isinstance(ev, dict):
        continue
      tool = str(ev.get("tool") or ev.get("name") or ev.get("type") or "unknown")
      args = ev.get("args") or ev.get("arguments") or {}
      out_val = ev.get("output") or ev.get("text") or ev.get("content") or ""
      out_str = out_val if isinstance(out_val, str) else json.dumps(out_val, ensure_ascii=False)
      args_str = args if isinstance(args, str) else json.dumps(args, ensure_ascii=False)
      step_chars = len(out_str) + len(args_str)
      total_chars += step_chars
      tool_chars[tool] += step_chars
      tool_calls[tool] += 1

      if tool == "read_file" and isinstance(args, dict):
        fpath = str(args.get("Path") or args.get("path") or "")
        if fpath and not args.get("StartLine") and not args.get("EndLine") and len(out_str) > 4000:
          full_reads_by_file[fpath] += 1

      if step_chars >= 6000:
        heavy_steps.append({
            "line": line_no,
            "tool": tool,
            "est_tokens": _est_tokens(step_chars),
            "chars": step_chars,
        })

  duplicate_full_reads = {k: v for k, v in full_reads_by_file.items() if v >= 2}
  by_tool = sorted(
      [
          {
              "tool": t,
              "calls": tool_calls[t],
              "chars": c,
              "est_tokens": _est_tokens(c),
              "share_pct": round(100.0 * c / max(1, total_chars), 1),
          }
          for t, c in tool_chars.items()
      ],
      key=lambda x: x["chars"],
      reverse=True,
  )[:cap]
  heavy_steps.sort(key=lambda x: x["chars"], reverse=True)

  # Compute 0-100 context-efficiency health score (TokenScope-inspired).
  penalty = len(duplicate_full_reads) * 15 + min(30, len(heavy_steps) * 4)
  health_score = max(10, 100 - penalty)

  tips: list[str] = []
  if duplicate_full_reads:
    tips.append(f"Avoid {len(duplicate_full_reads)} repeated full-file reads: use ast_code_map + surgical_slice or StartLine/EndLine.")
  if heavy_steps:
    tips.append(f"{len(heavy_steps)} step(s) exceeded ~1,500 tokens; offload bulk exploration to parallel flash subagents.")
  if not tips:
    tips.append("Context diet looks healthy: low duplicate full-file I/O and bounded step payloads.")

  return {
      "ok": True,
      "transcript": p.as_posix(),
      "events_parsed": total_lines,
      "total_chars": total_chars,
      "total_est_tokens": _est_tokens(total_chars),
      "health_score": health_score,
      "top_tools": by_tool,
      "duplicate_full_reads": duplicate_full_reads,
      "heavy_steps_top": heavy_steps[:cap],
      "recommendations": tips,
  }


def audit_customization_budget(plugin_dir: str) -> dict[str, Any]:
  root = pathlib.Path(plugin_dir).resolve()
  if not root.is_dir():
    return {"ok": False, "error": f"Plugin directory not found: {root}"}

  rules_chars = 0
  rules_files: list[dict[str, Any]] = []
  for rf in sorted((root / "rules").glob("*.md")) if (root / "rules").is_dir() else []:
    c = len(rf.read_text(encoding="utf-8", errors="replace"))
    rules_chars += c
    rules_files.append({"file": rf.name, "chars": c, "est_tokens": _est_tokens(c)})

  skill_desc_chars = 0
  skill_body_chars = 0
  skills_report: list[dict[str, Any]] = []
  warnings: list[str] = []
  for sf in sorted((root / "skills").glob("*/SKILL.md")) if (root / "skills").is_dir() else []:
    txt = sf.read_text(encoding="utf-8", errors="replace")
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n", txt, re.DOTALL)
    fm = m.group(1) if m else ""
    skill_desc_chars += len(fm)
    skill_body_chars += len(txt) - len(fm)
    dm = re.search(r"description:\s*(.*)", fm, re.DOTALL)
    desc_len = len(dm.group(1).strip()) if dm else 0
    if desc_len > 500:
      warnings.append(f"Skill {sf.parent.name} description is {desc_len} chars (>500 cold-start budget).")
    skills_report.append({
        "skill": sf.parent.name,
        "frontmatter_chars": len(fm),
        "body_chars": len(txt) - len(fm),
        "cold_start_est_tokens": _est_tokens(len(fm)),
    })

  mcp_servers: list[str] = []
  mcp_path = root / "mcp_config.json"
  if mcp_path.is_file():
    try:
      cfg = json.loads(mcp_path.read_text(encoding="utf-8-sig", errors="replace"))
    except Exception as exc:
      cfg = {}
      warnings.append(f"Invalid mcp_config.json: {exc}")
    if isinstance(cfg, dict) and isinstance(cfg.get("mcpServers"), dict):
      for name, scfg in cfg["mcpServers"].items():
        if not isinstance(scfg, dict):
          continue
        args = scfg.get("args") if isinstance(scfg.get("args"), list) else []
        mcp_servers.append(f"{name} ({' '.join(str(a) for a in args)})")

  cold_start_chars = rules_chars + skill_desc_chars
  return {
      "ok": True,
      "plugin_dir": root.as_posix(),
      "cold_start_chars": cold_start_chars,
      "cold_start_est_tokens": _est_tokens(cold_start_chars),
      "on_demand_skill_body_est_tokens": _est_tokens(skill_body_chars),
      "rules": rules_files,
      "skills": skills_report,
      "mcp_servers": mcp_servers,
      "warnings": warnings,
  }
