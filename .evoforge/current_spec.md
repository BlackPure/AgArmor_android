# UX-08 — Swipe Gesture Physics, Title Hint & Haptics

## Goal
Upgrade `web/src/patches/swipe_nav.js` with an elastic rubber-band drag curve, an edge-anchored SVG `aero-swipe-trail` visual curve, threshold-cross `aero-swipe-haptic` feedback, and a remembered conversation label hint when swiping right-to-left back into a prior chat.

## Files
- **Edit:** `web/src/patches/swipe_nav.js` (pure ES5 IIFE, keep strictly **<350 lines** by tightening multi-line boilerplate cleanly without minifying).
- **Auto-rebuilt by harness:** `web/generated/patches/swipe_nav.js` (already registered in `web/src.manifest` and `web/index.html` before `bridge.core.js`; do **not** reorder or add new bundles).
- **Do NOT touch:** `web/main.js`, `web/src/patches/aero_ui.js`, `web/src/patches/control_sheet.js`, `web/src/patches/haptics.js`, `app/src/main/java/com/agy/oauth/**`, `app/src/main/java/com/agy/core/**`, `armor/**`, `tools/**`, `.evoforge/prd.json`. Never run `pm install`.

## Guards & Public API
- Preserve idempotent guard `window.__AG_SWIPE_NAV__`, single `<style id="aero-swipe-nav-style">`, and `localStorage` key `aero_swipe_enabled` + `sessionStorage` key `aero_swipe_last_conv`.
- Add `sessionStorage` key `aero_swipe_last_title` for the remembered conversation label.
- Preserve `window.__agSwipeNav` contract used by `control_sheet.js`: `{ installed, getLastConversation, isEnabled, setEnabled }`, and add `getLastTitle`.
- Keep all touch/popstate listeners `{ passive: true, capture: true }` (no `preventDefault()`, no `fetch` overrides, no `innerHTML`, no new `setInterval`).
- Keep `LOCK_DIST = 14`, `TRIGGER_DIST = 68`, `FLICK_DIST = 42`, `FLICK_VEL = 0.55`, `RATIO = 1.55`, `WIDE_BP = 900`, and 18px system back-edge deadzone intact.
- Extend `isBlockedTarget` to also exclude `#aero-quick-chips` alongside `#aero-sheet-overlay`, inputs, editors, sliders, selections, and Aero cards.

## Physics, Trail Curve, Title Hint & Haptics
- **Elastic drag curve:** Replace linear `progress = signed / TRIGGER_DIST` with a damped curve (linear up to `1.0`, gentle hyperbolic/power resistance above `TRIGGER_DIST` capped at `~1.35`) so over-pulling feels springy without clipping off-screen. Track finger `sy` vertically (clamped within `18%..82%` of `window.innerHeight`) inside the `touchmove` handler to anchor the pill/trail cleanly under the thumb.
- **SVG trail (`#aero-swipe-trail`):** Single fixed non-interactive SVG (`pointer-events:none`, `aria-hidden="true"`, `z-index:2147482984`, behind pill `2147482985`) anchored to left edge (`right` swipe) or right edge (`left` swipe). Render a quadratic Bezier edge curve (`<path>`) whose bulge tracks damped pull progress via `setAttribute('d', ...)`; zero `backdrop-filter`, `will-change`, or `translateZ` on the SVG for Mali GPU safety.
- **Threshold haptics (`aero-swipe-haptic`):** Track per-gesture `hapticArmed` with hysteresis (arm at `signed >= TRIGGER_DIST`, disarm at `signed < TRIGGER_DIST - 10`). On arm transition add class `aero-swipe-haptic` (plus `ag-ready`) to `#aero-swipe-pill` and invoke `window.__agHaptics && window.__agHaptics.trigger && window.__agHaptics.trigger('tick')`; on committed swipe invoke `trigger('light')`. Clear classes and reset `hapticArmed` in `hidePill()` / `finishTouch()` / `touchcancel`.
- **Remembered conversation title hint (`#aero-swipe-hint`):** Capture the label inside `recordCurrentIfConv()` (and before leaving `/c/<id>` in `performSwipe`) by reading active link text matching `location.pathname`, falling back to `document.title` with app suffix stripped, then short id slice; strip control chars, cap at 28 chars, store in `aero_swipe_last_title`.
- On **left swipe** from `/` (or non-`/c/` view) when `lastConv` matches `CONV_RE`, show `#aero-swipe-hint` (`aria-hidden="true"`, `z-index:2147482986`, `textContent` only) beside `#aero-swipe-pill` with the remembered label (or `"Return to chat"` fallback). On **right swipe** inside `/c/<id>` show compact `"Chats"` (or `"Sidebar"` on wide screens) hint. Hide hint immediately when `hidePill()` runs or swipe is disabled.
- All DOM mutations use `textContent` and `setAttribute`; reuse existing `#aero-swipe-pill`, `#aero-swipe-trail`, and `#aero-swipe-hint` nodes without recreating them per frame.
- Avoid layout reads (`getBoundingClientRect` / `offsetWidth`) inside `touchmove`; use `window.innerWidth` / `window.innerHeight` cached at `touchstart`.

