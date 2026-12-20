# UX-11 — Cross-Patch Mobile Layout Harmony & Z-Index Audit (`layout_harmony.js`)

## Goal
Unify the z-index scale, safe-area inset tokens, and 360px–430px vertical stacking across all existing `web/src/patches/` overlays while eliminating the redundant `#aero-swipe-pill` MutationObserver and documented CSS specificity / Mali GPU layer follow-ups.

## Files to Create / Edit
1. **Create** `web/src/patches/layout_harmony.js` (<=220 lines, pure ES5 IIFE, trailing LF).
2. **Edit** `web/src.manifest` — append immediately after `src/patches/density_a11y.js`:
   ```
   bundle iife patches/layout_harmony.js
   src/patches/layout_harmony.js
   ```
3. **Edit** `web/index.html` — add `<script src="./generated/patches/layout_harmony.js"></script>` immediately after `./generated/patches/density_a11y.js` and strictly before `./generated/bridge.core.js`.
4. **Edit** `web/src/patches/haptics.js` — remove redundant `swipeObserver` + `bodyObserver` (lines ~154–190; `swipe_nav.js:312` already triggers `window.__agHaptics.trigger('tick')` directly with hysteresis), and boost `.aero-haptic-ack` specificity for `#aero-pill` and `#aero-scroll-fab`.
5. **Edit** `web/src/patches/visual_polish.js` — minimal 3-line polish: (a) change `.aero-msg-elevated` animation fill-mode from `both` to `backwards` (L142) to drop persistent Mali GPU stacking contexts; (b) scope `html.light .aero-msg-elevated p` (L117) with `:not(.text-muted)` so muted captions retain contrast; (c) remove `!important` from `:focus-visible` `box-shadow` (L133, L135) so `density_a11y.js` rings and `.aero-haptic-ack` pulses render cleanly.
6. **Edit** `web/src/patches/swipe_nav.js` — extend `BLOCKED_SEL` (L20) with `#aero-scroll-fab, #aero-toast, #aero-composer-meta`.
7. **Do NOT edit** `web/src/patches/aero_ui.js`, `web/main.js`, `tools/agarmor_harness.py`, `tools/*.jar`, `tools/debug.keystore`, `app/src/main/java/com/agy/oauth/**`, `app/src/main/java/com/agy/core/**`, or `armor/**`. Never run `pm install`.

## Guards & Runtime Contract (`layout_harmony.js`)
- Idempotency guard: `if (window.__AG_LAYOUT_HARMONY__) return; window.__AG_LAYOUT_HARMONY__ = true;`
- Single `<style id="aero-layout-harmony-style">` guard.
- Expose `window.__agLayoutHarmony = { installed: true, getZScale, syncOffsets, getActiveOverlays }`.
- Zero `setInterval`, zero `fetch` overrides, zero `innerHTML`, zero `preventDefault`, zero `backdrop-filter` / `translateZ` / `will-change`.
- **Single observer rule:** observe only `document.body` direct attributes/child mutations affecting `#aero-steps-card`, `#aero-conn-pill`, `#aero-toast`, or `#aero-sheet-overlay` via one rAF-batched `MutationObserver` (ignore all other mutations) plus passive `resize` / `visualViewport` listeners (`{ once: true, passive: true }` on `DOMContentLoaded`).
- When `#aero-steps-card.ag-show` is visible, set `--aero-toast-top` / `--aero-conn-top` cleanly below the card (`top + measured height + 8px`, read inside rAF only when visibility changes) so no top overlay overlaps on 360px–430px viewports. When `#aero-conn-pill` is visible without steps card, push `#aero-toast` down cleanly via `--aero-toast-top`. Clear variables when hidden so steady-state reads are zero.

