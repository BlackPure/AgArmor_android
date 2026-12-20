---
name: context-surgeon
description: >-
  Use before exploring large codebases, refactoring, or profiling token spend.
  Provides AST mapping, surgical slicing, Rust ripgrep/ast-grep search, repo
  digests, GitHub radar, transcript token profiling, and SQLite FTS5 memory.
---

# Context Surgeon (`agy-apex-context` — 17-Tool MCP & CLI Suite)

Engine: `D:\AIProjects\.evolution\arsenal\agy_context_mcp.py` (MCP server `agy-apex-context` or `--cli <tool> --json-file -`).

## Core Tool Matrix

1. **Memory & Cross-Session Continuity (`agy_memory.db` SQLite WAL + FTS5):**
   - `memory_recall(query, project="", limit=8)` — call at the start of any shift/session.
   - `memory_store(project, topic, key, summary, tags="")` — record durable invariants before exit.
2. **Zero-Bloat Code Navigation & Search (85–94% Token Savings):**
   - `ast_code_map(root_path, max_files=200)` — exact class/function line spans across Python/JS/TS/Rust/C/Go/PS1.
   - `surgical_slice(file_path, symbol_name)` — extract only the target definition with line numbers.
   - `fast_rg_search(pattern, path, glob="", fixed_strings=False)` — SIMD multi-core search via native Rust `rg.exe`.
   - `structural_ast_search(pattern, path, lang="python")` — syntax-aware metavariable search via native Rust `ast-grep.exe` (`$VAR`, `$$$ARGS`), zero comment/string noise.
   - `repo_digest(root_path, max_chars=60000)` — Repomix-style onboarding snapshot.
3. **Web Intelligence & Token Diet:**
   - `obscura_harvest(urls, dump="markdown", concurrency=6)` & `github_deep_radar(queries_or_urls)` — stealth concurrent GitHub/web harvesting (`Obscura + ripgrep`).
   - `profile_transcript(transcript_path)` — detect duplicate full-file reads and heavy tool outputs in `transcript.jsonl`.
   - `audit_customization_budget(plugin_dir)` — verify cold-start token footprint of rules, skills, and MCP configs.
4. **Binary Forensics & MIPS32 Tools:** See `binary-forensics-r2` and `psp-uces01423-mastery` skills (`mips32_asm_disasm`, `r2_binary_analyze`, `r2_binary_diff`, `scan_aob_signature`, `solve_pointer_chains`, `audit_patch_budget`).
