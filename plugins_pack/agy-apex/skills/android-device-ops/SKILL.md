---
name: android-device-ops
description: Use on Android (com.agy) for Shizuku elevated shell ops (rish), background scheduled/watcher tasks (agy-daemon), status bar notifications (agy-notify), native Termux package installs (pkg), flashlight control (torch), and handling /storage/emulated/0 noexec & git ownership quirks.
---

# Android Device Ops (OnePlus / ARM64 Sandbox)

## 1. Package Manager (`pkg`)
Install optional high-speed native ARM64 binaries directly into `$PREFIX/bin`:
```bash
pkg update
pkg install ripgrep nodejs jq radare2
agy-fix-paths
```
- Installing `ripgrep` automatically accelerates `agy-apex-context` `fast_rg_search` from Python fallback to native SIMD `rg`.
- Installing `radare2` automatically unlocks `r2_binary_analyze`, `mips32_asm_disasm`, and `r2_binary_diff`.
- Do NOT pass `-y` to `pkg install`.

## 2. Shizuku Elevated Shell (`rish`)
When Shizuku is running, `rish -c "<cmd>"` runs as `uid=2000(shell)`:
```bash
rish -c "pm list packages -3"
rish -c "logcat -d -t 100"
rish -c "dumpsys battery"
rish -c "ls -la /storage/emulated/0/Android/data"
```

## 3. Background Tasks & Notifications (`agy-daemon` / `agy-notify`)
```bash
agy-daemon status
agy-daemon task add --name "Watch Build" --interval 15m --command "agy-notify post -t 'AGY' -m 'Check complete'"
agy-notify post -t "Aero" -m "Task finished"
```

## 4. Shared Storage Hygiene
- Primary workspace root: `/storage/emulated/0/AIProjects`.
- `/storage/emulated/0` is mounted `noexec` — always run scripts as `python3 script.py` or `bash script.sh`.
- Always quote paths containing spaces and set `git config --global --add safe.directory "<path>"` when working in `/storage/emulated/0/AIProjects/...`.
