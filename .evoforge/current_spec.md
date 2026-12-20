# UX-24: Final Micro-Polish & Consolidated Release Summary

## Objective
Close the 24-round EvoForge arc with a surgical accent-harmony, pointer-capture, and error-boundary micro-polish pass across `visual_polish.js`, `control_sheet.js`, `swipe_nav.js`, and `haptics.js`, rebuild generated bundles via the harness, and generate `.evoforge/RELEASE_SUMMARY.md` summarizing all 24 rounds, features, shortcuts, and storage keys.

## Exact Files to Edit / Create
- Edit `web/src/patches/visual_polish.js` (currently 244L; keep <=260L, LF + trailing LF)
- Edit `web/src/patches/control_sheet.js` (currently 349L; strict cap <=350L, LF + trailing LF)
- Edit `web/src/patches/swipe_nav.js` (currently 346L; strict cap <=350L, LF + trailing LF)
- Edit `web/src/patches/haptics.js` (currently 171L; keep <=180L, LF + trailing LF)
- Rebuild via harness: `web/generated/patches/{visual_polish,control_sheet,swipe_nav,haptics}.js`
- Create `.evoforge/RELEASE_SUMMARY.md` (concise human-readable summary, ~80-120 lines)

## 1. `web/src/patches/visual_polish.js`
- Replace hardcoded `:focus-visible` `box-shadow` colors (lines 133, 135) with `var(--aero-accent-glow,rgba(125,166,255,.55))` (dark) and `var(--aero-accent-glow,rgba(2,132,199,.42))` (light) so focus rings track all 4 Aero presets.
- Replace hardcoded `::selection` backgrounds (lines 100, 125) with `var(--aero-accent-soft,rgba(147,183,255,.32))` (dark) and `var(--aero-accent-soft,rgba(2,132,199,.20))` (light).
- Wrap startup `injectStyles()` and `activateRuntime()` calls (lines 231-236) in a safe `try/catch (_) {}` matching Round 23 error-boundary parity. Keep `window.__AG_VISUAL_POLISH__`, `#aero-visual-polish-style`, `window.__agVisualPolish`, and `prefers-reduced-motion` intact.

## 2. `web/src/patches/control_sheet.js` (STRICT <=350L)
- Fix R16 non-blocking note without adding net lines: inside `bindHandleDrag`, store `el: handle` on `drag` (`drag = { id: e.pointerId, sy: e.clientY, dy: 0, el: handle };`).
- In `closeSheet()`, capture `var d = drag; drag = null;` and call `try { if (d && d.el && d.el.hasPointerCapture && d.el.hasPointerCapture(d.id)) d.el.releasePointerCapture(d.id); } catch (_) {}` inline so mid-drag Escape/backdrop/Back dismissals cleanly release pointer capture.
- Preserve `window.__AG_CONTROL_SHEET__`, `window.__agControlSheet`, `window.__AG_BACK_SYNC__`, `window.__agBackHandler`, all `aria-*` attributes, and `#aero-sheet-overlay` dark/light styles verbatim.

## 3. `web/src/patches/swipe_nav.js` (STRICT <=350L)
- Harmonize active accent states inline (zero extra lines) using existing `accent_themes.js` CSS vars with exact current-value fallbacks:
  - Dark `#aero-swipe-trail.ag-ready path`: `fill:var(--aero-accent-soft,rgba(174,154,255,.30));stroke:var(--aero-accent-2,#ae9aff);`
  - Dark `#aero-swipe-pill.ag-ready` / `.aero-swipe-haptic`: `border-color:var(--aero-accent-border,rgba(147,183,255,.85));box-shadow:0 0 18px var(--aero-accent-glow,rgba(125,166,255,.55));`
  - Light `#aero-swipe-trail.ag-ready path`: `fill:var(--aero-accent-soft,rgba(2,132,199,.24));stroke:var(--aero-accent,#0284c7);`
  - Light `#aero-swipe-pill.ag-ready` / `.aero-swipe-haptic`: `background:var(--aero-accent,#0284c7);border-color:var(--aero-accent,#0284c7);box-shadow:0 0 16px var(--aero-accent-glow,rgba(2,132,199,.38));`
  - `#aero-swipe-hint` border-color uses `var(--aero-accent-soft,...)` on dark/light hover parity if concise; keep `#aero-swipe-pill` text contrast crisp white when armed.
