# UX-17: Aero Control Sheet Live Diagnostics & Custom Accent Presets

## Context & Modularity Decision
`web/src/patches/control_sheet.js` is already **349 lines** (at the `<350`-line cap in `.evoforge/program.md`) and already ships the `Find in Chat` action button from UX-12. Do **not** bloat `control_sheet.js` past 350 lines. Implement UX-17 as a self-contained companion patch `web/src/patches/accent_themes.js` (target 250-320 lines, strict `<350`, pure ES5 IIFE, trailing LF) that applies CSS custom-property accent themes globally and injects the Accent, Quick Search toggle, and Copy Diagnostics rows into `#aero-sheet` whenever opened.

## Files to Create / Edit
- **Create** `web/src/patches/accent_themes.js` (guard `window.__AG_ACCENT_THEMES__`, style `#aero-accent-themes-style`, public API `window.__agAccentThemes`).
- **Edit** `web/src.manifest`: register `bundle iife patches/accent_themes.js` + `src/patches/accent_themes.js` immediately after `patches/media_lightbox.js`.
- **Edit** `web/index.html`: add `<script src="./generated/patches/accent_themes.js"></script>` immediately after `media_lightbox.js` and strictly before `./generated/bridge.core.js`.
- **Rebuild via harness**: let `python3 tools/agarmor_harness.py check` regenerate `web/generated/patches/accent_themes.js`.
- **Do NOT edit** `web/src/patches/control_sheet.js`, `tools/agarmor_harness.py`, `tools/debug.keystore`, `tools/android.jar`, `tools/r8.jar`, `app/src/main/java/com/agy/oauth/**`, `app/src/main/java/com/agy/core/*`, `armor/**`, `web/main.js`, or `.evoforge/prd.json`. Never run `pm install`.

## Guards, Lifecycle & Control Sheet Mounting
- Idempotent guard `if (window.__AG_ACCENT_THEMES__) return; window.__AG_ACCENT_THEMES__ = true;`.
- Pure ES5 only (`var`, `function`, zero `const`/`let`/arrows/classes/template literals/`async`/`for-of`/`?.`/`??`); zero `innerHTML`, zero `setInterval`, zero `fetch` overrides, zero `backdrop-filter`/`translateZ`/`will-change`, zero layout-thrash reads.
- Because `control_sheet.js` handles `#aero-pill` clicks in capture phase with `stopImmediatePropagation()`, detect sheet creation with one non-subtree `MutationObserver(document.body, { childList: true })` watching strictly for `#aero-sheet-overlay`, then attach a single `attributeFilter: ['class']` observer on `#aero-sheet-overlay` to refresh swatch pressed state, search toggle state, and diagnostics text on `.ag-open`. Disconnect/skip cleanly when already mounted (`[data-aero-accent-ui="1"]`). Listen to `storage` (cross-tab `aero_accent_preset`) and `visibilitychange` (passive) with no polling.
- Expose `window.__agAccentThemes = { installed: true, getPreset, setPreset, listPresets, getDiagnostics, copyDiagnostics, refreshUi }`.

## Accent Preset Palettes (Persisted in `localStorage['aero_accent_preset']`)
Apply `data-aero-accent="<id>"` on `document.documentElement` (default `midnight` if unset/invalid) and set CSS custom properties `--aero-accent`, `--aero-accent-2`, `--aero-accent-3`, `--aero-accent-soft`, `--aero-accent-border`, `--aero-accent-glow` for both dark (`html:not(.light), html.dark`) and light (`html.light`) modes:
1. **`midnight`** (Aero Midnight): dark `#7da6ff` / `#ae9aff` / `#f2a6c8`; light `#0284c7` / `#6366f1` / `#ec4899`.
2. **`emerald`** (Emerald Terminal): dark `#34d399` / `#2dd4bf` / `#a7f3d0`; light `#059669` / `#0d9488` / `#10b981`.
3. **`amber`** (Amber Dusk): dark `#fbbf24` / `#fb923c` / `#f472b6`; light `#d97706` / `#ea580c` / `#db2777`.
4. **`rose`** (Rose Quartz): dark `#f472b6` / `#c084fc` / `#7da6ff`; light `#db2777` / `#9333ea` / `#2563eb`.

