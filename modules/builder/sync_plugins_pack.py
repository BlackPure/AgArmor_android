#!/usr/bin/env python3
"""
sync_plugins_pack.py - Populates plugins_pack/ from the host PC's active plugins
and Evolution arsenal, sanitized and adapted for Android ARM64 (Unix LF, zero
Windows binaries/tests/caches, cross-platform paths).
"""
import os
import pathlib
import shutil
import sys

SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent
PACK_ROOT = PROJECT_ROOT / "plugins_pack"

PC_PLUGINS = pathlib.Path(r"C:\Users\BlackPure\.gemini\config\plugins")
EVO_ROOT = pathlib.Path(r"D:\AIProjects\.evolution")
EVO_APEX = EVO_ROOT / ".agents" / "plugins" / "agy-apex"
EVO_ARSENAL = EVO_ROOT / "arsenal"


def _copy_tree(src: pathlib.Path, dst: pathlib.Path, skip_dirs=(), skip_files=(), skip_exts=()):
    if dst.exists():
        shutil.rmtree(dst)
    for dp, dirnames, filenames in os.walk(src):
        dirnames[:] = [
            d for d in dirnames
            if d not in skip_dirs and d != "__pycache__" and not d.startswith(".git")
        ]
        rel = pathlib.Path(dp).relative_to(src)
        out_dir = dst / rel
        out_dir.mkdir(parents=True, exist_ok=True)
        for fn in filenames:
            if fn in skip_files:
                continue
            sp = pathlib.Path(dp) / fn
            if sp.suffix.lower() in skip_exts or sp.suffix.lower() in (".pyc", ".pyo", ".exe", ".dll"):
                continue
            shutil.copy2(sp, out_dir / fn)


def _normalize_lf(root: pathlib.Path) -> int:
    changed = 0
    for fp in root.rglob("*"):
        if not fp.is_file():
            continue
        data = fp.read_bytes()
        if b"\x00" in data[:4096]:
            continue
        if b"\r\n" in data:
            fp.write_bytes(data.replace(b"\r\n", b"\n"))
            changed += 1
    return changed


def sync():
    PACK_ROOT.mkdir(parents=True, exist_ok=True)

    # 1. agy-apex (Android ARM64 edition: arsenal helper modules + portable skills)
    apex_dst = PACK_ROOT / "agy-apex"
    arsenal_dst = apex_dst / "arsenal"
    arsenal_dst.mkdir(parents=True, exist_ok=True)
    for mod in ("bin_forensics.py", "context_optimizer.py", "r2_mips_engine.py"):
        src = EVO_ARSENAL / mod
        text = src.read_text(encoding="utf-8")
        if mod == "r2_mips_engine.py":
            text = text.replace(
                "run arsenal/install_radare2.py",
                "install via: pkg install radare2",
            ).replace("rasm2.exe", "rasm2").replace("radare2.exe", "r2").replace("radiff2.exe", "radiff2")
        (arsenal_dst / mod).write_text(text, encoding="utf-8", newline="\n")

    for skill in ("context-surgeon", "superpowers-verification", "evolution-loop-v13", "binary-forensics-r2"):
        _copy_tree(EVO_APEX / "skills" / skill, apex_dst / "skills" / skill)

    # 2. ai-docs-2026 (patch Windows full_reference.md path to Android POSIX ~/.gemini)
    _copy_tree(PC_PLUGINS / "ai-docs-2026", PACK_ROOT / "ai-docs-2026")
    ai_agents = PACK_ROOT / "ai-docs-2026" / "rules" / "AGENTS.md"
    if ai_agents.is_file():
        txt = ai_agents.read_text(encoding="utf-8")
        txt = txt.replace(
            r"C:\Users\BlackPure\.gemini\config\plugins\ai-docs-2026\skills\ai-api-docs-2026\references\full_reference.md",
            "~/.gemini/config/plugins/ai-docs-2026/skills/ai-api-docs-2026/references/full_reference.md",
        )
        ai_agents.write_text(txt, encoding="utf-8", newline="\n")

    # 3. superpowers (lean: skip tests/ & docs/ & .cmd Windows wrappers)
    sp_dst = PACK_ROOT / "superpowers"
    _copy_tree(
        PC_PLUGINS / "superpowers",
        sp_dst,
        skip_dirs=("tests", "docs", "scripts"),
        skip_files=("run-hook.cmd", "hooks-cursor.json", "RELEASE-NOTES.md"),
    )

    # 4. last30days (skip test scripts & shell comparisons)
    _copy_tree(
        PC_PLUGINS / "last30days",
        PACK_ROOT / "last30days",
        skip_files=("test_device_auth.py", "test-v1-vs-v2.sh", "compare.sh", "build-skill.sh", "verify_v3.py", "evaluate_search_quality.py"),
    )

    # 5. gemini-api (includes remote MCP https://gemini-api-docs-mcp.dev)
    _copy_tree(PC_PLUGINS / "gemini-api", PACK_ROOT / "gemini-api")

    # 6. obsidian
    _copy_tree(PC_PLUGINS / "obsidian", PACK_ROOT / "obsidian")

    # 7. google-antigravity-sdk
    _copy_tree(PC_PLUGINS / "google-antigravity-sdk", PACK_ROOT / "google-antigravity-sdk")

    lf_count = _normalize_lf(PACK_ROOT)

    total_files = 0
    total_bytes = 0
    print(f"[sync] Populated {PACK_ROOT} (normalized {lf_count} LF files):")
    for p in sorted(PACK_ROOT.iterdir()):
        if not p.is_dir():
            continue
        files = [f for f in p.rglob("*") if f.is_file()]
        sz = sum(f.stat().st_size for f in files)
        total_files += len(files)
        total_bytes += sz
        print(f"  - {p.name:<24} {len(files):>4} files  {sz / 1024:>7.1f} KB")
    print(f"[sync] Total: {total_files} files, {total_bytes / 1024:.1f} KB uncompressed")


if __name__ == "__main__":
    sync()