## Unified Z-Index & Safe-Area Tokens (CSS custom properties on `:root`)
- `--aero-safe-top: max(10px, env(safe-area-inset-top));`
- `--aero-safe-right: max(12px, env(safe-area-inset-right));`
- `--aero-safe-bottom: max(12px, env(safe-area-inset-bottom));`
- `--aero-safe-left: max(12px, env(safe-area-inset-left));`
- `--aero-z-chips: 19; --aero-z-composer-meta: 20; --aero-z-fab: 2147482980; --aero-z-swipe-trail: 2147482984; --aero-z-swipe-pill: 2147482985; --aero-z-swipe-hint: 2147482986; --aero-z-conn: 2147482989; --aero-z-pill: 2147482990; --aero-z-toast: 2147482995; --aero-z-steps: 2147482998; --aero-z-sheet: 2147483000;`
- Apply `@media (max-width: 430px)` rules:
  - `#aero-pill`: `max-width: calc(100vw - 104px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; right: max(74px, calc(var(--aero-safe-right) + 62px)); top: var(--aero-safe-top); z-index: var(--aero-z-pill);`
  - `#aero-conn-pill`: `top: var(--aero-conn-top, calc(var(--aero-safe-top) + 38px)); max-width: calc(100vw - 24px); z-index: var(--aero-z-conn);`
  - `#aero-toast`: `top: var(--aero-toast-top, calc(var(--aero-safe-top) + 38px)); right: var(--aero-safe-right); max-width: calc(100vw - 24px); z-index: var(--aero-z-toast);`
  - `#aero-steps-card`: `top: calc(var(--aero-safe-top) + 38px); right: var(--aero-safe-right); width: min(260px, calc(100vw - 24px)); z-index: var(--aero-z-steps);`
  - `#aero-scroll-fab`: `right: max(14px, var(--aero-safe-right)); z-index: var(--aero-z-fab);`
  - `#aero-sheet-overlay`: `z-index: var(--aero-z-sheet);`
  - Ensure `#aero-quick-chips` and `#aero-composer-meta` keep `z-index` tokens (`19` / `20`) and never clip horizontally (`max-width: 100%; box-sizing: border-box;`).

## Dark & Light Mode Styling + Reduced Motion
- Dark (`html:not(.light)`, `html.dark`): keep frosted midnight palette (`#0b1020`, `rgba(147,183,255,0.22)` hairlines, `#7da6ff` / `#ae9aff` / `#f2a6c8` accents); ensure `#aero-pill.aero-haptic-ack` and `#aero-scroll-fab.aero-haptic-ack` pulse clearly with `0 0 0 2px rgba(125,166,255,0.48), 0 0 12px rgba(174,154,255,0.24)`.
- Light (`html.light`): crisp daylight contrast (`#0f172a` text, `#475569` muted, `rgba(15,23,42,0.12)` hairlines, `#0284c7` accent); `#aero-pill.aero-haptic-ack` and `#aero-scroll-fab.aero-haptic-ack` pulse with `0 0 0 2px rgba(2,132,199,0.40), 0 0 10px rgba(2,132,199,0.18)`.
- Under `@media (prefers-reduced-motion: no-preference)`: smooth `top 160ms cubic-bezier(.22,1,.36,1)` on `#aero-toast` and `#aero-conn-pill` when re-stacked.
- Under `@media (prefers-reduced-motion: reduce)`: disable `top` transitions (`transition: none!important`).

## Acceptance Checks
1. `web/src/patches/layout_harmony.js` is <=220 lines, pure ES5 (zero `const`/`let`/arrows/`class`/template literals/`async`/`for-of`/optional chaining/nullish coalescing), balanced delimiters, trailing LF; generated bundle matches source.
2. Registered in `web/src.manifest` and `web/index.html` after `density_a11y.js` and strictly before `bridge.core.js`.
3. `haptics.js` no longer creates a `MutationObserver` on `#aero-swipe-pill` or `document.body`; `.aero-haptic-ack` visibly outranks `#aero-pill` and `#aero-scroll-fab` defaults in both dark and light modes.
4. `visual_polish.js` uses `backwards` fill-mode on `.aero-msg-elevated`, `:not(.text-muted)` on light message `<p>`, and no `!important` on `:focus-visible` `box-shadow`; `swipe_nav.js` `BLOCKED_SEL` excludes `#aero-scroll-fab`, `#aero-toast`, and `#aero-composer-meta`.
5. No overlay overlaps at 360px–430px width when `#aero-steps-card`, `#aero-conn-pill`, and `#aero-toast` toggle simultaneously; all z-index values map cleanly to the unified `--aero-z-*` ladder with `#aero-sheet-overlay` strictly highest.
6. Zero edits to `do_not_touch` files or `prd.json`; zero `pm install`; `python3 tools/agarmor_harness.py check` exits 0 with 19 web bundles verified, APK v2/v3 verified, and `METRIC >= 100.0` (non-decreasing).
