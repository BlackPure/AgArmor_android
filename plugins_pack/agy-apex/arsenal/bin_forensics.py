from __future__ import annotations

import bisect
import concurrent.futures
import mmap
import pathlib
import re
import struct
from typing import Any


def _parse_int(val: str | int | None, default: int | None = 0) -> int:
  if val is None:
    if default is None:
      raise ValueError("Missing required integer/hex address")
    return default
  if isinstance(val, bool):
    raise ValueError("Boolean is not a valid integer")
  if isinstance(val, int):
    return val
  s = str(val).strip()
  if not s:
    if default is None:
      raise ValueError("Empty integer/hex address")
    return default
  try:
    return int(s, 0)
  except ValueError:
    if all(c in "0123456789abcdefABCDEF" for c in s):
      return int(s, 16)
    raise ValueError(f"Invalid integer/hex address: {val!r}")


def _compile_aob_regex(pattern_hex: str) -> tuple[re.Pattern[bytes], int]:
  tokens = [t.strip() for t in re.split(r"[\s,]+", pattern_hex.strip()) if t.strip()]
  if not tokens:
    raise ValueError("Empty AOB pattern")
  parts: list[bytes] = []
  non_wild = 0
  for tok in tokens:
    if tok in ("?", "??", "*", "**"):
      parts.append(b".")
    else:
      if len(tok) != 2:
        raise ValueError(f"Invalid AOB byte token: {tok!r} (expected 2 hex chars or '??')")
      b = bytes([int(tok, 16)])
      parts.append(re.escape(b))
      non_wild += 1
  if non_wild == 0:
    raise ValueError("AOB pattern cannot be all wildcards")
  return re.compile(b"".join(parts), re.DOTALL), len(tokens)