## Dark + Light Styling & Targeted Overrides
- Override accent gradients/borders/focus indicators cleanly using the custom properties (keep default `midnight` visually identical to existing Aero glass):
  - `#aero-pill .aero-dot`, `#aero-steps-dot` (when not `.ag-all-done`), `.ag-sh-dot`, `#aero-reading-bar-fill`, `html:not(.light) blockquote` / `html.light blockquote` left border, `.ag-seg-btn[aria-pressed="true"]` & `.ag-tog-btn[aria-pressed="true"]`, active `#aero-chat-search` mark outline, and `.aero-haptic-ack` glow on `#aero-pill` / `#aero-scroll-fab`.
  - Keep `#aero-steps-card.ag-all-done #aero-steps-dot` green and `#aero-conn-pill.ag-degraded/.ag-offline` error semantics intact.
- Swatch grid inside `#aero-sheet .ag-ctrl-list` (`role="group"`, `aria-label="Accent preset"`): 4 buttons in a 2x2 grid (`min-height: 40px`, `border-radius: 12px`, `touch-action: manipulation`, 10px gradient dot + short label `Midnight`/`Emerald`/`Amber`/`Rose`, `aria-pressed`, `:focus-visible` 2px outline using `var(--aero-accent)`).
- Dark surface tokens: `rgba(147,183,255,0.07)` bg, `rgba(147,183,255,0.18)` border, `#edf3ff` fg, `#8fa6cf` muted. Light surface tokens: `rgba(15,23,42,0.04)` bg, `rgba(15,23,42,0.12)` border, `#0f172a` fg, `#475569` muted. Respect `@media (prefers-reduced-motion: reduce)` with `transition: none !important`.

## Quick Search Toggle & Live Diagnostics Copy
- Inside the injected `Workspace Controls` / `Diagnostics` cards in `#aero-sheet .ag-ctrl-list`:
  - **Accent Palette** card (`ag-ctrl-card ag-ctrl-col`): 4 swatch buttons persisted via `setPreset(id, true)`, triggering `haptic('tick')` and updating live UI immediately.
  - **Quick Search** status toggle (`aria-pressed` synced to `window.__agChatSearch.isOpen()`): label `Open` / `Close`; when opening, closes Control Sheet first and calls `window.__agChatSearch.open()`; when closing, calls `window.__agChatSearch.close()`. Disable gracefully (`aria-disabled="true"`) if `__agChatSearch` is absent.
  - **Live Diagnostics** card: compact `textContent`-only mono summary (`<W>x<H>@<DPR> · <theme> · <accent> · conn:<state> · msgs:<count>`) plus `Copy Diagnostics` button (`min-height: 40px`, `aria-label="Copy diagnostics"`).
- `getDiagnostics()` returns a sanitized plain-text report (redacting/omitting cookies, auth tokens, CSRF, full URLs, query strings, and raw `upstreamIp`) covering: app label/UA summary, viewport/DPR, theme/accent/density/fontScale/swipe/haptics prefs, `connHud.getState()`, `readingBar.getProgress()`, `msgActions.getCount()`, `layoutHarmony.getActiveOverlays()`, and cached `/__agarmor_status` counts (`coreVersion`, `port`, `plugins`, `shaped`, `reframed`, `stepsStripped`, `hooksHandled`) fetched strictly on demand (no background polling) with control chars stripped.
- `copyDiagnostics()` uses `navigator.clipboard.writeText` with offscreen `<textarea>` `execCommand('copy')` fallback, swaps button label to `Copied` / `Failed` for 1500ms, calls `window.__agHaptics.trigger('light'|'error')`, and shows `#aero-toast` via `textContent`.

## Acceptance Checks
1. `web/src/patches/accent_themes.js` exists, is pure ES5, `<350` lines, has trailing LF, balanced JS/CSS delimiters, and guards `window.__AG_ACCENT_THEMES__` + `#aero-accent-themes-style` + `[data-aero-accent-ui="1"]`.
2. Registered in `web/src.manifest` and `web/index.html` immediately after `media_lightbox.js` and strictly before `bridge.core.js`; `web/src/patches/control_sheet.js` remains untouched (`349` lines).
3. All 4 presets (`midnight`, `emerald`, `amber`, `rose`) persist in `localStorage['aero_accent_preset']`, apply in both dark and light modes, and pass invalid-key fallback to `midnight`.
4. Diagnostics snapshot contains zero tokens, cookies, CSRF values, raw URLs, or `upstreamIp`; copy path handles both Clipboard API and fallback cleanly with haptic + toast feedback.
5. `git status` shows only `web/src/patches/accent_themes.js`, `web/generated/patches/accent_themes.js`, `web/src.manifest`, `web/index.html`, and `.evoforge/current_spec.md` (zero `do_not_touch` edits, zero `pm install`).
6. `python3 tools/agarmor_harness.py check` exits `0` with valid signed APK (`dist/evolution/`), all 24 web bundles verified, and `METRIC=100.0`.
