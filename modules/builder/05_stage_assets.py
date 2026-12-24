#!/usr/bin/env python3
"""
05_stage_assets.py - Stages runtime, web assets, env bundle, and AgArmor/Aero assets
into build/staging/assets. Cross-platform (Linux + Windows native, with Unix LF enforcement
on Android shell/config scripts so Windows CRLF checkouts never break Android exec).
"""
import sys
import hashlib
import os
import re
import shutil
import subprocess
import tempfile
import zipfile

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))
MODULES_DIR = os.path.join(PROJECT_ROOT, "modules")
if MODULES_DIR not in sys.path:
    sys.path.insert(0, MODULES_DIR)

from runner import prepare_runtime


def _normalize_lf_tree(root_dir):
    """Convert CRLF -> LF on all non-binary text files in root_dir (for Android Linux exec)."""
    converted = 0
    for dp, _, filenames in os.walk(root_dir):
        for fn in filenames:
            p = os.path.join(dp, fn)
            if not os.path.isfile(p) or os.path.islink(p):
                continue
            with open(p, "rb") as f:
                data = f.read()
            if b"\x00" in data[:4096]:
                continue
            if b"\r\n" in data:
                fixed = data.replace(b"\r\n", b"\n")
                with open(p, "wb") as f:
                    f.write(fixed)
                converted += 1
    return converted


def _is_already_iife(text):
    cleaned = re.sub(r"/\*[\s\S]*?\*/", "", text)
    lines = []
    for raw in cleaned.splitlines():
        s = raw.strip()
        if not s or s.startswith("//"):
            continue
        lines.append(s)
    if not lines:
        return False
    first, last = lines[0], lines[-1]
    starts_iife = first.startswith("(function") or first.startswith("!function") or first.startswith("(()")
    ends_iife = bool(re.search(r"}\)\(\);?$", last) or re.search(r"\)\(\);?$", last))
    return starts_iife and ends_iife


def _find_node():
    for cand in ("node", r"D:\Programmki\nodejs\node.exe", r"C:\Program Files\nodejs\node.exe"):
        found = shutil.which(cand) or (cand if os.path.isfile(cand) else None)
        if found:
            return found
    return None


def _build_web_bundles(web_src):
    manifest_path = os.path.join(web_src, "src.manifest")
    gen_dir = os.path.join(web_src, "generated")
    if not os.path.isfile(manifest_path):
        raise FileNotFoundError(f"web manifest not found: {manifest_path}")

    if os.path.exists(gen_dir):
        shutil.rmtree(gen_dir)
    os.makedirs(gen_dir, exist_ok=True)

    bundles = []
    cur_out = None
    cur_iife = False
    cur_parts = []
    src_count = 0

    def flush():
        nonlocal cur_out, cur_iife, cur_parts
        if cur_out is None:
            return
        body = "\n".join(cur_parts) + "\n"
        if cur_iife and not _is_already_iife(body):
            body = "(function(){\n" + body + "\n})();\n"
        dest = os.path.join(gen_dir, *cur_out.split("/"))
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w", encoding="utf-8", newline="\n") as f:
            f.write(body)
        bundles.append((cur_out, dest, os.path.getsize(dest)))
        cur_out = None
        cur_iife = False
        cur_parts = []

    with open(manifest_path, "r", encoding="utf-8") as mf:
        for raw in mf:
            line = raw.strip()
            if not line or line.startswith("#") or line.startswith(";"):
                continue
            if line.startswith("bundle "):
                flush()
                toks = line.split()
                if len(toks) >= 3 and toks[1] == "iife":
                    cur_iife = True
                    cur_out = toks[2]
                elif len(toks) >= 2:
                    cur_iife = False
                    cur_out = toks[1]
                else:
                    raise ValueError(f"invalid bundle line: {line}")
            elif line.startswith("src/"):
                if cur_out is None:
                    raise ValueError(f"src line before bundle: {line}")
                src_path = os.path.join(web_src, *line.split("/"))
                if not os.path.isfile(src_path):
                    raise FileNotFoundError(f"missing web source: {src_path}")
                with open(src_path, "r", encoding="utf-8") as sf:
                    cur_parts.append(sf.read().replace("\r\n", "\n"))
                src_count += 1
            else:
                raise ValueError(f"unrecognized manifest line: {line}")
    flush()

    main_src = os.path.join(web_src, "main.js")
    main_dst = os.path.join(gen_dir, "main.js")
    patch_py = os.path.join(web_src, "patch_main.py")
    shutil.copyfile(main_src, main_dst)
    subprocess.check_call([sys.executable, patch_py, main_dst], cwd=PROJECT_ROOT)

    print(f"[web] generated {len(bundles)} bundle(s) from {src_count} fragment(s):")
    for rel, _, sz in bundles:
        print(f"  {rel:<42} {sz:>8} bytes")

    node = _find_node()
    if node:
        print("[web] node --check:")
        with tempfile.TemporaryDirectory(prefix="agy_node_chk_") as tmp_dir:
            for rel, dest, _ in bundles:
                tmp_js = os.path.join(tmp_dir, os.path.basename(dest))
                shutil.copyfile(dest, tmp_js)
                subprocess.check_call([node, "--check", tmp_js])
                print(f"  ok   {rel}")
            tmp_main = os.path.join(tmp_dir, "main.js")
            shutil.copyfile(main_dst, tmp_main)
            subprocess.check_call([node, "--check", tmp_main])
            print("  ok   main.js")


