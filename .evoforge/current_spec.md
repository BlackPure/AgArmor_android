# UX-18 — Mobile Frame-Budget, Idle Throttling & Memory Hygiene Audit

## Goal
Pause all background polls, timers, rAF queues, and MutationObservers while `document.visibilityState === 'hidden'`, release detached DOM references, and add passive/rAF guards to resize listeners — with zero new files, zero visual regressions, and every edited patch kept pure ES5 and <=350 lines.

## Exact Files to Edit (do NOT add new bundles; keep `web/src.manifest` & `web/index.html` unchanged)
1. `web/src/patches/aero_ui.js` (320 -> ~335 lines; keep `__AERO_UI_INSTALLED__`)
   - Replace `setInterval(poll, 1100)` with a single one-shot `setTimeout` (`pollTimer`, `inFlight` flag) that pauses cleanly on `visibilitychange` when `hidden` and resumes immediately on `visible`; clear `hideTimer` on `hidden`.
   - Wrap L247 `window.addEventListener('resize', ...)` with `{ passive: true }` and rAF-debounce `clampCard(card)` (`resizeRaf`, cancelled on `hidden`).
   - Cache `r.width`/`r.height` on `pointerdown` in `drag` so `pointermove` stops calling `getBoundingClientRect()` per frame; add `{ once: true, passive: true }` to `DOMContentLoaded` (L316).
2. `web/src/patches/swipe_nav.js` (347 -> <=349 lines; compact whitespace if needed; keep `__AG_SWIPE_NAV__` & `__agSwipeNav`)
   - Replace L93 `setInterval(recordCurrentIfConv, 1500)` with visibility-gated `setTimeout` (`convTimer`): `clearTimeout` when `hidden`, reschedule when `visible`.
3. `web/src/patches/code_ux.js` (344 -> <=350 lines; keep `__AG_CODE_UX__` & `__agCodeUx`)
   - Store body `observer` ref and `rafId` (replace `rafScheduled` boolean). On `visibilitychange`: when `hidden`, `cancelAnimationFrame(rafId)`, empty `pending`, and `disconnect()` both `observer` and `preObserver`; when `visible`, reconnect observers and enqueue `document.body`.
4. `web/src/patches/visual_polish.js` (223 -> ~240 lines; keep `__AG_VISUAL_POLISH__` & `__agVisualPolish`)
   - Store `observer` and `rafId`. On `hidden`: cancel `rafId`, drop `pendingNodes`, and `observer.disconnect()`. On `visible`: reconnect `observer` and call `tagNode(document.body)`.
5. `web/src/patches/density_a11y.js` (273 -> ~290 lines; keep `__AG_DENSITY_A11Y__` & `__agDensityA11y`)
   - Gate `scheduleA11y()` on `document.visibilityState !== 'hidden'`. On `hidden`: cancel `rafId` and disconnect `bodyObserver` + `stepsObserver`. On `visible`: reconnect and call `scheduleA11y()`. In `flushA11y()`, disconnect `stepsObserver` if its target card is no longer `isConnected`.
6. `web/src/patches/quick_chips.js` (316 -> ~335 lines; keep `__AG_QUICK_CHIPS__` & `__agQuickChips`)
   - Gate `scheduleRefresh()` on `visibilityState !== 'hidden'`. On `hidden`: cancel `rafId` and disconnect `bodyObserver` + `htmlObserver`. On `visible`: restart observers and `scheduleRefresh()`.
7. `web/src/patches/composer_polish.js` (265 -> ~282 lines; keep `__AG_COMPOSER_POLISH__` & `__agComposerPolish`)
   - Gate `scheduleRefresh()` on `visibilityState !== 'hidden'`. On `hidden`: cancel `rafId`, clear `liveTimer`/`copyTimer`, and null out `activeEditor`/`activeComposer` if `!el.isConnected`. On `visible`: `scheduleRefresh()`.
8. `web/src/patches/scroll_fab.js` (285 -> ~300 lines; keep `__AG_SCROLL_FAB__` & `__agScrollFab`)
   - Gate `scheduleEval()` on `visibilityState !== 'hidden'`. On `hidden`: cancel `rafId` and null out `activeEl`/`candidateEl` if `!el.isConnected`. On `visible`: `scheduleEval(true)`.
9. `web/src/patches/layout_harmony.js` (207 -> ~228 lines; keep `__AG_LAYOUT_HARMONY__` & `__agLayoutHarmony`)
   - Gate `scheduleSync()` on `visibilityState !== 'hidden'`. On `hidden`: cancel `rafId` and `observer.disconnect()`. On `visible`: prune detached entries from `observedEls`, reconnect `observer`, and `scheduleSync(true)`.

## Out of Scope / Already Clean (Do NOT Edit)
- Leave `control_sheet.js` (349L, no timers/observers), `reading_bar.js`, `msg_actions.js`, `accent_themes.js`, `conn_hud.js`, `media_lightbox.js`, `chat_search.js`, `haptics.js` untouched.
- Never touch `do_not_touch` files (`tools/agarmor_harness.py`, `tools/*.jar`, `debug.keystore`, `app/src/main/java/com/agy/oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`). Never run `pm install`.

## Guards, ES5 & Theme Parity
- Pure ES5 only (`var`, `function () {}`, no `const`/`let`/arrows/classes/template literals/`async`/`for-of`/`?.`/`??`).
- Preserve every existing `window.__AG_*__` / `window.__AERO_UI_INSTALLED__` idempotency guard and public API handle (`__agSwipeNav`, `__agCodeUx`, `__agVisualPolish`, `__agDensityA11y`, `__agQuickChips`, `__agComposerPolish`, `__agScrollFab`, `__agLayoutHarmony`).
- Zero CSS/palette/DOM changes: existing dark (`html:not(.light)`, `html.dark`), light (`html.light`), `prefers-reduced-motion`, `env(safe-area-inset-*)`, and z-index layers remain byte-identical.
- All `visibilitychange` listeners MUST use `{ passive: true }`; guard DOM removal checks with `el && !el.isConnected` (or `!document.documentElement.contains(el)`).

## Acceptance Checks
1. Static audit confirms zero unconditional `setInterval(` calls remain anywhere in `web/src/patches/*.js`.
2. Every edited file is <=350 lines, pure ES5 with balanced delimiters, and keeps its trailing LF; `web/generated/patches/*.js` matches rebuilt source bundles (via harness).
3. `git status` shows only the 9 edited `web/src/patches/*.js` files plus their rebuilt `web/generated/patches/*.js` counterparts (and `.evoforge/*`); zero `do_not_touch` edits, zero `pm install` calls.
4. `python3 tools/agarmor_harness.py check` exits 0 with all 24 web bundles verified, v2/v3 APK signature verified, and `METRIC=100.0` (non-decreasing).
