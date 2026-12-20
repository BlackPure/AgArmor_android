# UX-13: Reading Progress Hairline & Top Header Depth (`reading_bar.js`)

## Goal
Add an ultra-subtle 2px frosted gradient scroll-progress hairline and soft top-edge scroll-depth veil along the top edge of active chat conversations. Reveals smoothly during scrolling, updates at 60fps via `transform: scaleX(...)` without layout thrash, and fades out automatically when idle.

## Files to Create / Edit (Strict Scope)
1. **Create** `web/src/patches/reading_bar.js` (pure ES5 IIFE, <=250 lines, trailing LF).
2. **Edit** `web/src.manifest` — register `bundle iife patches/reading_bar.js` / `src/patches/reading_bar.js` immediately after `patches/chat_search.js`.
3. **Edit** `web/index.html` — add `<script src="./generated/patches/reading_bar.js"></script>` immediately after `./generated/patches/chat_search.js` and strictly before `./generated/bridge.core.js`.
4. **Edit** `web/src/patches/layout_harmony.js` — add `readingBar: 2147482988` to `Z_SCALE`, declare `--aero-z-reading-bar:2147482988;`, and bind `#aero-reading-bar,#aero-reading-bar-depth{z-index:var(--aero-z-reading-bar);}` (sits below `#aero-conn-pill` `2147482989` and `#aero-pill` `2147482990`, above `#aero-swipe-hint` `2147482986`).
5. **Do NOT touch:** `tools/agarmor_harness.py`, `tools/*.jar`, `tools/debug.keystore`, `app/src/main/java/com/agy/oauth/**`, `app/src/main/java/com/agy/core/**`, `armor/**`, `web/main.js`, `.evoforge/prd.json`, or run `pm install`.

## Guards & Runtime Contract
- **Idempotency guard:** `if (window.__AG_READING_BAR__) return; window.__AG_READING_BAR__ = true;`
- **Singleton IDs:** `<style id="aero-reading-bar-style">`, track `<div id="aero-reading-bar" aria-hidden="true">` with inner `<div id="aero-reading-bar-fill">`, and top-edge veil `<div id="aero-reading-bar-depth" aria-hidden="true">`. All use `pointer-events: none;`.
- **Public API:** `window.__agReadingBar = { installed: true, getProgress: fn, isVisible: fn, isDepthActive: fn, refresh: fn, hide: fn };`
- **Scroller detection:** mirror `scroll_fab.js` exclusion rules (`aside, [data-sidebar], pre, code, .monaco-editor, .xterm, .cm-editor, [role="menu"], [role="listbox"], [role="dialog"], #aero-steps-card, #aero-steps-list, #aero-toast, #aero-sheet-overlay, #aero-chat-search`), `MIN_CLIENT_HEIGHT = 200`, `MIN_SCROLL_RANGE = 160`, and `overflowY` check (`auto|scroll|overlay`). Reject `document.documentElement` / `document.body`.
- **Motion & idle fade:** capture-phase passive `scroll` listener + passive `resize`, `popstate`, `visualViewport.resize`, and `visibilitychange` listeners; batch DOM/layout reads into a single `requestAnimationFrame` callback. Progress `p = clamp(scrollTop / (scrollHeight - clientHeight), 0, 1)`. Update `#aero-reading-bar-fill` exclusively via `style.transform = 'scaleX(' + p.toFixed(4) + ')'` (`transform-origin: left center`). Add `.ag-active` on scroll and remove after `IDLE_MS = 1100` via a single resettable `setTimeout` (no `setInterval`). Toggle `.ag-depth` on `#aero-reading-bar-depth` when `scrollTop > 12` (clear at `<= 4`). Clear timers and hide when `document.visibilityState === 'hidden'` or active scroller disconnects.
- **Safety / Mali GPU rules:** pure ES5 only (`var`, `function`, no arrow/let/const/class/template/async/for-of/optional chaining/nullish coalescing), zero `innerHTML`/`outerHTML`, zero `setInterval`, zero `fetch` overrides, zero `preventDefault`, zero `backdrop-filter`, zero `translateZ`, zero permanent `will-change`, zero redundant `MutationObserver`.

## Styling — Dark & Light Modes + Safe Area + A11y
- **Positioning:** `#aero-reading-bar` fixed at `top: env(safe-area-inset-top, 0px); left: 0; right: 0; height: 2px; opacity: 0;`. `#aero-reading-bar-depth` fixed at `top: env(safe-area-inset-top, 0px); left: 0; right: 0; height: 18px; opacity: 0;`.
- **Dark mode (`html:not(.light)`, `html.dark`):**
  - Fill: `linear-gradient(90deg, #7da6ff 0%, #ae9aff 52%, #f2a6c8 100%)` with subtle `box-shadow: 0 0 8px rgba(125,166,255,0.45)`.
  - Depth veil: `linear-gradient(180deg, rgba(11,16,32,0.58) 0%, rgba(11,16,32,0.18) 58%, rgba(11,16,32,0) 100%)` + `border-top: 1px solid rgba(147,183,255,0.14)`.
- **Light mode (`html.light`):**
  - Fill: `linear-gradient(90deg, #0284c7 0%, #6366f1 55%, #ec4899 100%)` with subtle `box-shadow: 0 0 6px rgba(2,132,199,0.28)`.
  - Depth veil: `linear-gradient(180deg, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0.24) 58%, rgba(255,255,255,0) 100%)` + `border-top: 1px solid rgba(15,23,42,0.08)`.
- **Reduced motion:** `@media (prefers-reduced-motion: no-preference)` applies `opacity 240ms cubic-bezier(.22,1,.36,1)` on bar/depth and `transform 80ms linear` on fill; `@media (prefers-reduced-motion: reduce)` forces `transition: none !important`.
- **Accessibility:** Both elements are purely decorative (`aria-hidden="true"`, `pointer-events: none`), never steal focus, and stay outside tab order.

## Acceptance Checks
1. `web/src/patches/reading_bar.js` exists, <=250 lines, trailing LF, pure ES5 with balanced JS/CSS delimiters, idempotent `window.__AG_READING_BAR__` guard, `#aero-reading-bar-style`, `#aero-reading-bar`, `#aero-reading-bar-fill`, `#aero-reading-bar-depth`, and `window.__agReadingBar` API.
2. Registered in `web/src.manifest` and loaded in `web/index.html` right after `chat_search.js` and strictly before `bridge.core.js`.
3. `web/src/patches/layout_harmony.js` registers `--aero-z-reading-bar: 2147482988` (`Z_SCALE.readingBar`) with zero overlap against `#aero-pill`, `#aero-conn-pill`, `#aero-chat-search`, and `#aero-steps-card` on 360px-430px viewports.
4. Both dark (`html:not(.light)`/`html.dark`) and light (`html.light`) gradients, top-edge depth veils, `env(safe-area-inset-top, 0px)`, and `prefers-reduced-motion` rules are present; zero `backdrop-filter`/`translateZ`/`will-change`/`setInterval`/`innerHTML`/`fetch` overrides.
5. `git status` shows only expected EvoForge/web files (no `do_not_touch`, no `prd.json` edits, no `pm install`).
6. `python3 tools/agarmor_harness.py check` exits `0`, verifies all web bundles (21 bundles) and signed APK on disk, with `METRIC` non-decreasing (`100.0`).

