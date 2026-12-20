# UX-10 — Density Presets, Font Scale & Full A11y Polish (`density_a11y.js`)

## Goal
Complete the consumer side of `UX-05`'s persisted `aero_density` (`cozy` / `compact`) and `aero_font_scale` (`0.9`–`1.2`) controls using semantic CSS custom properties across chat, code, composer, and sidebar, while hydrating missing ARIA roles/labels on Aero chrome (`#aero-pill`, `#aero-toast`, `#aero-steps-card`) and unlabeled icon buttons with a `title` attribute.

## Files to Create / Edit
1. **Create** `web/src/patches/density_a11y.js` (<=280 lines, pure ES5 IIFE, trailing LF).
2. **Edit** `web/src.manifest` — append immediately after `src/patches/conn_hud.js`:
   ```
   bundle iife patches/density_a11y.js
   src/patches/density_a11y.js
   ```
3. **Edit** `web/index.html` — add `<script src="./generated/patches/density_a11y.js"></script>` immediately after `./generated/patches/conn_hud.js` and strictly before `./generated/bridge.core.js`.
4. **Do NOT edit** `web/src/patches/aero_ui.js`, `web/src/patches/control_sheet.js`, `web/main.js`, `tools/agarmor_harness.py`, `tools/*.jar`, `tools/debug.keystore`, `app/src/main/java/com/agy/oauth/**`, `app/src/main/java/com/agy/core/**`, or `armor/**`. Never run `pm install`.

## Guards & Runtime Contract
- Idempotency guard: `if (window.__AG_DENSITY_A11Y__) return; window.__AG_DENSITY_A11Y__ = true;`
- Single `<style id="aero-density-a11y-style">` guard.
- Expose `window.__agDensityA11y = { installed: true, getDensity, setDensity, getFontScale, setFontScale, refreshA11y }`.
- On boot, ensure `document.documentElement` has `--aero-font-scale` (clamped `0.85..1.25`, default `1`) and exactly one of `aero-density-compact` / `aero-density-cozy` (reading `localStorage` keys `aero_density` and `aero_font_scale` inside `try/catch` only if absent on `<html>`).
- Zero `setInterval`, zero `fetch` overrides, zero `innerHTML`, zero `preventDefault`, zero `backdrop-filter` / `translateZ` / `will-change`, zero layout reads (`getBoundingClientRect`/`offsetHeight`). All listeners passive (`{ once: true, passive: true }` on `DOMContentLoaded`).
- Listen passively to `storage` events (for `aero_density` / `aero_font_scale` cross-tab sync) and observe `document.body` via rAF-batched `MutationObserver` (ignoring attribute mutations outside `#aero-steps-card`) to keep ARIA attributes hydrated without loops.

## CSS Custom Properties & Scoping
Define on `html` (do NOT scale `html` root `font-size`, so fixed pills/FAB/sheet chrome stay crisp):
- `--aero-font-scale: 1` (fallback when unset)
- `html.aero-density-cozy` (default): `--aero-msg-py: 10px; --aero-msg-px: 14px; --aero-msg-gap: 10px; --aero-msg-lh: 1.56; --aero-para-my: 0.48em; --aero-fs-body: calc(14.5px * var(--aero-font-scale, 1)); --aero-fs-code: calc(12.5px * var(--aero-font-scale, 1)); --aero-code-py: 10px; --aero-bq-py: 7px; --aero-sidebar-py: 8px; --aero-sidebar-gap: 6px; --aero-sidebar-fs: calc(13.5px * var(--aero-font-scale, 1)); --aero-composer-fs: calc(14.5px * var(--aero-font-scale, 1));`
- `html.aero-density-compact`: `--aero-msg-py: 5px; --aero-msg-px: 10px; --aero-msg-gap: 6px; --aero-msg-lh: 1.42; --aero-para-my: 0.28em; --aero-fs-body: calc(13.5px * var(--aero-font-scale, 1)); --aero-fs-code: calc(12px * var(--aero-font-scale, 1)); --aero-code-py: 6px; --aero-bq-py: 4px; --aero-sidebar-py: 4px; --aero-sidebar-gap: 3px; --aero-sidebar-fs: calc(12.5px * var(--aero-font-scale, 1)); --aero-composer-fs: calc(13.5px * var(--aero-font-scale, 1));`
- Apply tokens cleanly to:
  - Chat rows (`.aero-msg-elevated, .message-row, [data-role="user"], [data-role="assistant"], [role="article"]`) using `padding-block: var(--aero-msg-py)`, `gap: var(--aero-msg-gap)`, `font-size: var(--aero-fs-body)`, `line-height: var(--aero-msg-lh)`.
  - Paragraphs & lists inside messages (`margin-block: var(--aero-para-my)`, `line-height: var(--aero-msg-lh)`). Avoid overriding `.text-muted` / `small` color specificity.
  - Code blocks (`pre, pre > code`) using `font-size: var(--aero-fs-code)` and `padding-block: var(--aero-code-py)` while preserving `var(--font-mono)`.
  - Blockquotes (`blockquote`) using `padding-block: var(--aero-bq-py)`.
  - Sidebar items (`aside a, aside button, [data-sidebar] a, [data-sidebar] button`) using `padding-block: var(--aero-sidebar-py)`, `font-size: var(--aero-sidebar-fs)`, and list container gap `--aero-sidebar-gap` (keeping `min-height: 36px` in compact mode for thumb reachability).
  - Composer input (`[data-lexical-editor], .surface-composer textarea`) using `font-size: var(--aero-composer-fs)`.
  - Include `html.aero-density-compact #aero-quick-chips` subtle tighter vertical padding (`padding-block: 4px`) if present.