def scan_aob_signature(
    file_path: str,
    pattern_hex: str,
    base_addr: str = "0x08800000",
    max_hits: int = 50,
) -> dict[str, Any]:
  try:
    fp = pathlib.Path(file_path).resolve()
    if not fp.is_file():
      return {"ok": False, "error": f"File not found: {fp}"}
    rx, pat_len = _compile_aob_regex(pattern_hex)
    base = _parse_int(base_addr, 0x08800000)
    cap = max(1, min(int(max_hits), 500))
  except (OSError, ValueError, TypeError) as exc:
    return {"ok": False, "error": str(exc)}
  size = fp.stat().st_size
  if size < pat_len:
    return {"ok": True, "file": fp.as_posix(), "count": 0, "hits": []}

  hits: list[dict[str, Any]] = []
  with fp.open("rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as mm:
    for m in rx.finditer(mm):
      off = m.start()
      hits.append({
          "file_offset": hex(off),
          "va": hex(base + off),
          "matched_hex": m.group(0).hex(),
      })
      if len(hits) >= cap:
        break

  return {
      "ok": True,
      "file": fp.as_posix(),
      "base_addr": hex(base),
      "pattern_len": pat_len,
      "count": len(hits),
      "hits": hits,
  }


def _build_reverse_ptr_index(
    dump_path: pathlib.Path,
    ram_base: int,
    max_ram_end: int,
) -> tuple[list[int], dict[int, list[int]], int]:
  raw = dump_path.read_bytes()
  n_words = len(raw) // 4
  ram_end = min(ram_base + n_words * 4, max_ram_end)
  words = struct.unpack(f"<{n_words}I", raw[: n_words * 4])

  rev: dict[int, list[int]] = {}
  for idx, val in enumerate(words):
    if ram_base <= val < ram_end and (val & 3) == 0:
      holder_va = ram_base + idx * 4
      bucket = rev.get(val)
      if bucket is None:
        rev[val] = [holder_va]
      else:
        bucket.append(holder_va)

  sorted_targets = sorted(rev.keys())
  return sorted_targets, rev, ram_end


def _find_chains_in_dump(
    dump_path: pathlib.Path,
    target_va: int,
    ram_base: int,
    static_end: int,
    max_depth: int,
    max_offset: int,
    max_chains: int,
) -> set[tuple[int, tuple[int, ...]]]:
  sorted_targets, rev, _ = _build_reverse_ptr_index(dump_path, ram_base, ram_base + 0x04000000)
  found: set[tuple[int, tuple[int, ...]]] = set()

  def dfs(cur_va: int, depth: int, rev_offsets: list[int]) -> None:
    if len(found) >= max_chains:
      return
    lo_val = max(ram_base, cur_va - max_offset)
    i_lo = bisect.bisect_left(sorted_targets, lo_val)
    i_hi = bisect.bisect_right(sorted_targets, cur_va)
    for idx in range(i_hi - 1, i_lo - 1, -1):
      pointed = sorted_targets[idx]
      off = cur_va - pointed
      holders = rev[pointed]
      next_offsets = rev_offsets + [off]
      for h_va in holders:
        if ram_base <= h_va < static_end:
          chain = (h_va - ram_base, tuple(reversed(next_offsets)))
          found.add(chain)
          if len(found) >= max_chains:
            return
        elif depth < max_depth:
          dfs(h_va, depth + 1, next_offsets)

  dfs(target_va, 1, [])
  return found


def solve_pointer_chains(
    snapshots: list[dict[str, Any]],
    max_depth: int = 3,
    max_offset: int = 4096,
    ram_base: str = "0x08800000",
    static_max_offset: str = "0x00400000",
    max_chains: int = 200,
) -> dict[str, Any]:
  if not snapshots:
    return {"ok": False, "error": "Provide at least 1 snapshot {path, target_va}"}
  try:
    base = _parse_int(ram_base, 0x08800000)
    static_end = base + _parse_int(static_max_offset, 0x00400000)
    depth = max(1, min(int(max_depth), 4))
    off_cap = max(0, min(int(max_offset), 65536))
    cap = max(1, min(int(max_chains), 2000))

    parsed_snaps: list[tuple[pathlib.Path, int]] = []
    for s in snapshots:
      if not isinstance(s, dict) or "path" not in s or "target_va" not in s:
        return {"ok": False, "error": "Each snapshot must be {path, target_va}"}
      p = pathlib.Path(s["path"]).resolve()
      if not p.is_file():
        return {"ok": False, "error": f"Snapshot file not found: {p}"}
      parsed_snaps.append((p, _parse_int(s["target_va"], default=None)))
  except (OSError, ValueError, TypeError, KeyError) as exc:
    return {"ok": False, "error": str(exc)}

  # Evaluate snapshots concurrently, then intersect candidate chains for 100% heap-relocation invariance.
  with concurrent.futures.ThreadPoolExecutor(max_workers=min(len(parsed_snaps), 6)) as ex:
    futs = [
        ex.submit(_find_chains_in_dump, p, tva, base, static_end, depth, off_cap, cap * 4)
        for p, tva in parsed_snaps
    ]
    sets = [f.result() for f in futs]

  common = sets[0]
  for s in sets[1:]:
    common = common.intersection(s)

  ranked = sorted(common, key=lambda c: (len(c[1]), sum(c[1]), c[0]))[:cap]
  formatted = [
      {
          "static_va": hex(base + base_rva),
          "static_rva": hex(base_rva),
          "offsets": [hex(o) for o in offs],
          "depth": len(offs),
          "expr": "".join("[" for _ in offs) + hex(base + base_rva) + "".join(f" + {hex(o)}]" for o in offs),
      }
      for base_rva, offs in ranked
  ]
  return {
      "ok": True,
      "snapshots_analyzed": len(parsed_snaps),
      "ram_base": hex(base),
      "static_region_end": hex(static_end),
      "stable_chain_count": len(formatted),
      "chains": formatted,
  }


def audit_patch_budget(banks: list[dict[str, Any]]) -> dict[str, Any]:
  if not banks:
    return {"ok": False, "error": "banks list is empty"}
  report: list[dict[str, Any]] = []
  all_ok = True
  for b in banks:
    name = str(b.get("name", "unnamed"))
    used = int(b["used_bytes"])
    limit = int(b["max_bytes"])
    free = limit - used
    overflow = max(0, used - limit)
    pct = round(100.0 * used / max(1, limit), 2)
    status = "OK" if free >= 0 else "OVERFLOW"
    if free < 0:
      all_ok = False
    report.append({
        "name": name,
        "used_bytes": used,
        "max_bytes": limit,
        "free_bytes": free,
        "overflow_bytes": overflow,
        "usage_pct": pct,
        "status": status,
    })
  return {"ok": all_ok, "banks_checked": len(report), "report": report}
