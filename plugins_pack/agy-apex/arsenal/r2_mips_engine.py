from __future__ import annotations

import json
import os
import pathlib
import shutil
import subprocess
import tempfile
from typing import Any

ARSENAL_DIR = pathlib.Path(__file__).resolve().parent
EVO_DIR = ARSENAL_DIR.parent
R2_ROOT = EVO_DIR / "bin" / "radare2"


def find_r2_tool(name: str) -> str | None:
  exe = f"{name}.exe" if os.name == "nt" and not name.endswith(".exe") else name
  marker = R2_ROOT / "r2_bin_path.txt"
  if marker.is_file():
    raw_dir = marker.read_text(encoding="utf-8", errors="replace").strip()
    if raw_dir:
      base_dir = pathlib.Path(raw_dir)
      cand = base_dir / exe
      if base_dir.is_dir() and cand.is_file():
        return str(cand)
  for found in R2_ROOT.rglob(exe):
    if found.is_file():
      return str(found)
  return shutil.which(exe) or shutil.which(name)


def _parse_int(val: str | int | None, default: int = 0) -> int:
  if val is None:
    return default
  if isinstance(val, bool):
    raise ValueError("Boolean is not a valid integer address")
  if isinstance(val, int):
    return val
  s = str(val).strip()
  if not s:
    return default
  try:
    return int(s, 0)
  except ValueError:
    if all(c in "0123456789abcdefABCDEF" for c in s):
      return int(s, 16)
    raise ValueError(f"Invalid integer/hex address: {val!r}")


def mips32_asm_disasm(
    mode: str,
    data_or_asm: str,
    base_addr: str = "0x08800000",
    big_endian: bool = False,
) -> dict[str, Any]:
  rasm2 = find_r2_tool("rasm2")
  if not rasm2:
    return {"ok": False, "error": "rasm2 not found; install via: pkg install radare2"}

  m = mode.strip().lower()
  if m not in ("asm", "disasm"):
    return {"ok": False, "error": "mode must be 'asm' or 'disasm'"}

  try:
    offset_hex = hex(_parse_int(base_addr, 0x08800000))
  except (ValueError, TypeError) as exc:
    return {"ok": False, "error": str(exc)}
  cmd = [rasm2, "-a", "mips", "-b", "32", "-s", offset_hex]
  if big_endian:
    cmd.append("-e")
  if m == "disasm":
    clean_hex = "".join(ch for ch in data_or_asm if ch in "0123456789abcdefABCDEF")
    if not clean_hex or len(clean_hex) % 2 != 0:
      return {"ok": False, "error": "disasm requires even-length hex string"}
    cmd.extend(["-d", clean_hex])
  else:
    cmd.append(data_or_asm)

  try:
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20)
  except (subprocess.TimeoutExpired, OSError) as exc:
    return {"ok": False, "error": f"rasm2 execution error: {exc}"}
  if res.returncode != 0:
    return {"ok": False, "error": (res.stderr or res.stdout).strip()[:400]}
  out = res.stdout.strip()
  if not out:
    return {"ok": False, "error": "rasm2 produced empty output (invalid instruction syntax)"}
  return {
      "ok": True,
      "mode": m,
      "arch": "mips32r2",
      "endian": "big" if big_endian else "little",
      "base_addr": offset_hex,
      "output": out,
  }