- Preserve `BLOCKED_SEL`, `LOCK_DIST=14`, `TRIGGER_DIST=68`, `HAPTIC_HYST=10`, `window.__AG_SWIPE_NAV__`, and `window.__agSwipeNav` API unchanged.

## 4. `web/src/patches/haptics.js`
- Fix R23 non-blocking note on lines 61-62: replace `--aero-accent-border` (solid hex `#cfe0ff`/`#0284c7` in `accent_themes.js`) with `--aero-accent-glow` in `.aero-haptic-ack` `box-shadow` (dark fallback `rgba(125,166,255,0.52)`, light fallback `rgba(2,132,199,0.38)`) for softer translucent pulse rings on frosted surfaces.

## 5. `.evoforge/RELEASE_SUMMARY.md`
- Compile strictly from `.evoforge/CHANGELOG.md`, `.evoforge/prd.json`, and `web/src/patches/*.js`:
  - Executive header: app (`AgArmor-Android` / `com.agy`), 24 rounds (`UX-01`..`UX-24`), version progression (`2.5.12 code 30` -> latest post-build code), `METRIC` curve (`58.0` -> `100.0` harness cap), safety statement (zero `do_not_touch` edits, zero `pm install`).
  - Compact Markdown table of all 24 rounds: Round, PRD ID, Title, Key Files, Milestone APK (note `UX-24` as current round).
  - Feature index grouped by domain: Visual/Themes, Navigation/Gestures, Reading/Code/Markdown, Control Sheet/Export, Native Bridges/Hygiene.
  - Shortcuts & Gestures table: edge swipe nav, `Ctrl/Cmd+F` search, `Enter`/`Shift+Enter`/`Escape`, lightbox pinch/double-tap/swipe-down/`+`/`-`/`0`, hardware Back priority (`lightbox -> sheet -> search -> gesture -> history`), `Ctrl+B` wide sidebar.
  - Accent presets (Midnight, Emerald, Amber, Rose) + `localStorage`/`sessionStorage` key reference + `window.__ag*` API summary.

## Guards, Styling & Constraints
- Pure ES5 IIFEs only (no `const`/`let`/arrows/`class`/template literals/`async`/`for-of`/`?.`/`??`), zero `setInterval(`, zero `innerHTML`, zero `backdrop-filter` added to rows/code, `prefers-reduced-motion` preserved.
- Both `html:not(.light)`/`html.dark` and `html.light` MUST maintain readable contrast (>=4.5:1 text) and fallbacks if `accent_themes.js` has not painted yet.
- NEVER modify `do_not_touch` files (`tools/agarmor_harness.py`, `tools/debug.keystore`, `tools/android.jar`, `tools/r8.jar`, `app/src/main/java/com/agy/oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`), `web/src.manifest`, `web/index.html`, or `.evoforge/prd.json`. NEVER run `pm install`.

## Acceptance Checks
1. `visual_polish.js`, `control_sheet.js`, `swipe_nav.js`, and `haptics.js` are all pure ES5, LF with trailing LF, delimiter-balanced, and <=350 lines each (`control_sheet.js` <=350, `swipe_nav.js` <=350).
2. `git diff` confirms zero duplicate selectors, all new CSS custom-property references use exact `accent_themes.js` names (`--aero-accent`, `--aero-accent-2`, `--aero-accent-soft`, `--aero-accent-border`, `--aero-accent-glow`) with safe fallbacks, and dark+light contrast holds.
3. `control_sheet.js` releases pointer capture on mid-drag `closeSheet()`; `visual_polish.js` wraps startup in `try/catch`; `haptics.js` uses `--aero-accent-glow`.
4. `.evoforge/RELEASE_SUMMARY.md` exists, accurately lists all 24 rounds (`UX-01`..`UX-24`), features, shortcuts/gestures, presets, and storage keys, with zero fabricated claims.
5. `web/generated/patches/*.js` matches updated sources after harness build.
6. `python3 tools/agarmor_harness.py check` exits 0 (`27` web bundles valid, v2/v3 APK verified on disk under `dist/evolution/`, `METRIC=100.0`).

