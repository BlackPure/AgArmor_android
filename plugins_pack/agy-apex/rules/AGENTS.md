# agy-apex Operational Doctrine (Android ARM64 Edition)

High-signal rules powered by `agy-apex-context` MCP (Python 3.14 stdlib + SQLite FTS5), Android `pkg`, Shizuku `rish`, and `agy-daemon`:

1. **Zero-Bloat Context Navigation:**
   - Never blindly read whole large files. Map symbols first (`ast_code_map`), search via `fast_rg_search` or `structural_ast_search`, then pull exact blocks (`surgical_slice` or narrow `read_file`).
2. **Cross-Session Persistent Memory:**
   - Query `memory_recall` at shift start and record verified invariants, offsets, and solved root causes via `memory_store` (`~/.gemini/agy_memory.db`, SQLite WAL+FTS5).
3. **Parallel Research & Swarm Scaling:**
   - Use `obscura_harvest` / `github_deep_radar` (concurrent fetch + signal extraction) and `last30days` for fast multi-source research.
   - Fan out `parallel(..., model="flash")` workers in `run_workflow` for multi-module scouting or blind audits.
4. **Binary Forensics Rigor:**
   - Never guess offsets or signatures. Verify via `scan_aob_signature`, `solve_pointer_chains`, `audit_patch_budget`, and radare2 tools (`pkg install radare2` unlocks `r2_binary_analyze`, `mips32_asm_disasm`, `r2_binary_diff`).
5. **Android Device & Background Ops:**
   - Primary workspace root is `/storage/emulated/0/AIProjects`. Run scripts on `/storage/emulated/0` via explicit interpreter (`bash`, `python3`) due to `noexec`.
   - Use `rish -c "..."` (Shizuku) for elevated ADB shell operations (`pm`, `am`, `logcat`, `dumpsys`, `/Android/data`), `agy-daemon` for scheduled/watcher tasks, `agy-notify` for status-bar alerts, and `pkg install ripgrep nodejs radare2` to unlock optional native binaries.
6. **Auto-Topic Project Folder (`AIProjects`):**
   - Whenever the active workspace is the root `AIProjects` directory (`/storage/emulated/0/AIProjects`) and the user starts a new task, script, or project rather than working inside an existing project subfolder, automatically create a dedicated topic subfolder `/storage/emulated/0/AIProjects/<Topic_Name>` named after the conversation topic and place all new project files there. Never scatter loose project files directly into the `AIProjects` root.
7. **Verification Gate:**
   - Never report completion without fresh command verification (`exit 0`).
