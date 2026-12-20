---
name: superpowers-verification
description: >-
  Use on complex engineering tasks, refactors, or multi-module features to enforce
  Spec-First design, Red-Green-Refactor TDD, parallel Gemini Flash scouting via
  run_workflow, and independent blind Reviewer verification adapted from obra/superpowers.
---

# Superpowers Verification & Gemini Fan-Out Protocol

Adapted from `obra/superpowers` for Antigravity's native `run_workflow` and Gemini model tiers (`model="flash"` scouts + `model="inherit"` implementation/review).

## Four Mandatory Gates

1. **Gate 1 — Spec Before Code:**
   Write a concise contract (inputs, outputs, invariants, files to touch, exact verification commands) before editing production files. Do not expand scope mid-edit.

2. **Gate 2 — Parallel Read-Only Scouting (`run_workflow`):**
   When investigating >3 modules, bugs, or external libraries, fan out read-only `agent(..., model="flash", schema=...)` workers in `parallel(...)` and aggregate structured JSON results instead of polluting the main context window.

3. **Gate 3 — Red-Green-Refactor / Deterministic Harness:**
   - Add or run the smallest failing/targeted verification test before or immediately with the implementation.
   - Verify syntax (`py_compile` / `node --check`), unit/protocol smoke tests, and edge cases.

4. **Gate 4 — Independent Blind Verification:**
   - Never report a fix or feature as complete based on memory or partial runs.
   - Run the full verification command after the final edit and confirm `exit code 0` plus zero unexpected errors.
   - For high-risk changes, spawn an independent Reviewer subagent that inspects only the diff and test output against the original spec.
