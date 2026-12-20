---
name: binary-forensics-r2
description: >-
  Use for headless MIPS32/Allegrex assembly/disassembly, radare2 function/CFG/xref
  analysis, binary diffing, wildcard AOB byte-signature scanning, multi-dump static
  pointer-chain solving, and RAM patch bank budget auditing.
---

# Binary Forensics & Headless `radare2` MIPS32 Engine

Native tools on Windows User `PATH` (`D:\AIProjects\.evolution\bin\radare2\radare2-6.2.6-w64\bin`):
`radare2.exe`, `rasm2.exe`, `rabin2.exe`, `rafind2.exe`, `radiff2.exe`.
MCP/CLI wrappers in `agy-apex-context` (`D:\AIProjects\.evolution\arsenal\r2_mips_engine.py` & `bin_forensics.py`).

## Standard Workflow

1. **Exact MIPS32r2 Assemble / Disassemble (`mips32_asm_disasm`):**
   - Always defaults to **little-endian** (`big_endian=False`) for PSP Allegrex.
   - Uses `rasm2 -a mips -b 32 -s <base_addr>` (never `-o`, which is output file in rasm2!).
   - Accepts both `0x08800000` and unprefixed `08800000` hex strings.

2. **Headless CFG, Functions & Xrefs (`r2_binary_analyze`):**
   - Runs `radare2 -q -N -a mips -b 32 -m <base_addr> -i <temp_script.r2>` (avoids PowerShell inline quoting bugs and unbounded `aaa` hangs by targeting `aa` + `af @ <target_addr>`).
   - Returns structured JSON: `functions`, `strings_count`, `target_ops`, and `xrefs_to_target`.
   - Use `r2_binary_diff(file_a, file_b)` (`radiff2 -x`) to inspect exact byte deltas between original and patched overlays/binaries.

3. **Wildcard AOB Signature Scanning (`scan_aob_signature`):**
   - Scan `EBOOT.BIN`, decrypted overlays, or RAM dumps with IDA/CE-style wildcard patterns like `"3C 04 08 80 ?? ?? 84 24"` over `mmap` to recover shifted function VAs across game versions.

4. **Heap-Relocation-Invariant Pointer-Chain Solving (`solve_pointer_chains`):**
   - Pass 2–3 RAM dumps `[{"path": "...", "target_va": "0x..."}]` captured across scene reloads.
   - Builds 4-byte-aligned reverse pointer indexes concurrently and **intersects** candidate `(static_va, [offsets...])` chains across all dumps to eliminate false positives.

5. **Byte-Exact Patch Bank Guard (`audit_patch_budget`):**
   - Verify compiled payload sizes against fixed memory ceilings before ISO assembly to prevent silent buffer overflows.
