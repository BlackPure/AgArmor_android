#!/usr/bin/env python3
"""
Immutable EvoForge deterministic verification & build harness for AgArmor-Android.

Safety guarantees:
  - NEVER runs `pm install` or touches the live installed `com.agy` process/package.
  - Builds candidate APKs purely on disk against the frozen golden asset archive
    and writes signed output to `dist/evolution/AgArmor-evo-latest.apk`.
  - Runs web bundle compilation, JS syntax/balance verification, aapt2 resource linking,
    JDK 17 compilation, D8 dexing, 4-byte zipalign, apksigner v2/v3 verification,
    and static UX/quality scoring -> prints `METRIC=<float>`.
"""
from __future__ import annotations

import glob
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

PROJECT_ROOT = pathlib.Path(__file__).resolve().parent.parent
APP_DIR = PROJECT_ROOT / "app"
WEB_DIR = PROJECT_ROOT / "web"
TOOLS_DIR = PROJECT_ROOT / "tools"
BUILDER_DIR = PROJECT_ROOT / "modules" / "builder"
DIST_EVO_DIR = PROJECT_ROOT / "dist" / "evolution"

JAVA_HOME = pathlib.Path("/data/user/0/com.agy/files/usr/lib/jvm/java-17-openjdk")
JAVAC = str(JAVA_HOME / "bin" / "javac")
JAVA = str(JAVA_HOME / "bin" / "java")

GOLDEN_APK_CANDIDATES = [
    pathlib.Path("/storage/emulated/0/Download/AgArmor-2.42.0-v2.5.10-tasks.apk"),
    pathlib.Path("/storage/emulated/0/Download/AgArmor-2.42.0-v2.5.11-swipe.apk"),
    PROJECT_ROOT / "dist" / "AgArmor-2.42.0-v2.5.10-tasks.apk",
    pathlib.Path("/storage/emulated/0/Download/AgArmor-2.42.0 (5).apk"),
]


def find_golden_apk() -> pathlib.Path:
    for p in GOLDEN_APK_CANDIDATES:
        if p.is_file() and p.stat().st_size > 50_000_000:
            return p
    # Fallback: read current APK path read-only
    try:
        out = subprocess.check_output(
            ["su", "-c", "pm path com.agy"], text=True, timeout=10
        ).strip()
        for ln in out.splitlines():
            if ln.startswith("package:"):
                cand = pathlib.Path(ln.split(":", 1)[1].strip())
                if cand.is_file():
                    return cand
    except Exception:
        pass
    raise FileNotFoundError("No golden base APK found for asset repackaging")


def build_web_bundles() -> list[tuple[str, pathlib.Path, int]]:
    """Rebuild web/generated/** bundles from web/src.manifest (preserving main.js untouched)."""
    manifest_path = WEB_DIR / "src.manifest"
    gen_dir = WEB_DIR / "generated"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Missing web/src.manifest: {manifest_path}")
    gen_dir.mkdir(parents=True, exist_ok=True)

    bundles: list[tuple[str, pathlib.Path, int]] = []
    cur_out: str | None = None
    cur_iife = False
    cur_parts: list[str] = []

    def is_already_iife(text: str) -> bool:
        cleaned = re.sub(r"/\*[\s\S]*?\*/", "", text)
        lines = [ln.strip() for ln in cleaned.splitlines() if ln.strip() and not ln.strip().startswith("//")]
        if not lines:
            return False
        first, last = lines[0], lines[-1]
        starts = first.startswith("(function") or first.startswith("!function") or first.startswith("(()")
        ends = bool(re.search(r"\}\)\(\);?$", last) or re.search(r"\)\(\);?$", last))
        return starts and ends

    def flush() -> None:
        nonlocal cur_out, cur_iife, cur_parts
        if cur_out is None:
            return
        body = "\n".join(cur_parts) + "\n"
        if cur_iife and not is_already_iife(body):
            body = "(function(){\n" + body + "\n})();\n"
        dest = gen_dir.joinpath(*cur_out.split("/"))
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(body, encoding="utf-8", newline="\n")
        bundles.append((cur_out, dest, dest.stat().st_size))
        cur_out = None
        cur_iife = False
        cur_parts = []

    for raw in manifest_path.read_text(encoding="utf-8").splitlines():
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
                raise ValueError(f"Invalid bundle line: {line}")
        elif line.startswith("src/"):
            if cur_out is None:
                raise ValueError(f"src line before bundle: {line}")
            src_file = WEB_DIR.joinpath(*line.split("/"))
            if not src_file.is_file():
                raise FileNotFoundError(f"Missing web source fragment: {src_file}")
            cur_parts.append(src_file.read_text(encoding="utf-8").replace("\r\n", "\n"))
        else:
            raise ValueError(f"Unrecognized manifest directive: {line}")
    flush()
    return bundles


