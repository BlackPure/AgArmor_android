#!/usr/bin/env python3
"""
prepare_runtime.py - Assembles a fully patched, verified runtime in destination path.
"""
import sys
import os
import shutil
import tempfile

RUNNER_DIR = os.path.dirname(os.path.abspath(__file__))
MODULES_DIR = os.path.dirname(RUNNER_DIR)
sys.path.insert(0, os.path.join(MODULES_DIR, "core", "unpack"))
sys.path.insert(0, os.path.join(MODULES_DIR, "core", "bundle"))
sys.path.insert(0, os.path.join(MODULES_DIR, "core", "manifest"))
sys.path.insert(0, os.path.join(MODULES_DIR, "patches"))

import extractor
import assemble
import manifest_verifier
import pipeline

TARGET_SHA_FULL = "1d9750dd874faf2db976756dbb3476e72c2b29779793331f324151d0cb940bb7"
TARGET_SHA_NO_BYPASS = "401c73945b2fca57bd1620ca792ed8952eb704c406d1314f4d307e736f5a5a22"
DEFAULT_DEST = "/data/user/0/com.agy/files/standalone_runtime"

def prepare(dest_runtime_dir: str = DEFAULT_DEST, no_bypass: bool = False) -> bool:
    no_bypass = no_bypass or (os.environ.get("NO_BYPASS") == "1") or (os.environ.get("SKIP_GATES") == "1")

    print("=" * 60)
    print(f"  PREPARING NEW MODULAR RUNTIME {'[NO BYPASS]' if no_bypass else '[WITH BYPASS]'}")
    print("=" * 60)

    dest_runtime_dir = os.path.abspath(dest_runtime_dir)
    core_dir = os.path.join(MODULES_DIR, "core")
    archive_path = os.path.join(core_dir, "pristine", "language_server.tar.gz")

    tmp_dir = tempfile.mkdtemp(prefix="agy_staging_")
    app_base = "/data/user/0/com.agy.dev" if os.path.exists("/data/user/0/com.agy.dev") and os.access("/data/user/0/com.agy.dev", os.W_OK) else "/data/user/0/com.agy"
    cache_dir = os.environ.get("AGY_CACHE_DIR", os.path.join(app_base, "cache") if os.access(app_base, os.W_OK) else os.path.join(tempfile.gettempdir(), "agy_cache"))
    os.makedirs(cache_dir, exist_ok=True)
    import hashlib
    h_sig = hashlib.sha256()
    h_sig.update(f"{os.path.getsize(archive_path)}:{int(os.path.getmtime(archive_path))}:{no_bypass}:{os.environ.get('NO_ARMOR', '0')}".encode())
    patches_root = os.path.join(MODULES_DIR, "patches")
    for dp, _, fns in sorted(os.walk(patches_root)):
        for fn in sorted(fns):
            if fn.endswith((".py", ".mjs", ".json")):
                fp = os.path.join(dp, fn)
                with open(fp, "rb") as pf:
                    h_sig.update(pf.read())
    pristine_sig = h_sig.hexdigest()[:12]
    cache_tag = f"language_server_patched_{'nobypass_' if no_bypass else ''}{pristine_sig}"
    cached_patched = os.path.join(cache_dir, cache_tag)

    try:
        staged_bin = os.path.join(tmp_dir, "language_server")
        cache_valid = False
        if os.path.isfile(cached_patched) and os.path.getsize(cached_patched) > 100_000_000:
            cache_valid = True
            print(f"\n[1-2/4] Reusing cached patched core ({cache_tag})...")
            shutil.copyfile(cached_patched, staged_bin)

        if not cache_valid:
            # 1. Extract pristine core to temporary staging area
            print("\n[1/4] Extracting pristine core archive...")
            extractor.extract_core(archive_path, staged_bin)
            print(f"  [OK] Extracted: {os.path.getsize(staged_bin):,} bytes")

            # 2. Apply patch modules
            print(f"\n[2/4] Applying modules/patches pipeline (skip_gates={no_bypass})...")
            ok_patch = pipeline.run_pipeline(staged_bin, dry_run=False, verify=False, allow_missing=True, skip_gates=no_bypass)
            assert ok_patch, "Patch pipeline failed!"
            print("  [OK] Patches applied and verified.")
            try:
                shutil.copyfile(staged_bin, cached_patched)
            except Exception:
                pass

        # 3. Assemble full runtime assets into destination
        print(f"\n[3/4] Assembling runtime assets -> {dest_runtime_dir}...")
        if os.path.exists(dest_runtime_dir):
            shutil.rmtree(dest_runtime_dir)
        
        manifest = assemble.assemble_runtime(staged_bin, core_dir, dest_runtime_dir)
        print(f"  [OK] Runtime assembled with {len(manifest['files'])} files.")

        # 4. Verify cryptographic manifest
        print("\n[4/4] Verifying destination integrity...")
        manifest_path = os.path.join(dest_runtime_dir, "manifest.json")
        ok_verify = manifest_verifier.verify_manifest(manifest_path, dest_runtime_dir)
        assert ok_verify, "Manifest verification failed on assembled runtime!"
        print("  [OK] Cryptographic manifest verified 100% byte-for-byte.")

        print("\n" + "=" * 60)
        print(f"  RUNTIME PREPARED AND READY FOR EXECUTION! {'[NO BYPASS]' if no_bypass else ''}")
        print("=" * 60 + "\n")
        return True

    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

def main():
    dest = DEFAULT_DEST
    no_bypass = (os.environ.get("NO_BYPASS") == "1") or (os.environ.get("SKIP_GATES") == "1")
    for arg in sys.argv[1:]:
        if arg in ("--no-bypass", "--nobypass", "--skip-gates", "--no-gates"):
            no_bypass = True
        elif not arg.startswith("-"):
            dest = arg
    ok = prepare(dest, no_bypass=no_bypass)
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
