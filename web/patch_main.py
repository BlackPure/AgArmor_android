#!/usr/bin/env python3
"""
web/patch_main.py - Dynamic patcher for web/main.js (supports Antigravity 2.11.x and 2.42.x).
Injects Desktop Mode toggle into Appearance settings cleanly and idempotently.
"""
import os
import re
import sys


def patch_main(file_path):
    if not os.path.isfile(file_path):
        print(f"[web-patch] file not found: {file_path}", file=sys.stderr)
        return False

    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()

    if "Desktop Mode" in content or "ag_desktop_mode" in content:
        print("[web-patch] Desktop Mode toggle already present in main.js")
    else:
        content = _inject_desktop_mode(content)

    # Patch 2: Default Interactive Folder Picker to /storage/emulated/0/AIProjects instead of app-private /data/user/0/...
    if "/storage/emulated/0/AIProjects" not in content:
        fp_re = re.compile(
            r'(showInteractiveFolderPicker,[A-Za-z0-9_$]+=[A-Za-z0-9_$]+\.recordError,([A-Za-z0-9_$]+)=[A-Za-z0-9_$]+\?[A-Za-z0-9_$]+\(typeof\s+[A-Za-z0-9_$]+==="string"\?[A-Za-z0-9_$]+\([A-Za-z0-9_$]+\):[A-Za-z0-9_$]+\):"/";)'
        )
        m_fp = fp_re.search(content)
        if m_fp:
            var_l = m_fp.group(2)
            override = (
                f'{m_fp.group(1)}'
                f'if(!{var_l}||{var_l}==="/"||{var_l}.startsWith("/data/user/")||{var_l}.startsWith("/data/data/"))'
                f'{var_l}="/storage/emulated/0/AIProjects";'
            )
            content = content.replace(m_fp.group(1), override, 1)
            print(f"[web-patch] Patched InteractiveFolderPicker default path -> /storage/emulated/0/AIProjects (var={var_l})")
        else:
            print("[web-patch] WARN: InteractiveFolderPicker anchor not found", file=sys.stderr)

    # Patch 3: Hide native THEME_MODE selector (dark-only Obsidian Graphite)
    tm_re = re.compile(r'(\[[A-Za-z0-9_$]+\.THEME_MODE\]:\{feature:\{visible:)!0(\})')
    if tm_re.search(content):
        content, n_tm = tm_re.subn(r'\g<1>!1\g<2>', content, count=1)
        if n_tm:
            print("[web-patch] Patched THEME_MODE visibility -> !1 (dark-only)")
    elif re.search(r'\[[A-Za-z0-9_$]+\.THEME_MODE\]:\{feature:\{visible:!1\}', content):
        print("[web-patch] THEME_MODE already hidden in main.js")
    else:
        print("[web-patch] WARN: THEME_MODE anchor not found", file=sys.stderr)

    with open(file_path, "w", encoding="utf-8") as f:
        f.write(content)
    return True