## Dark & Light Mode Styling + Reduced Motion
- Dark (`html:not(.light)`, `html.dark`): define `--aero-a11y-focus: #7da6ff`, `--aero-a11y-ring: rgba(125,166,255,.55)`, `--aero-density-sep: rgba(147,183,255,.12)`. Keep crisp `#edf3ff` foreground / `#9ab0d9` muted contrast on Aero chrome.
- Light (`html.light`): define `--aero-a11y-focus: #0284c7`, `--aero-a11y-ring: rgba(2,132,199,.45)`, `--aero-density-sep: rgba(15,23,42,.10)`. Keep `#0f172a` foreground / `#475569` muted contrast (>=4.5:1).
- Apply `:focus-visible` outline (`2px solid var(--aero-a11y-focus); outline-offset: 2px;`) on `#aero-pill`, `#aero-steps-head .ag-sbtn`, and sidebar interactive items.
- `@media (prefers-reduced-motion: reduce)` suppresses any transition/animation added by this patch (`transition: none!important;`).
- Add subtle `transition: padding-block 140ms ease` only under `@media (prefers-reduced-motion: no-preference)`.

## ARIA Hydration (`refreshA11y()`)
- `#aero-pill`: set `aria-label="Open Aero Control Sheet"`, `aria-haspopup="dialog"`, `aria-controls="aero-sheet-overlay"`, and default `aria-expanded="false"` if missing.
- `#aero-toast`: set `role="status"`, `aria-live="polite"`, `aria-atomic="true"`.
- `#aero-steps-card`: set `role="region"`, `aria-labelledby="aero-steps-title"`.
- `#aero-steps-dot`: set `aria-hidden="true"`.
- `#aero-steps-list`: set `aria-live="polite"`, `aria-relevant="additions text"`.
- `#aero-steps-head .ag-sbtn`: first button gets `aria-label` (`Expand steps` if `.ag-collapsed`, else `Collapse steps`) and `aria-expanded` (`false`/`true`); second button gets `aria-label="Clear steps"`. Sync toggle button via a scoped `MutationObserver` on `#aero-steps-card` (`attributeFilter: ['class']`).
- `aside, [data-sidebar]`: if missing `aria-label` and `aria-labelledby`, set `aria-label="Workspace sidebar"`.
- Unlabeled `button[title], a[title]`: only when lacking `aria-label`, `aria-labelledby`, and trimmed `textContent`, copy non-empty `title` to `aria-label`.

## Acceptance Checks
1. `web/src/patches/density_a11y.js` is <=280 lines, pure ES5 (zero `const`/`let`/arrows/`class`/template literals/`async`/`for-of`/optional chaining/nullish coalescing), balanced delimiters, trailing LF.
2. Registered in `web/src.manifest` and `web/index.html` right after `conn_hud.js` and strictly before `bridge.core.js`; generated bundle `web/generated/patches/density_a11y.js` matches source.
3. Toggling Cozy/Compact or Font Scale in Aero Control Sheet updates `--aero-font-scale`, `.aero-density-cozy`/`.aero-density-compact`, and visibly adjusts chat/sidebar/composer spacing and text scale without shifting fixed pills/FAB/sheet chrome.
4. Both dark (`html:not(.light)` / `html.dark`) and light (`html.light`) tokens, `:focus-visible` rings, and `prefers-reduced-motion` rules are present; zero GPU-heavy properties (`backdrop-filter`, `translateZ`, `will-change`).
5. `git status` shows only `.evoforge/current_spec.md`, `web/src.manifest`, `web/index.html`, `web/src/patches/density_a11y.js`, and `web/generated/patches/density_a11y.js` — zero `do_not_touch` edits, zero `prd.json` edits, zero `pm install`.
6. `python3 tools/agarmor_harness.py check` exits 0 with 18 web bundles verified, signed APK verified, and `METRIC` strictly > 100.0.
