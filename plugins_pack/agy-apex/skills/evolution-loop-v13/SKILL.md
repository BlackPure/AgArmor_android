---
name: evolution-loop-v13
description: >-
  Use when running autonomous multi-round improvement loops (.evolution v13) to
  upgrade Antigravity capabilities (MCP tools, skills, workflows) or when attaching
  the .evolution pipeline to another workspace (web apps, CLI tools, or emulator/binary
  projects such as PataponAI).
---

# `.evolution v13` Autonomous Improvement Loop

Core control files live in `D:\AIProjects\.evolution\`:
- `AGENT_RULES_AND_PROMPTS.md` — System prompts for Scout/Harvester (`Obscura` + `search_web`), Hot-Shift Engineer (5-6 rounds per shift), and Blind Verifier.
- `dev_harness.py` — Automated verification gate (`check`: syntax, Obscura check, MCP stdio smoke test, plugin/skill lint, `CODE_INDEX.md` refresh).
- `browser_ctl.py` — Dual-engine headless controller (`Obscura` Rust+V8 primary, Chromium fallback).
- `STATE.json`, `PRODUCT_MAP.md`, `DEV_MEMORY.md`, `CODE_INDEX.md`, `CHANGELOG.md`, `current_spec.md`.

## Executing One Evolution Round

1. **Scout Phase (Blind External Research):**
   Run `obscura_harvest` / `browser_ctl.py scrape` + `search_web` to inspect top GitHub projects, Claude Code/Cursor/Codex/Gemini workflows, and open issues. Do NOT duplicate already-built features listed in `PRODUCT_MAP.md`. Output a sharp 60-90 line spec into `current_spec.md`.
2. **Engineering Phase (Hot-Shift Developer, 5-6 Rounds per Shift):**
   Read `DEV_MEMORY.md`, `CODE_INDEX.md`, and `current_spec.md`. Implement 1 flagship capability (MCP tool, CLI utility, skill, or workflow library) + fix any defects discovered during verification. Keep every module concise and modular.
3. **Verification Gate (Zero Errors):**
   ```powershell
   C:\Python315\python.exe D:\AIProjects\.evolution\dev_harness.py check
   ```
   Confirm exit code `0`, MCP handshake pass, and `CODE_INDEX.md` regeneration.
4. **State Persistence & Global Sync:**
   Update `DEV_MEMORY.md`, `PRODUCT_MAP.md`, `CHANGELOG.md`, `STATE.json`, and persist key invariants via `memory_store`. To mirror `agy-apex` globally across all Antigravity workspaces on this PC, run:
   ```powershell
   C:\Python315\python.exe D:\AIProjects\.evolution\arsenal\sync_global_plugin.py --install-global
   ```
