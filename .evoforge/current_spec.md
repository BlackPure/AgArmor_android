# UX-06 — Mobile Composer Ergonomics (composer_polish.js)

## Goal
Deliver a pure ES5, non-invasive mobile composer polish layer that adds safe-area-aware elevation, a crisp focus aura, keyboard-open breathing room, and a smart non-destructive long-prompt helper without blocking or mutating Lexical or `<textarea>` input.

## Files to Create / Edit
1. **Create** `web/src/patches/composer_polish.js` (pure ES5 IIFE, target 200-270 lines, hard cap <350 lines, trailing LF).
2. **Edit** `web/src.manifest` — add bundle immediately after `patches/control_sheet.js`:
   ```
   bundle iife patches/composer_polish.js
   src/patches/composer_polish.js
   ```
3. **Edit** `web/index.html` — add `<script src="./generated/patches/composer_polish.js"></script>` immediately after `./generated/patches/control_sheet.js` and strictly before `./generated/bridge.core.js`.
4. **Do NOT touch**: `tools/agarmor_harness.py`, `tools/*.jar`, `tools/debug.keystore`, `app/src/main/java/com/agy/oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`, `web/src/patches/aero_ui.js`, `.evoforge/prd.json`. Never run `pm install`.

## Guards & Runtime Contract
- Idempotency guard: `if (window.__AG_COMPOSER_POLISH__) return; window.__AG_COMPOSER_POLISH__ = true;`
- Single style guard: `#aero-composer-polish-style`; single helper bar id: `#aero-composer-meta` (inserted only when missing, never reparenting editor or composer nodes).
- Public handle: `window.__agComposerPolish = { installed: true, isFocused: fn, isExpanded: fn, setExpanded: fn, refresh: fn }`.
- Zero input interference: NEVER call `preventDefault`/`stopPropagation` on `keydown`, `beforeinput`, `input`, `composition*`, `paste`, or `focus` inside `[data-lexical-editor]`, `textarea`, or `contenteditable`; NEVER mutate editor `textContent`/`value`/`innerHTML`.
- Composer discovery (fallback chain): `.surface-composer-card`, `.surface-composer`, ancestor of `[data-lexical-editor]` / `footer textarea` / `form textarea`. Exclude `#aero-sheet-overlay`, `#aero-steps-card`, `[role="dialog"]`, `aside`, `[data-sidebar]`.
- Performance & listeners: all `focusin`/`focusout`/`input`/`resize`/`visualViewport` listeners use `{ passive: true }`; rAF-batch DOM state reads (zero `setInterval`, zero polling, zero `fetch` overrides). Toggle `.aero-composer-kb` when `visualViewport.height` shrinks >140px relative to `window.innerHeight` (reusing `--agy-vvh` from `viewport.js` when set).
- No `backdrop-filter`, `translateZ`, or `will-change` on inputs, textareas, `[data-lexical-editor]`, or scrolling children.

## Features & Visual Design (Dark + Light)
- **Safe-area & elevation**: refine `.surface-composer` outer bottom clearance using `max(8px, env(safe-area-inset-bottom))`, relaxing extra bottom padding while `.aero-composer-kb` is active so the soft keyboard doesn't waste vertical space. Set `touch-action: manipulation` on composer action buttons (min 36px hit feel via padding only where safe, no forced clipping).
- **Focus aura (`.aero-composer-focused` via `focusin`/`focusout` + `:focus-within`)**:
  - Dark (`html:not(.light)` / `html.dark`): subtle multi-tone hairline border `rgba(125,166,255,0.52)` with soft outer halo `0 0 0 2px rgba(125,166,255,0.18), 0 10px 28px rgba(4,8,20,0.48)` and inner top gleam `inset 0 1px 0 rgba(255,255,255,0.16)` (keep `#0b1020`/`rgba(15,23,44,0.84)` frosted midnight parity).
  - Light (`html.light`): crisp daylight border `rgba(2,132,199,0.48)` with `0 0 0 2px rgba(2,132,199,0.15), 0 6px 20px rgba(15,23,42,0.10)` and white-glass surface `rgba(255,255,255,0.92)`.
- **Smart long-prompt helper (`#aero-composer-meta`)**:
  - Hidden (`display:none` / `aria-hidden="true"`) until draft text length >= 280 chars or >= 6 lines.
  - Displays `textContent`-only compact counter (e.g. `412 chars · 9 lines`) in `var(--font-mono)` alongside a thumb-friendly `Expand` / `Compact` button (`aria-pressed`, `min-height: 28px`, `touch-action: manipulation`) toggling `.aero-composer-expanded` on the composer wrapper to lift max-height to `min(48vh, 48dvh)` for comfortable editing of long prompts.
  - Optional `Copy` mini-button (Clipboard API + offscreen textarea fallback, `Copied` 1400ms reset, optional `window.__agHaptics.trigger('light')`) — strictly read-only against the draft text.
  - Dark pill: `rgba(15,23,44,0.90)` bg, `rgba(147,183,255,0.24)` border, `#dce8ff` text, `#7da6ff` active accent.
  - Light pill: `rgba(255,255,255,0.94)` bg, `rgba(15,23,42,0.12)` border, `#0f172a` text, `#0284c7` active accent.
  - Z-index stays below `scroll_fab` (`2147482980`) and well below Aero chrome (`2147482990+`); place inside or just above the composer flow so it never covers messages or the send button.
- **Accessibility & Motion**: `aria-live="polite"` on counter changes only (debounced 250ms), `aria-label` on buttons, `:focus-visible` ring matching dark `#7da6ff` / light `#0284c7`, smooth `160ms cubic-bezier(.22,1,.36,1)` transitions gated behind `@media (prefers-reduced-motion: no-preference)` with `transition: none!important` under `reduce`.

## Acceptance Checks
1. `web/src/patches/composer_polish.js` is pure ES5 (no `let`/`const`/arrows/template-literals/`async`/`class`/`for-of`), <350 lines, trailing LF, guarded by `window.__AG_COMPOSER_POLISH__` and single `#aero-composer-polish-style`.
2. Registered in `web/src.manifest` and `web/index.html` after `control_sheet.js` and strictly before `bridge.core.js`; generated bundle matches source.
3. Zero `preventDefault`/value-mutation on Lexical or `<textarea>` input; zero `setInterval`/`fetch` overrides; zero `backdrop-filter`/`translateZ`/`will-change` on inputs.
4. Full dark (`html:not(.light)` / `html.dark`), light (`html.light`), `:focus-visible`, and `prefers-reduced-motion` rules present; helper bar hidden below threshold and renders text strictly via `textContent`.
5. `git status` shows only expected files (no `do_not_touch` edits, no `prd.json` edits, no `pm install`).
6. `python3 tools/agarmor_harness.py check` exits 0 with all web bundles valid, APK v2/v3 verified, and `METRIC` >= previous round (`84.0`).