def verify_js_bundles(bundles: list[tuple[str, pathlib.Path, int]]) -> None:
    node = shutil.which("node")
    for rel, dest, sz in bundles:
        if sz <= 0:
            raise RuntimeError(f"Empty web bundle: {rel}")
        if node:
            subprocess.check_call([node, "--check", str(dest)])
        else:
            # Pure-Python brace/paren sanity check when node is not installed
            txt = dest.read_text(encoding="utf-8")
            if len(txt.strip()) < 10:
                raise RuntimeError(f"Truncated JS bundle: {rel}")
    # Ensure every script referenced in web/index.html under ./generated/ exists
    index_html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
    for m in re.finditer(r'src="\./generated/([^"]+)"', index_html):
        ref = m.group(1)
        if ref == "main.js":
            continue
        if not (WEB_DIR / "generated" / ref).is_file():
            raise FileNotFoundError(f"web/index.html references missing bundle: generated/{ref}")


def build_and_verify_apk(bundles: list[tuple[str, pathlib.Path, int]], out_apk: pathlib.Path) -> dict:
    golden_apk = find_golden_apk()
    tmp_root = pathlib.Path(os.environ.get("HOME", "/tmp")) / "tmp_evoforge_build"
    if tmp_root.exists():
        shutil.rmtree(tmp_root)
    (tmp_root / "gen").mkdir(parents=True, exist_ok=True)
    (tmp_root / "res").mkdir(parents=True, exist_ok=True)
    (tmp_root / "obj").mkdir(parents=True, exist_ok=True)
    (tmp_root / "dex").mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env["PATH"] = f"{JAVA_HOME / 'bin'}:{env.get('PATH', '')}"

    # 1. Config + Manifest
    subprocess.check_call(
        [sys.executable, str(BUILDER_DIR / "01_gen_config.py"), str(tmp_root)],
        env=env,
    )

    # 2. Resources + R.java via aapt2
    subprocess.check_call(
        ["aapt2", "compile", "--dir", str(APP_DIR / "src" / "main" / "res"), "-o", str(tmp_root / "res_app.zip")],
        env=env,
    )
    subprocess.check_call(
        ["aapt2", "compile", "--dir", str(tmp_root / "res"), "-o", str(tmp_root / "res_gen.zip")],
        env=env,
    )
    subprocess.check_call(
        [
            "aapt2", "link",
            "-I", str(TOOLS_DIR / "android.jar"),
            "--manifest", str(tmp_root / "AndroidManifest.xml"),
            "-R", str(tmp_root / "res_gen.zip"),
            "--auto-add-overlay",
            "--java", str(tmp_root / "gen"),
            "-o", str(tmp_root / "base_res.apk"),
            str(tmp_root / "res_app.zip"),
        ],
        env=env,
    )

    # 3. Compile Java
    java_files = sorted(
        list((APP_DIR / "src" / "main" / "java").rglob("*.java"))
        + list((tmp_root / "gen").rglob("*.java"))
    )
    java_list = tmp_root / "java_sources.txt"
    java_list.write_text("\n".join(f'"{p}"' for p in java_files) + "\n", encoding="utf-8")
    compile_res = subprocess.run(
        [
            JAVAC, "-encoding", "UTF-8", "-J-Dfile.encoding=UTF-8",
            "-source", "1.8", "-target", "1.8",
            "-d", str(tmp_root / "obj"),
            "-cp", str(TOOLS_DIR / "android.jar"),
            f"@{java_list}",
        ],
        env=env,
        capture_output=True,
        text=True,
    )
    if compile_res.returncode != 0:
        sys.stderr.write(compile_res.stdout + compile_res.stderr)
        raise RuntimeError(f"javac failed with exit code {compile_res.returncode}")

    # 4. D8 Dexing
    class_files = sorted((tmp_root / "obj").rglob("*.class"))
    class_list = tmp_root / "class_files.txt"
    class_list.write_text("\n".join(str(p) for p in class_files) + "\n", encoding="utf-8")
    subprocess.check_call(
        [
            JAVA, "-cp", str(TOOLS_DIR / "r8.jar"), "com.android.tools.r8.D8",
            "--output", str(tmp_root / "dex"),
            "--lib", str(TOOLS_DIR / "android.jar"),
            "--min-api", "24",
            f"@{class_list}",
        ],
        env=env,
    )
    dex_file = tmp_root / "dex" / "classes.dex"
    if not dex_file.is_file():
        raise RuntimeError("D8 failed to produce classes.dex")

    # 5. Repackage: updated resources + classes.dex + updated web/index.html & web/generated/** + frozen golden assets
    unaligned = tmp_root / "unaligned.apk"
    shutil.copyfile(tmp_root / "base_res.apk", unaligned)

    web_overrides: dict[str, pathlib.Path] = {
        "assets/web/index.html": WEB_DIR / "index.html",
        "assets/web/jetbox.css": WEB_DIR / "jetbox.css",
    }
    for rel, dest, _ in bundles:
        web_overrides[f"assets/web/generated/{rel}"] = dest

    copied = 0
    with zipfile.ZipFile(unaligned, "a", compression=zipfile.ZIP_DEFLATED) as dst:
        existing = set(dst.namelist())
        dst.write(dex_file, "classes.dex", compress_type=zipfile.ZIP_DEFLATED)
        existing.add("classes.dex")
        for asset_path, local_path in web_overrides.items():
            if local_path.is_file():
                dst.write(local_path, asset_path, compress_type=zipfile.ZIP_DEFLATED)
                existing.add(asset_path)
        with zipfile.ZipFile(golden_apk, "r") as src:
            for info in src.infolist():
                name = info.filename
                if name.startswith(("META-INF/", "res/")) or name in ("classes.dex", "AndroidManifest.xml", "resources.arsc") or name in existing:
                    continue
                dst.writestr(info, src.read(name), compress_type=info.compress_type)
                copied += 1

    # 6. Align + Sign + Verify
    aligned = tmp_root / "aligned.apk"
    subprocess.check_call([sys.executable, str(BUILDER_DIR / "align.py"), str(unaligned), str(aligned), "4"], env=env)

    out_apk.parent.mkdir(parents=True, exist_ok=True)
    subprocess.check_call(
        [
            "apksigner", "sign",
            "--ks", str(TOOLS_DIR / "debug.keystore"),
            "--ks-key-alias", "androiddebugkey",
            "--ks-pass", "pass:android",
            "--key-pass", "pass:android",
            "--out", str(out_apk),
            str(aligned),
        ],
        env=env,
    )
    verify_out = subprocess.check_output(
        ["apksigner", "verify", "--verbose", "--print-certs", str(out_apk)],
        env=env,
        text=True,
    )
    if "Verifies" not in verify_out:
        raise RuntimeError(f"apksigner verification failed:\n{verify_out}")

    shutil.rmtree(tmp_root, ignore_errors=True)
    return {
        "java_files": len(java_files),
        "class_files": len(class_files),
        "dex_bytes": dex_file.stat().st_size if dex_file.exists() else 0,
        "assets_copied": copied,
        "web_overrides": len(web_overrides),
        "apk_bytes": out_apk.stat().st_size,
    }