def _build_env_assets(project_root):
    env_root = os.path.join(project_root, "env")
    env_dist = os.path.join(env_root, "dist", "env")
    bootstrap_tar = os.path.join(env_root, "bootstrap", "bootstrap.tar.gz")
    if not os.path.isfile(bootstrap_tar):
        raise FileNotFoundError(f"bootstrap.tar.gz missing: {bootstrap_tar}")

    if os.path.exists(env_dist):
        shutil.rmtree(env_dist)
    os.makedirs(os.path.join(env_dist, "bootstrap"), exist_ok=True)
    shutil.copytree(os.path.join(env_root, "pkg"), os.path.join(env_dist, "pkg"))
    shutil.copytree(os.path.join(env_root, "overlay"), os.path.join(env_dist, "overlay"))
    shutil.copyfile(bootstrap_tar, os.path.join(env_dist, "bootstrap", "bootstrap.tar.gz"))
    seed_pkgs = os.path.join(env_root, "seed-packages.txt")
    if os.path.isfile(seed_pkgs):
        shutil.copyfile(seed_pkgs, os.path.join(env_dist, "seed-packages.txt"))

    n_lf = _normalize_lf_tree(os.path.join(env_dist, "pkg")) + _normalize_lf_tree(os.path.join(env_dist, "overlay"))
    print(f"[env] normalized {n_lf} script/config file(s) to Unix LF.")
    subprocess.check_call([sys.executable, os.path.join(env_root, "scripts", "make_manifest.py"), env_dist], cwd=project_root)