def _inject_desktop_mode(content):

    # Detect Switch and setting-row components dynamically
    item_comp = "E1"
    switch_comp = "TZ"
    react_id = "H"
    sw_m = re.search(
        r'([A-Za-z0-9_$]+)\.createElement\(([A-Za-z0-9_$]+),\{label:[^,]+,[^}]*?description:[^,]+,[^}]*?rightElement:\1\.createElement\(([A-Za-z0-9_$]+),\{checked:',
        content,
    )
    if sw_m:
        react_id = sw_m.group(1)
        item_comp = sw_m.group(2)
        switch_comp = sw_m.group(3)

    # Path A: Antigravity 2.42.x Appearance component (i18n-based `id:"theme"`)
    m242 = re.search(
        r'(P=g!==3;var\s+Q=g!==2,R=chrome\.i18n\.getMessage\([^)]+\))',
        content,
    )
    theme242 = re.search(
        r'([A-Za-z0-9_$]+)\.createElement\(([A-Za-z0-9_$]+),\s*\{title:R,id:"theme"\},\s*\1\.createElement\(([A-Za-z0-9_$]+),null,',
        content,
    )
    if m242 and theme242:
        r_id = theme242.group(1)
        injected_hook = (
            f"var [isDesktop,setIsDesktop]=(0,{r_id}.useState)(()=>{{"
            "try{if(window.Android&&typeof window.Android.isDesktopMode==='function')return window.Android.isDesktopMode();"
            "var s=localStorage.getItem('ag_desktop_mode');return s===null?!1:s==='true'}catch(_){return !1}});"
            f"var onDesktopToggle=(0,{r_id}.useCallback)(v=>{{"
            "setIsDesktop(v);try{localStorage.setItem('ag_desktop_mode',String(v));"
            "if(window.Android&&typeof window.Android.setDesktopMode==='function')window.Android.setDesktopMode(v)}catch(_){}},[]);"
            + m242.group(1)
        )
        desktop_row = (
            f'{r_id}.createElement({item_comp},{{label:"Desktop Mode",'
            f'description:"Use desktop viewport and user agent for the workspace",'
            f'rightElement:{r_id}.createElement({switch_comp},{{checked:isDesktop,onCheckedChange:onDesktopToggle}})}}),'
        )
        content = content.replace(m242.group(1), injected_hook, 1)
        content = content.replace(theme242.group(0), theme242.group(0) + desktop_row, 1)
        print(f"[web-patch] Patched Desktop Mode toggle into 2.42.x main.js (react={r_id}, row={item_comp}, switch={switch_comp})")
        return content

    # Path B: Legacy 2.11.x Appearance component
    hook_pattern = re.compile(
        r'(var\s+[A-Za-z0-9_$]+=[A-Za-z0-9_$]+!==3,\s*[A-Za-z0-9_$]+=[A-Za-z0-9_$]+!==2,\s*[A-Za-z0-9_$]+=[A-Za-z0-9_$]+=>\s*[A-Za-z0-9_$]+=>\{.*?\};)'
    )
    hook_match = hook_pattern.search(content)
    theme_idx = content.find('{label:"Theme"')
    theme_match = None
    if theme_idx != -1:
        window_text = content[max(0, theme_idx - 100):min(len(content), theme_idx + 500)]
        theme_match = re.search(
            r'([A-Za-z0-9_$]+)\.createElement\(([A-Za-z0-9_$]+),\{label:"Theme",.*?onSelect:[A-Za-z0-9_$]+\}\)',
            window_text,
        )
        if theme_match:
            react_id = theme_match.group(1)

    if hook_match and theme_match:
        orig_hook = hook_match.group(1)
        injected_hook = (
            f"var [isDesktop,setIsDesktop]=(0,{react_id}.useState)(()=>{{"
            "try{if(window.Android&&typeof window.Android.isDesktopMode==='function')return window.Android.isDesktopMode();"
            "var s=localStorage.getItem('ag_desktop_mode');return s===null?!1:s==='true'}catch(_){return !1}});"
            f"var onDesktopToggle=(0,{react_id}.useCallback)(v=>{{"
            "setIsDesktop(v);try{localStorage.setItem('ag_desktop_mode',String(v));"
            "if(window.Android&&typeof window.Android.setDesktopMode==='function')window.Android.setDesktopMode(v)}catch(_){}},[]);"
            + orig_hook
        )
        orig_theme = theme_match.group(0)
        injected_theme = (
            orig_theme
            + f',{react_id}.createElement({item_comp},{{label:"Desktop Mode",description:"Use desktop viewport and user agent for the workspace",'
            + f'rightElement:{react_id}.createElement({switch_comp},{{checked:isDesktop,onCheckedChange:onDesktopToggle}})}})'
        )
        content = content.replace(orig_hook, injected_hook, 1)
        content = content.replace(orig_theme, injected_theme, 1)
        print("[web-patch] Patched Desktop Mode toggle into legacy main.js")
        return content

    print("[web-patch] WARN: Desktop Mode anchor not found; leaving main.js intact", file=sys.stderr)
    return content


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "main.js")
    if not patch_main(path):
        sys.exit(1)
