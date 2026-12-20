#!/usr/bin/env python3
"""pack_apk_win.py - Cross-platform APK injector ensuring POSIX forward-slash ZIP entries."""
import os
import sys
import zipfile

STORED_EXTS = (".gz", ".tgz", ".zip", ".png", ".jpg", ".jpeg", ".mp3", ".webp")


def main():
    if len(sys.argv) < 4:
        print("Usage: pack_apk_win.py <unaligned.apk> <classes.dex> <assets_dir>", file=sys.stderr)
        sys.exit(2)
    apk_path, dex_path, assets_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    if not os.path.isfile(apk_path):
        raise FileNotFoundError(f"Base APK not found: {apk_path}")
    if not os.path.isfile(dex_path):
        raise FileNotFoundError(f"classes.dex not found: {dex_path}")

    count = 0
    with zipfile.ZipFile(apk_path, "a", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.write(dex_path, "classes.dex", compress_type=zipfile.ZIP_DEFLATED)
        count += 1
        if os.path.isdir(assets_dir):
            staging_parent = os.path.dirname(os.path.abspath(assets_dir))
            for root, _, files in os.walk(assets_dir):
                for fn in sorted(files):
                    full = os.path.join(root, fn)
                    rel = os.path.relpath(full, staging_parent).replace("\\", "/")
                    comp = zipfile.ZIP_STORED if fn.lower().endswith(STORED_EXTS) else zipfile.ZIP_DEFLATED
                    z.write(full, rel, compress_type=comp)
                    count += 1
    print(f"[OK] [06_package] Packed {count} entries into {apk_path} ({os.path.getsize(apk_path):,} bytes)")


if __name__ == "__main__":
    main()
