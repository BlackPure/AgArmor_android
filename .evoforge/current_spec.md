# UX-23: Cross-Patch Deduplication, Error Boundary & Startup Order Audit

## Goal
Tighten existing patches under `web/src/patches/` with zero new patch files, eliminating duplicated CSS rules, dead custom properties, cross-patch selector leaks, subtle visibility/state bugs, and unguarded boot calls while preserving the locked startup order before `bridge.core.js`.

## Exact Files to Edit
1. `web/src/patches/layout_harmony.js` (242L)
   - Remove unused `--aero-harmony-*` declarations (lines 31-32).
   - Remove duplicated `#aero-pill.aero-haptic-ack` / `#aero-scroll-fab.aero-haptic-ack` rules (lines 43-44); `haptics.js` owns `.aero-haptic-ack`.
2. `web/src/patches/haptics.js` (166L)
   - Keep `.aero-haptic-ack` specificity at `(1,2,1)` so `#aero-pill` and `#aero-scroll-fab` always show the pulse, and bind colors to `var(--aero-accent-border, ...)` / `var(--aero-accent-soft, ...)` so dark+light accent presets harmonize automatically.
   - Wrap `init()` body and `window.__agHaptics` bootstrap in `try { ... } catch (_) {}`; keep `lastTriggerMs`/`lastStyle` updated only after a backend succeeds (or stays accurate via explicit boolean).
3. `web/src/patches/chat_search.js` (311L)
   - Append `,[data-aero-msg-actions]` to `EXCLUDE_SEL` (line 17) so `Copy`/`Quote` button labels are never matched or highlighted.
   - Guard top-level `boot()`/DOM wiring in `try { ... } catch (_) {}`.
4. `web/src/patches/reading_bar.js` (222L)
   - In `onScroll(ev)` (lines 158-162), only call `scheduleEval(true)` when `target === activeEl` or `isValidChatScroller(target)`; ignore scrolls from excluded elements (`aside`, `pre`, modals) so they never falsely reveal the bar or reset the idle timer.
   - Guard `init()` listener registration in `try { ... } catch (_) {}`.
5. `web/src/patches/conn_hud.js` (230L)
   - Store active `AbortController` (`activeCtrl`) in `fetchWithTimeout` and abort it cleanly when `checkNow()` or `offline` increments `probeSeq`.
   - In `dismiss()` (line 208), if `state === 'recovering'`, reset `state = 'healthy'` after clearing `recoverTimer` so `getState()` never sticks on `'recovering'`.
   - Guard `boot()` in `try { ... } catch (_) {}`.
6. `web/src/patches/density_a11y.js` (298L)
   - In `refreshA11y()` (line 191), only call `ensureStepsObserver(card)` when `document.visibilityState !== 'hidden'`.
   - Scope line 129 `transition` rule away from `sidebar_polish.js` rows (or use `transition-property: padding-block` without clobbering `background-color`/`border-color`/`transform`/`opacity` transitions on `.aero-sb-item`).
7. `web/src/patches/media_lightbox.js` (331L)
   - Move `backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);` from closed base rule (line 23) onto `#aero-media-lightbox.ag-open` (line 24) to eliminate an idle Mali GPU blur layer.
   - Change `el.parentElement` to `el.parentNode` (line 205) for safe nested `<svg>` traversal.
8. `web/src/patches/aero_ui.js` (347L -> <=347L)
   - On `visibilitychange === 'hidden'` (line 331), when clearing `hideTimer`, also remove toast visible class (`ag-show`) so an open `#aero-toast` never remains stuck after resuming.
9. `web/src/patches/markdown_polish.js` (265L)
   - Keep `tabindex="0"` on `.aero-md-table-wrap` only when `el.scrollWidth > el.clientWidth + 2` (checked only during rAF-batched `syncTables` when visible) to avoid redundant keyboard tab stops on narrow tables.
10. Rebuild corresponding `web/generated/patches/*.js` via `python3 tools/agarmor_harness.py check` (do NOT hand-edit `web/main.js`, `web/index.html`, `web/src.manifest`, or any `do_not_touch` file).

## Guards, Error Boundaries & Startup Order
- Preserve every existing `window.__AG_*__` / `window.__AERO_UI_INSTALLED__` idempotency guard and public API handle (`__agHaptics`, `__agChatSearch`, `__agReadingBar`, `__agConnHud`, `__agDensityA11y`, `__agMediaLightbox`, `__agLayoutHarmony`, `__agMarkdownPolish`).
- Confirm load order in `web/index.html` and `web/src.manifest`: `web_optimizations.js` -> `touch_model_menu.js` -> `theme_sync.js` -> all 20 Aero patches -> `bridge.core.js` -> `prism_bundle.js (defer)` -> `main.js (defer)`.
- Wrap any unguarded top-level init/observer setup inside `try { ... } catch (_) {}`; keep all event listeners `{ passive: true }` where no `preventDefault()` is required.
- Pure ES5 only (no `const`/`let`, arrow functions, classes, template literals, `for..of`, `?.`, `??`), LF endings with trailing newline, every edited file <= 350 lines.

## Dark + Light & Accent Styling
- Dark (`html:not(.light)`, `html.dark`): preserve frosted midnight palette (`#0b1020`, `rgba(147,183,255,0.22)`), bind `.aero-haptic-ack` pulse to `var(--aero-accent, #7da6ff)` / `var(--aero-accent-soft, rgba(125,166,255,0.24))`.
- Light (`html.light`): preserve daylight glass contrast with `var(--aero-accent, #0284c7)` / `var(--aero-accent-soft, rgba(2,132,199,0.18))`.
- Transitions remain gated by `@media (prefers-reduced-motion: no-preference)` and disabled under `reduce`.

## Acceptance Checks
1. Zero edits to `do_not_touch` files (`tools/agarmor_harness.py`, `oauth/**`, `CoreLauncher/Supervisor/ServerService`, `armor/**`, `web/main.js`, `prd.json`) and zero `pm install` calls.
2. Duplicate check confirms `--aero-harmony-` count == 0 in `layout_harmony.js`, `.aero-haptic-ack` CSS defined only in `haptics.js`, and `[data-aero-msg-actions]` present in `chat_search.js` `EXCLUDE_SEL`.
3. Startup/ES5 check confirms all 20 flat patch files load strictly before `bridge.core.js`, remain pure ES5, balanced delimiters, LF endings, <= 350 lines each, and zero `setInterval(` calls.
4. `python3 tools/agarmor_harness.py check` exits `0` with all 27 web bundles valid, signed APK verified on disk, and `METRIC=100.0`.