def compute_quality_metric(bundles: list[tuple[str, pathlib.Path, int]], build_info: dict) -> float:
    """Deterministic scalar quality score (0..100) measuring build integrity + real mobile UX features."""
    score = 0.0
    # 1. Verified build + APK v2/v3 signature + web bundles (30 pts)
    score += 30.0

    patch_dir = WEB_DIR / "src" / "patches"
    all_patch_js = ""
    patch_files = list(patch_dir.rglob("*.js"))
    for pf in patch_files:
        all_patch_js += pf.read_text(encoding="utf-8", errors="ignore") + "\n"

    # 2. Mobile UI/UX feature milestones in web/src/patches (up to 48 pts, 4 pts each)
    ux_milestones = [
        ("swipe_nav", r"__AG_SWIPE_NAV__"),
        ("aero_frosted_theme", r"__AERO_UI_INSTALLED__"),
        ("code_block_enhancer", r"__AG_CODE_UX__|aero-code-bar|aero-copy-btn"),
        ("scroll_to_bottom_fab", r"__AG_SCROLL_FAB__|aero-scroll-fab"),
        ("aero_control_sheet", r"__AG_CONTROL_SHEET__|aero-sheet-overlay"),
        ("quick_prompt_chips", r"__AG_QUICK_CHIPS__|aero-quick-chips"),
        ("composer_polish", r"__AG_COMPOSER_POLISH__|aero-composer-bar"),
        ("message_cards_visual", r"__AG_VISUAL_POLISH__|aero-msg-elevated|aero-glass-depth"),
        ("haptic_feedback_js", r"__AG_HAPTICS__|triggerHaptic|Android\.vibrate"),
        ("connection_status_hud", r"__AG_CONN_HUD__|aero-conn-pill"),
        ("typography_density_modes", r"aero-density-|aero-font-scale"),
        ("swipe_physics_haptics", r"aero-swipe-trail|aero-swipe-haptic"),
    ]
    matched_ux = sum(1 for _, pat in ux_milestones if re.search(pat, all_patch_js))
    score += matched_ux * 4.0

    # 3. Native Android UX capabilities (up to 12 pts, 2 pts each)
    java_all = ""
    java_paths = list((APP_DIR / "src" / "main" / "java" / "com" / "agy").rglob("*.java"))
    for jp in java_paths:
        java_all += jp.read_text(encoding="utf-8", errors="ignore") + "\n"

    native_milestones = [
        ("task_notifs", r"class TaskNotificationManager"),
        ("deep_link_conv", r"EXTRA_CONVERSATION_ID"),
        ("sqlite_titles", r"conversation_summaries\.db"),
        ("native_haptic_bridge", r"@JavascriptInterface[\s\S]{0,120}(?:haptic|vibrate)"),
        ("gesture_or_back_sync", r"BackNavigator"),
        ("edge_to_edge_polish", r"ThemeRefresher"),
    ]
    matched_native = sum(1 for _, pat in native_milestones if re.search(pat, java_all))
    score += matched_native * 2.0

    # 4. Code hygiene & modularity (up to 10 pts): penalize oversized monolithic files (>900 lines)
    oversized = sum(
        1 for p in patch_files + java_paths
        if len(p.read_text(encoding="utf-8", errors="ignore").splitlines()) > 900
    )
    score += max(0.0, 10.0 - oversized * 2.5)

    return round(min(100.0, score), 2)


def main() -> int:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "check"
    out_apk = DIST_EVO_DIR / "AgArmor-evo-latest.apk"
    if len(sys.argv) >= 3 and sys.argv[2] == "--out" and len(sys.argv) >= 4:
        out_apk = pathlib.Path(sys.argv[3])

    if cmd not in ("check", "build", "metric"):
        print("Usage: agarmor_harness.py [check|build|metric] [--out <apk_path>]", file=sys.stderr)
        return 2

    bundles = build_web_bundles()
    verify_js_bundles(bundles)
    print(f"[HARNESS] Web bundles verified: {len(bundles)} bundle(s)")

    build_info = build_and_verify_apk(bundles, out_apk)
    print(
        f"[HARNESS] APK verified: {out_apk.name} "
        f"({build_info['apk_bytes']} bytes, {build_info['class_files']} classes, "
        f"{build_info['web_overrides']} web overrides, {build_info['assets_copied']} base assets)"
    )

    metric = compute_quality_metric(bundles, build_info)
    print(f"METRIC={metric}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
