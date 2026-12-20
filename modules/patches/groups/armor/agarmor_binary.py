"""
agarmor_binary.py - Applies equal-length L5 AgArmor binary armor edits to ARM64 language_server.
"""
import json
import os
import shutil
import subprocess
import tempfile
from typing import Any, Dict, Tuple

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
APPLY_JS = os.path.join(SCRIPT_DIR, "js", "apply_armor.mjs")


def _find_node() -> str:
    env_node = os.environ.get("AGARMOR_NODE_BIN") or os.environ.get("NODE_BIN")
    if env_node and os.path.isfile(env_node):
        return env_node
    for cand in ("node", r"D:\Programmki\nodejs\node.exe", r"C:\Program Files\nodejs\node.exe"):
        found = shutil.which(cand) or (cand if os.path.isfile(cand) else None)
        if found:
            return found
    raise FileNotFoundError("Node.js binary not found for agarmor_binary patcher")


def apply(data: bytearray, verify: bool = False, dry_run: bool = False, allow_missing: bool = False) -> Tuple[bool, Dict[str, Any]]:
    if os.environ.get("NO_ARMOR") == "1":
        return True, {"name": "agarmor_binary", "status": "skipped_disabled"}

    node = _find_node()
    fd, tmp_path = tempfile.mkstemp(prefix="agarmor_bin_", suffix=".elf")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        cmd = [node, APPLY_JS, tmp_path]
        if verify:
            cmd.append("--verify")
        elif dry_run:
            cmd.append("--dry-run")
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        raw_out = (proc.stdout or proc.stderr or "").strip().splitlines()
        info = json.loads(raw_out[-1]) if raw_out else {"name": "agarmor_binary", "status": "empty_output"}
        ok = bool(info.get("ok")) and proc.returncode == 0
        if ok and not verify and not dry_run and info.get("status") == "patched":
            with open(tmp_path, "rb") as f:
                patched = f.read()
            if len(patched) != len(data):
                return False, {"name": "agarmor_binary", "status": "size_mismatch"}
            data[:] = patched
        if not ok and allow_missing and info.get("status") == "missing_signature":
            info["status"] = "skipped_missing"
            return True, info
        return ok, info
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
