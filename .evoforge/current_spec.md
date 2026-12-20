# UX-03 — Floating Scroll-to-Bottom FAB (`scroll_fab.js`)

## Objective
Add a thumb-reachable, frosted floating scroll-to-bottom button (`#aero-scroll-fab`) that tracks the active chat scroll container, smoothly reveals when scrolled up more than `280px`, and smoothly scrolls back to the bottom on tap without interfering with the composer, keyboard, or existing Aero overlays.

## Exact Files to Create / Edit
1. **Create** `web/src/patches/scroll_fab.js` (pure ES5 IIFE, target 180–250 lines, strictly `<350` lines, trailing newline).
2. **Edit** `web/src.manifest`: append `bundle iife patches/scroll_fab.js` and `src/patches/scroll_fab.js` immediately after `code_ux.js`.
3. **Edit** `web/index.html`: add `<script src="./generated/patches/scroll_fab.js"></script>` immediately after `./generated/patches/code_ux.js` and strictly before `./generated/bridge.core.js`.
4. **Generated output** (produced by `python3 tools/agarmor_harness.py check`): `web/generated/patches/scroll_fab.js`.
5. **Do NOT touch**: `tools/agarmor_harness.py`, `tools/debug.keystore`, `tools/android.jar`, `tools/r8.jar`, `app/src/main/java/com/agy/oauth/**`, `app/src/main/java/com/agy/core/CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`, `web/src/patches/aero_ui.js`, `.evoforge/prd.json`. Never run `pm install`.

## Guards & Runtime Contract
- Idempotency guard at top: `if (window.__AG_SCROLL_FAB__) return; window.__AG_SCROLL_FAB__ = true;`
- Expose metadata handle: `window.__agScrollFab = { installed: true, styleId: 'aero-scroll-fab-style', fabId: 'aero-scroll-fab', showThreshold: 280, hideThreshold: 160 };`
- Single style tag guard: `if (document.getElementById('aero-scroll-fab-style')) return;`
- Single DOM node guard: `if (document.getElementById('aero-scroll-fab')) return;`
- Pure ES5 syntax only (`var`, `function`, no `const`/`let`/`class`/arrows/template literals/`async`/`for-of`).
- Zero `setInterval`, zero `fetch` overrides, zero layout reads outside `requestAnimationFrame`.
- Use `{ passive: true }` on all `scroll`, `resize`, `popstate`, and `DOMContentLoaded` (`{ once: true, passive: true }`) listeners.

## Scroll Container Discovery & Hysteresis
- Because `html, body` use `overflow: hidden`, listen via capture-phase `document.addEventListener('scroll', onScroll, { capture: true, passive: true })` to track the active vertical scroll element dynamically.
- Reject non-chat scrollers matching: `aside, [data-sidebar], pre, code, .monaco-editor, .xterm, .cm-editor, [role="menu"], [role="listbox"], [role="dialog"], #aero-steps-card, #aero-steps-list, #aero-toast`, or elements with `clientHeight < 200`, or `scrollHeight - clientHeight < 160`, or horizontal-only overflow.
- Also ignore detached containers (`!activeEl.isConnected`) and re-evaluate cleanly on `popstate` and `resize` / `visualViewport` resize.
- Compute `dist = el.scrollHeight - el.clientHeight - el.scrollTop` inside a single `requestAnimationFrame` batch.
- Thresholds: show (add `.ag-show`) when `dist > 280`; hide (remove `.ag-show`) when `dist <= 160` (prevents flicker around the `280px` boundary).
- Sync accessibility state with visibility: `aria-hidden="false"` + `tabindex="0"` when shown; `aria-hidden="true"` + `tabindex="-1"` when hidden.