def r2_binary_analyze(
    file_path: str,
    base_addr: str = "0x08800000",
    arch: str = "mips",
    bits: int = 32,
    big_endian: bool = False,
    target_addr: str = "",
) -> dict[str, Any]:
  r2 = find_r2_tool("radare2")
  if not r2:
    return {"ok": False, "error": "r2 not found; install via: pkg install radare2"}
  try:
    fp = pathlib.Path(file_path).resolve()
    if not fp.is_file():
      return {"ok": False, "error": f"Binary not found: {fp}"}
    b_int = _parse_int(base_addr, 0x08800000)
    b_hex = hex(b_int)
    t_str = str(target_addr or "").strip()
    t_hex = hex(_parse_int(t_str, b_int)) if t_str else b_hex
  except (OSError, ValueError, TypeError) as exc:
    return {"ok": False, "error": str(exc)}

  # Use -i script file instead of inline -c to avoid Windows PowerShell quoting pitfalls.
  script_lines = [
      "e scr.color=0",
      f"e cfg.bigendian={'true' if big_endian else 'false'}",
      "aa",
      f"af @ {t_hex}",
      "echo ===AFLJ===",
      "aflj",
      "echo ===IZJ===",
      "izj",
      "echo ===PDFJ===",
      f"pdfj @ {t_hex}",
      "echo ===AXTJ===",
      f"axtj @ {t_hex}",
      "echo ===END===",
  ]
  script_text = "\n".join(ln for ln in script_lines if ln) + "\n"

  with tempfile.TemporaryDirectory(prefix="r2_script_") as td:
    sp = pathlib.Path(td) / "analyze.r2"
    sp.write_text(script_text, encoding="utf-8")
    cmd = [r2, "-q", "-N", "-a", arch, "-b", str(bits), "-m", b_hex, "-i", str(sp), str(fp)]
    try:
      res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=45)
    except (subprocess.TimeoutExpired, OSError) as exc:
      return {"ok": False, "error": f"radare2 execution error: {exc}"}
    if res.returncode != 0:
      return {"ok": False, "error": (res.stderr or res.stdout).strip()[:500]}
    raw = res.stdout

  def extract_section(tag: str, next_tag: str) -> Any:
    s_mark = f"==={tag}==="
    e_mark = f"==={next_tag}==="
    i1 = raw.find(s_mark)
    if i1 < 0:
      return []
    i1 += len(s_mark)
    i2 = raw.find(e_mark, i1)
    chunk = (raw[i1:i2] if i2 >= 0 else raw[i1:]).strip()
    if not chunk:
      return []
    for line in chunk.splitlines():
      ls = line.strip()
      if ls.startswith("[") or ls.startswith("{"):
        try:
          return json.loads(ls)
        except Exception:
          pass
    try:
      return json.loads(chunk)
    except Exception:
      return chunk[:600]

  funcs = extract_section("AFLJ", "IZJ")
  strings = extract_section("IZJ", "PDFJ")
  pdf = extract_section("PDFJ", "AXTJ")
  xrefs = extract_section("AXTJ", "END")

  compact_funcs = []
  if isinstance(funcs, list):
    for f in funcs[:60]:
      if isinstance(f, dict):
        compact_funcs.append({
            "name": str(f.get("name") or ""),
            "offset": hex(_parse_int(f.get("offset"), 0)),
            "size": _parse_int(f.get("size"), 0),
            "nbbs": _parse_int(f.get("nbbs"), 0),
        })

  ops = []
  if isinstance(pdf, dict) and isinstance(pdf.get("ops"), list):
    for op in pdf["ops"][:80]:
      if not isinstance(op, dict):
        continue
      ops.append({
          "offset": hex(_parse_int(op.get("offset"), 0)),
          "disasm": str(op.get("disasm") or ""),
          "bytes": str(op.get("bytes") or ""),
      })

  return {
      "ok": True,
      "file": fp.as_posix(),
      "base_addr": b_hex,
      "target_addr": t_hex,
      "arch": f"{arch}{bits}_{'be' if big_endian else 'le'}",
      "function_count": len(funcs) if isinstance(funcs, list) else 0,
      "functions": compact_funcs,
      "strings_count": len(strings) if isinstance(strings, list) else 0,
      "target_ops": ops,
      "xrefs_to_target": xrefs if isinstance(xrefs, list) else [],
  }


def r2_binary_diff(file_a: str, file_b: str, max_lines: int = 80) -> dict[str, Any]:
  radiff2 = find_r2_tool("radiff2")
  if not radiff2:
    return {"ok": False, "error": "radiff2 not found; install via: pkg install radare2"}
  try:
    pa = pathlib.Path(file_a).resolve()
    pb = pathlib.Path(file_b).resolve()
    if not pa.is_file() or not pb.is_file():
      return {"ok": False, "error": f"Input binary missing: a={pa.exists()} b={pb.exists()}"}
    res = subprocess.run([radiff2, "-x", str(pa), str(pb)], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
  except (subprocess.TimeoutExpired, OSError, ValueError) as exc:
    return {"ok": False, "error": f"radiff2 execution error: {exc}"}
  lines = res.stdout.splitlines()
  cap = max(10, min(int(max_lines), 300))
  return {
      "ok": res.returncode in (0, 1),
      "identical": len(lines) == 0,
      "diff_lines_total": len(lines),
      "preview": lines[:cap],
  }