def stage_assets(staging_dir, no_bypass=False):
    no_bypass = no_bypass or (os.environ.get("NO_BYPASS") == "1") or (os.environ.get("SKIP_GATES") == "1")
    assets_dir = os.path.join(staging_dir, "assets")
    runtime_dst = os.path.join(assets_dir, "runtime")
    web_dst = os.path.join(assets_dir, "web")
    os.makedirs(assets_dir, exist_ok=True)

    # Ensure core shims/seed have Unix LF before manifest hashing
    n_shim_lf = 0
    for sub in ("shims", "seed"):
        p = os.path.join(PROJECT_ROOT, "modules", "core", sub)
        if os.path.isdir(p):
            n_shim_lf += _normalize_lf_tree(p)
    if n_shim_lf:
        print(f"[*] Normalized {n_shim_lf} core shim/seed file(s) to Unix LF.")

    print(f"[*] Staging fully patched runtime assets (no_bypass={no_bypass}) -> {runtime_dst}...")
    ok = prepare_runtime.prepare(dest_runtime_dir=runtime_dst, no_bypass=no_bypass)
    if not ok:
        raise RuntimeError("Failed to prepare and stage runtime assets!")

    web_src = os.path.join(PROJECT_ROOT, "web")
    if os.path.isdir(web_src):
        print(f"[*] Building web bundles (native Python)...")
        _build_web_bundles(web_src)

        print(f"[*] Staging web assets from {web_src} -> {web_dst}...")
        if os.path.exists(web_dst):
            shutil.rmtree(web_dst)

        def web_ignore(directory, files):
            ignored = set()
            rel_dir = os.path.relpath(directory, web_src)
            if rel_dir == ".":
                for name in ("main.js", "src", "tests", "build.sh", "patch_main.py", "src.manifest"):
                    if name in files:
                        ignored.add(name)
            return ignored

        shutil.copytree(web_src, web_dst, ignore=web_ignore)
        print("[OK] Staged web assets.")

    env_src = os.path.join(PROJECT_ROOT, "env", "dist", "env")
    env_dst = os.path.join(assets_dir, "env")
    print(f"[*] Rebuilding & staging env assets -> {env_dst}...")
    _build_env_assets(PROJECT_ROOT)
    if os.path.exists(env_dst):
        shutil.rmtree(env_dst)
    shutil.copytree(env_src, env_dst)
    print("[OK] Staged env assets.")

    armor_src = os.path.join(PROJECT_ROOT, "armor")
    armor_dst = os.path.join(assets_dir, "armor")
    if os.path.isdir(armor_src):
        print(f"[*] Staging AgArmor/Aero assets from {armor_src} -> {armor_dst}...")
        if os.path.exists(armor_dst):
            shutil.rmtree(armor_dst)
        shutil.copytree(armor_src, armor_dst)
        _normalize_lf_tree(armor_dst)
        print("[OK] Staged armor assets.")

    plugins_src = os.path.join(PROJECT_ROOT, "plugins_pack")
    if os.path.isdir(plugins_src):
        zip_dst = os.path.join(assets_dir, "plugins_pack.zip")
        sha_dst = os.path.join(assets_dir, "plugins_pack.sha256")
        print(f"[*] Packing Apex plugins_pack -> {zip_dst}...")
        _normalize_lf_tree(plugins_src)
        file_count = 0
        with zipfile.ZipFile(zip_dst, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            for dp, dirnames, filenames in os.walk(plugins_src):
                dirnames[:] = sorted(d for d in dirnames if d != "__pycache__" and not d.startswith(".git"))
                for fn in sorted(filenames):
                    if fn.endswith((".pyc", ".pyo")):
                        continue
                    fp = os.path.join(dp, fn)
                    rel = os.path.relpath(fp, plugins_src).replace("\\", "/")
                    zi = zipfile.ZipInfo(rel, date_time=(2026, 12, 19, 0, 0, 0))
                    zi.compress_type = zipfile.ZIP_DEFLATED
                    with open(fp, "rb") as f:
                        zf.writestr(zi, f.read())
                    file_count += 1
        h = hashlib.sha256()
        with open(zip_dst, "rb") as f:
            for chunk in iter(lambda: f.read(65536), b""):
                h.update(chunk)
        digest = h.hexdigest()
        with open(sha_dst, "w", encoding="utf-8", newline="\n") as f:
            f.write(digest + "\n")
        print(f"[OK] Packed {file_count} plugin files ({os.path.getsize(zip_dst) / 1024:.1f} KB, sha256={digest[:12]}).")

    print(f"[OK] Staged all assets into {assets_dir}")
    return assets_dir


def main():
    staging_dir = os.path.join(PROJECT_ROOT, "build", "staging")
    no_bypass = (os.environ.get("NO_BYPASS") == "1") or (os.environ.get("SKIP_GATES") == "1")
    for arg in sys.argv[1:]:
        if arg in ("--no-bypass", "--nobypass", "--skip-gates", "--no-gates", "--standard"):
            no_bypass = True
        elif arg in ("--bypass", "--region-bypass", "--with-bypass"):
            no_bypass = False
        elif not arg.startswith("-"):
            staging_dir = arg
    stage_assets(staging_dir, no_bypass=no_bypass)


if __name__ == "__main__":
    main()