## Dark & Light Mode Styling + A11y
- **Dark (`html:not(.light)`, `html.dark`):**
  - `#aero-swipe-pill`: `rgba(15,23,44,.86)`, border `rgba(147,183,255,.32)`, text `#cfe0ff`; ready/haptic state `rgba(26,40,76,.94)`, border `rgba(147,183,255,.85)`, glow `0 0 18px rgba(125,166,255,.55)`.
  - `#aero-swipe-trail` path: fill `rgba(125,166,255,.20)`, stroke `rgba(147,183,255,.52)`; ready fill `rgba(174,154,255,.30)`, stroke `#ae9aff`.
  - `#aero-swipe-hint`: `rgba(15,23,44,.90)`, border `rgba(147,183,255,.28)`, text `#dce8ff`, shadow `0 6px 18px rgba(4,8,20,.48)`.
- **Light (`html.light`):**
  - `#aero-swipe-pill`: `rgba(255,255,255,.90)`, border `rgba(15,23,42,.18)`, text `#0f172a`; ready/haptic `rgba(2,132,199,.92)`, text `#ffffff`, border `#0284c7`.
  - `#aero-swipe-trail` path: fill `rgba(2,132,199,.14)`, stroke `rgba(2,132,199,.45)`; ready fill `rgba(2,132,199,.24)`, stroke `rgba(2,132,199,.85)`.
  - `#aero-swipe-hint`: `rgba(255,255,255,.94)`, border `rgba(15,23,42,.14)`, text `#0f172a`, shadow `0 6px 16px rgba(15,23,42,.14)`.
- **Font & motion:** Keep Aero Comfortaa typography on `#aero-swipe-hint` (`font-size:11px;font-weight:600;max-width:168px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis`). Wrap pill/trail/hint transitions with `@media (prefers-reduced-motion: reduce)` setting `transition:none!important`.
- **Z-index hygiene:** Trail `2147482984` < Pill `2147482985` < Hint `2147482986` < `#aero-pill` `2147482990` < `#aero-sheet-overlay` `2147483000`.

## Acceptance Checks
1. `web/src/patches/swipe_nav.js` is pure ES5 (zero `const`/`let`/arrows/classes/template literals/`async`/`for-of`), balanced delimiters, trailing LF, and **<350 lines**.
2. Contains `aero-swipe-trail`, `aero-swipe-haptic`, `#aero-swipe-hint`, `aero_swipe_last_title`, `getLastTitle`, and keeps `window.__AG_SWIPE_NAV__` + `window.__agSwipeNav.{installed,getLastConversation,isEnabled,setEnabled}`.
3. Zero `innerHTML`, zero `preventDefault`, zero `fetch` overrides, zero new `setInterval`, zero `backdrop-filter`/`translateZ`/`will-change` on `#aero-swipe-trail`, zero layout reads inside `touchmove`.
4. Full dark (`html:not(.light)` / `html.dark`), light (`html.light`), and `prefers-reduced-motion: reduce` rules present; all overlays marked `aria-hidden="true"` and `pointer-events:none`.
5. `git status` shows only `web/src/patches/swipe_nav.js`, rebuilt `web/generated/patches/swipe_nav.js`, and `.evoforge/current_spec.md` — zero `do_not_touch` or `prd.json` edits, zero `pm install`.
6. `python3 tools/agarmor_harness.py check` exits `0`, verifies all web bundles and APK v2/v3 signature, and reports strictly increased `METRIC` (`92.0` -> `96.0`).
