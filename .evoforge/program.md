# AgArmor-Android Autonomous Evolution Program (EvoForge)

## Mission
Transform **AgArmor-Android** (`com.agy`) from a minimal functional WebView shell into a **flagship, tactile, responsive mobile AI workspace** while keeping 100% reliability, zero crashes, and full parity with the Aero frosted midnight theme (plus clean light-mode support).

## Hard Safety Laws (NON-NEGOTIABLE)
1. **NEVER install APKs on the live phone (`pm install` is strictly forbidden inside evolution rounds).** Installing kills the active `com.agy` conversation. Candidate APKs are built, signed, verified, and archived strictly on disk under `dist/evolution/`.
2. **NEVER modify immutable or critical core files:**
   - `tools/agarmor_harness.py` (immutable verification gate)
   - `tools/debug.keystore`, `tools/android.jar`, `tools/r8.jar`
   - `app/src/main/java/com/agy/oauth/**`
   - `app/src/main/java/com/agy/core/CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`
   - `armor/**`
   - `web/main.js` (never hand-edit the 15MB upstream bundle; add clean modular patches under `web/src/patches/` and register them in `web/src.manifest` + `web/index.html`)
3. **Zero regressions:** Every round MUST pass `python3 tools/agarmor_harness.py check` (exit 0, v2/v3 `apksigner verify`, all JS bundles valid, `METRIC` strictly non-decreasing).
4. **Modularity & Elegance:** Keep every patch small (<350 lines), self-contained with an idempotent `window.__AG_*__` guard, safe in both dark (`html:not(.light)`) and light (`html.light`) modes, and GPU/touch-friendly (`passive: true` listeners, no layout thrashing).

## Design Direction
- **Visual craft**: Frosted midnight glass depth (`#0b1020`, `rgba(15,23,44,0.84)`, hairline `rgba(147,183,255,0.22)` borders, soft indigo/lavender/rose accents `#7da6ff`, `#ae9aff`, `#f2a6c8`), matched with crisp daylight glass in `html.light`.
- **One-handed mobile ergonomics**: Thumb-reachable controls, buttery gesture physics, subtle haptics, clean code blocks with copy/wrap/collapse, floating scroll-to-bottom button, rich Aero Control Sheet, smart connection HUD.
- **Stop control**: The loop checks `.evoforge/STOP` before every round. Creating that file halts the evolution cleanly after the current round finishes.
