# UX-15 — Image & Diagram Lightbox Pinch-Zoom Viewer (`media_lightbox.js`)

## Objective
Add a lightweight, pure-ES5 fullscreen lightbox for chat images (`<img>`) and rendered diagrams (`<svg>`, e.g. Mermaid/charts) with pinch-to-zoom, double-tap zoom, pan, and swipe-down dismissal — tuned for 360–430px Android WebViews and Mali GPUs.

## Exact Files to Create / Edit
1. **Create** `web/src/patches/media_lightbox.js` (pure ES5 IIFE, <=340 lines, trailing LF).
2. **Edit** `web/src.manifest` — append `bundle iife patches/media_lightbox.js` / `src/patches/media_lightbox.js` immediately after `patches/msg_actions.js`.
3. **Edit** `web/index.html` — insert `<script src="./generated/patches/media_lightbox.js"></script>` immediately after `msg_actions.js` and strictly before `./generated/bridge.core.js`.
4. **Edit** `web/src/patches/layout_harmony.js` — add `lightbox: 2147483005` to `Z_SCALE`, `--aero-z-lightbox:2147483005;` to `:root`, and `#aero-media-lightbox{z-index:var(--aero-z-lightbox);}` (above `#aero-sheet-overlay` at `2147483000`).
5. **Edit** `web/src/patches/swipe_nav.js` — add `#aero-media-lightbox` to `BLOCKED_SEL` so edge back-swipes never trigger while viewing/panning media.

*(Do NOT touch `web/main.js`, `tools/agarmor_harness.py`, `tools/*.jar`, `tools/debug.keystore`, `app/src/main/java/com/agy/oauth/**`, `Core*.java`, `armor/**`, or run `pm install`.)*

## Guards, Selectors & Public API
- Idempotency guard: `window.__AG_MEDIA_LIGHTBOX__ = true` (early return if set).
- Singletons: `<style id="aero-media-lightbox-style">`, `<div id="aero-media-lightbox" role="dialog" aria-modal="true" aria-label="Media preview" aria-hidden="true">`.
- Expose `window.__agMediaLightbox = { installed: true, open: openMedia, close: closeLightbox, isOpen: isOpen, getScale: getScale, resetView: resetView }`.
- **Eligible media filter** (delegated capture-free click/tap on `document`, ignoring synthetic double-clicks inside UI chrome):
  - Ignore inside `aside, [data-sidebar], button, a[href], [role="button"], [id^="aero-"], [data-aero-code-bar], [data-aero-msg-actions], .monaco-editor, .xterm, [data-no-lightbox]`.
  - `<img>`: `complete !== false`, rendered box `>= 72x72` px (excludes avatars, emojis, tiny icons).
  - `<svg>`: rendered box `>= 120x80` px (catches diagrams/Mermaid/charts, skips UI icons).
  - Also ignore elements whose `src`/`alt` indicates avatar/icon (`avatar|emoji|icon` check on class/alt optional, never blocks large diagrams).
- **Trigger ergonomics**: single tap on eligible diagram/image opens lightbox immediately if not inside an interactive link/button; double-tap inside the open viewer toggles `1x` <-> `2.2x` centered on the tap point.
- **Safe rendering**:
  - `<img>`: create fresh `<img>` node setting `src`/`alt` attributes directly (never `innerHTML`).
  - `<svg>`: `svg.cloneNode(true)`, remove any `<script>`, `<foreignObject>`, and `on*` attributes; ensure explicit `viewBox` or fallback `width`/`height` so it scales crisply.
  - Zero `innerHTML`/`outerHTML`, zero `setInterval`, zero `fetch` overrides, zero `MutationObserver`.

## Gesture Physics & Accessibility
- State: `{ scale, tx, ty }` clamped to `scale` in `[1, 4]` and pan bounded to keep content partially inside viewport (`clampPan`).
- Single-finger drag when `scale > 1.05`: pans smoothly via `transform: translate3d(tx, ty, 0) scale(s)` (applied only to the single stage media node during open view — no `will-change` when closed).
- Single-finger vertical swipe down when `scale <= 1.05`: tracks downward delta, fades backdrop opacity proportionally, and dismisses when `dy > 96px` or velocity `> 0.55 px/ms`; otherwise snaps back cleanly.
- Two-finger pinch (`touchstart`/`touchmove` with `touches.length === 2`): updates `scale` around the pinch midpoint.
- Controls: top bar with zoom indicator (`100%` `textContent`, `aria-live="polite"`), `1x` Reset button (shown when zoomed), and `Close` (`×`) button (`>= 40x40px` touch target, `aria-label="Close media preview"`).
- Keyboard & lifecycle: `Escape` closes and restores focus to opener; `+`/`-`/`0` adjust zoom; `visibilitychange` cancels active drag; backdrop tap outside media closes.
- Optional haptics: `window.__agHaptics.trigger('tick' | 'light')` wrapped in `try/catch`.
- Touch listeners use `{ passive: true }` except active in-viewer `touchmove` while panning/pinching/swiping-down (gated strictly to `isOpen === true`).

## Dark & Light Mode Styling
- Closed state: `opacity:0; pointer-events:none; display:flex;` (zero layout/scroll blocking).
- **Dark (`html:not(.light), html.dark`)**: backdrop `rgba(6, 10, 22, 0.90)` with single-layer `backdrop-filter: blur(14px)`; chrome buttons `rgba(15, 23, 44, 0.88)`, border `1px solid rgba(147, 183, 255, 0.24)`, text `#edf3ff`, focus ring `#7da6ff`; subtle hairline around white/transparent SVGs (`background: rgba(255,255,255,0.03)`).
- **Light (`html.light`)**: backdrop `rgba(241, 245, 249, 0.92)` with `backdrop-filter: blur(14px)`; chrome buttons `rgba(255, 255, 255, 0.90)`, border `1px solid rgba(15, 23, 42, 0.14)`, text `#0f172a`, focus ring `#0284c7`; clean paper backing for diagrams (`background: rgba(255,255,255,0.92)`).
- Safe-area top/bottom/side padding using `--aero-safe-*` tokens; Aero Comfortaa font for badge/buttons.
- `@media (prefers-reduced-motion: reduce)`: `transition: none !important;`.

## Acceptance Checks
1. `web/src/patches/media_lightbox.js` exists, pure ES5, `<=340` lines, balanced JS/CSS delimiters, no `innerHTML`/`setInterval`/`fetch`/`will-change`/`translateZ` outside active transform.
2. Registered in `web/src.manifest` and `web/index.html` strictly after `msg_actions.js` and before `bridge.core.js`; generated bundles match src.
3. `layout_harmony.js` defines `--aero-z-lightbox: 2147483005` and binds `#aero-media-lightbox`; `swipe_nav.js` includes `#aero-media-lightbox` in `BLOCKED_SEL`.
4. Full dark (`html:not(.light)`/`html.dark`), light (`html.light`), `:focus-visible`, ARIA dialog semantics, and `prefers-reduced-motion` rules present.
5. Zero `do_not_touch` files modified, no `prd.json` edits, no `pm install` calls.
6. `python3 tools/agarmor_harness.py check` exits `0` (all web bundles valid, v2/v3 APK verified on disk, `METRIC` non-decreasing).