## Positioning, Interaction & A11y
- Render `<button id="aero-scroll-fab" type="button" aria-label="Scroll to bottom" title="Scroll to bottom">` containing a crisp 18x18 inline SVG downward chevron (`stroke="currentColor"`, `stroke-width="2.2"`, `stroke-linecap="round"`, `stroke-linejoin="round"`).
- Size: `42px x 42px` circular touch target (`border-radius: 999px`, `touch-action: manipulation`, `-webkit-tap-highlight-color: transparent`).
- Layering: `z-index: 2147482980` (above chat/composer, strictly below `#aero-swipe-pill` `2147482985`, `#aero-pill` `2147482990`, `#aero-toast` `2147482995`, `#aero-steps-card` `2147482998`).
- Safe-area + composer-aware placement: `position: fixed; right: max(14px, env(safe-area-inset-right)); bottom: var(--aero-fab-bottom, calc(max(16px, env(safe-area-inset-bottom)) + 84px));`. Update `--aero-fab-bottom` (via rAF when composer exists) to `Math.max(16, Math.round(innerHeight - composerRect.top + 12)) + 'px'` so it never covers the send button or soft keyboard.
- Hidden state keeps `pointer-events: none; opacity: 0; transform: translate3d(0, 10px, 0) scale(0.9);`. Visible `.ag-show` uses `pointer-events: auto; opacity: 1; transform: translate3d(0, 0, 0) scale(1);` (compositor-only, Mali GPU safe).
- On click: call optional `if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger('light');`, scroll active container via `scrollTo({ top: el.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' })` with fallback `el.scrollTop = el.scrollHeight` if `scrollTo` options throw, and let the scroll event hide the FAB.

## Dark & Light Mode Styling
- **Dark** (`html:not(.light) #aero-scroll-fab, html.dark #aero-scroll-fab`): `background: rgba(15,23,44,0.86)`, `color: #edf3ff`, `border: 1px solid rgba(147,183,255,0.32)`, `box-shadow: 0 8px 24px rgba(4,8,20,0.48), inset 0 1px 0 rgba(255,255,255,0.14)`, `backdrop-filter: blur(14px) saturate(142%)`, `-webkit-backdrop-filter: blur(14px) saturate(142%)`; `:active` subtly deepens tint and scales `0.94`; `:focus-visible` ring `0 0 0 2px rgba(125,166,255,0.62)`.
- **Light** (`html.light #aero-scroll-fab`): `background: rgba(255,255,255,0.90)`, `color: #0f172a`, `border: 1px solid rgba(15,23,42,0.14)`, `box-shadow: 0 6px 20px rgba(15,23,42,0.14), inset 0 1px 0 rgba(255,255,255,0.94)`; `:focus-visible` ring `0 0 0 2px rgba(2,132,199,0.52)`.
- Motion safety: wrap `transition: opacity 160ms cubic-bezier(.22,1,.36,1), transform 180ms cubic-bezier(.22,1,.36,1)` in `@media (prefers-reduced-motion: no-preference)`; under `prefers-reduced-motion: reduce`, set `transition: none !important;` and instant scroll.
- Keep `Aero Comfortaa` typography unaffected; apply `backdrop-filter` only to the single small `#aero-scroll-fab` circle (never to scroll containers).

## Acceptance Checks
1. `web/src/patches/scroll_fab.js` exists, is pure ES5 IIFE, `<350` lines, has `window.__AG_SCROLL_FAB__`, `#aero-scroll-fab-style`, and `#aero-scroll-fab`.
2. `web/src.manifest` registers `patches/scroll_fab.js` after `code_ux.js`, and `web/index.html` loads `./generated/patches/scroll_fab.js` before `./generated/bridge.core.js`.
3. Capture-phase passive scroll listener ignores sidebar/code/menu/dialog scrollers, reveals FAB when scrolled up `>280px`, hides cleanly on return near bottom (`<=160px`), and scrolls smoothly (or instant under reduced-motion) on tap.
4. Both dark (`html:not(.light)` / `html.dark`) and light (`html.light`) glass palettes, `focus-visible` rings, `aria-label`, `aria-hidden`, and `prefers-reduced-motion` rules are present.
5. `git status` confirms zero edits to `do_not_touch` files or `.evoforge/prd.json`, and zero `pm install` calls.
6. `python3 tools/agarmor_harness.py check` exits `0` with all web bundles valid, `apksigner verify` passing, and `METRIC` strictly non-decreasing (`>=66.0`).
