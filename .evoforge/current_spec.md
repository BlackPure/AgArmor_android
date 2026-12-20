# UX-25 — Unified Aero Feature-Flag Toggles inside Control Sheet

## Architecture & Rationale
`web/src/patches/control_sheet.js` is already at 349/350 lines. Mirror the proven `accent_themes.js` / `export_chat.js` plugin pattern: add a standalone pure-ES5 patch `web/src/patches/feature_flags.js` that applies instant CSS/API gating synchronously at load and mounts a collapsible **Modules** card inside `#aero-sheet .ag-ctrl-list` without modifying `control_sheet.js`.

## Files to Create / Edit
- **Create** `web/src/patches/feature_flags.js` (pure ES5 IIFE, LF + trailing LF, <=290 lines)
- **Edit** `web/src.manifest` (preserve CRLF): add `bundle iife patches/feature_flags.js` + `src/patches/feature_flags.js` immediately after `export_chat.js`
- **Edit** `web/index.html` (preserve CRLF): add `<script src="./generated/patches/feature_flags.js"></script>` immediately after `export_chat.js` and strictly before `bridge.core.js`
- **Generated**: rebuild `web/generated/patches/feature_flags.js` via `python3 tools/agarmor_harness.py check`
- **Do NOT edit**: `control_sheet.js` (at 349L cap), `tools/agarmor_harness.py`, `web/main.js`, `armor/**`, `app/src/main/java/com/agy/oauth/**`, `Core*.java`, `.evoforge/prd.json`; NEVER run `pm install`.

## Guards & Runtime Contract
- Idempotency guard: `if (window.__AG_FEATURE_FLAGS__) return; window.__AG_FEATURE_FLAGS__ = true;`
- Singleton IDs/attrs: `<style id="aero-feature-flags-style">`, card `[data-aero-ff-ui="1"]` (`role="region"`, `aria-label="Aero Modules"`), collapsible panel `#aero-ff-panel` toggled via button with `aria-expanded` / `aria-controls`.
- Public API: `window.__agFeatureFlags = { installed: true, isEnabled, setEnabled, getAll, resetAll, refreshUi }`.
- Feature registry (default `true` for all 6; instant toggle + `localStorage` persistence in `try/catch`):
  1. `quick_chips` (`aero_ff_quick_chips`, root class `aero-off-quick-chips`) -> hides `#aero-quick-chips` (`display:none!important`)
  2. `reading_bar` (`aero_ff_reading_bar`, root class `aero-off-reading-bar`) -> hides `#aero-reading-bar, #aero-reading-bar-depth` (`display:none!important`) and calls `__agReadingBar.hide()` when disabled
  3. `msg_actions` (`aero_ff_msg_actions`, root class `aero-off-msg-actions`) -> hides `[data-aero-msg-actions]` (`display:none!important`)
  4. `code_toolbar` (`aero_ff_code_toolbar`, root class `aero-off-code-toolbar`) -> hides `[data-aero-code-bar], [data-aero-code-expand]` (`display:none!important`), AND restores `.aero-code-pre.aero-code-collapsed{max-height:none!important;overflow:auto!important;}` + `.aero-code-pre.aero-code-collapsed::after{display:none!important;}` + `.aero-code-has-expand{border-radius:12px!important;}` so long code blocks never get stuck clipped
  5. `scroll_fab` (`aero_ff_scroll_fab`, root class `aero-off-scroll-fab`) -> hides `#aero-scroll-fab` (`display:none!important;pointer-events:none!important`)
  6. `haptics` (reuses existing `aero_haptics_enabled` key — NO duplicate key!) -> delegates to `window.__agHaptics.setEnabled/isEnabled` so Control Sheet's existing Haptics row stays synchronized (zero split-brain)
- Collapsible section state persisted in `localStorage` key `aero_ff_section_open` (default `'0'` collapsed for clean sheet height). Header displays live count subtitle (`N/6 active`), chevron indicator, and a guarded `Reset` button (shown/enabled when `< 6/6` active) that restores all 6 toggles to `true` with `light` haptic feedback.
- Cross-tab/self sync: apply `html.aero-off-*` classes synchronously on script boot before paint; listen to `storage` (passive) to re-sync classes + UI; refresh UI whenever `#aero-sheet-overlay` gains `.ag-open` or `document.visibilityState` returns visible.

## Performance & Hygiene
- Pure ES5 (no `const`/`let`/arrows/`class`/template literals/`async`/`for-of`/optional chaining/nullish coalescing).
- Zero `innerHTML`/`outerHTML`, zero `setInterval`, zero `fetch` overrides, zero `backdrop-filter`/`translateZ`/`will-change`, zero `preventDefault` on scroll/touch.
- Mirror `export_chat.js` observer lifecycle: disconnect `bodyObserver`/`overlayObserver` on `visibilityState === 'hidden'`, reconnect when visible.
- Mount `[data-aero-ff-ui="1"]` inside `#aero-sheet .ag-ctrl-list` immediately after `[data-aero-export-ui="1"]` (fallback: after `.ag-accent-ui`, else append).
- Wrap DOM/storage/haptics/API calls in `try/catch (_) {}`.

## Dark, Light & Accent Styling
- Follow `control_sheet.js` / `export_chat.js` classes (`.ag-ctrl-card.ag-ctrl-col`, `.ag-row-lbl`, `.ag-row-sub`) and Aero Comfortaa typography; zero nested backdrop blur.
- Dark (`html:not(.light)`, `html.dark`): row pill off `rgba(147,183,255,.07)` / border `rgba(147,183,255,.18)` / text `#edf3ff`; active `aria-pressed="true"` background `var(--aero-accent-soft, rgba(125,166,255,.26))`, border `var(--aero-accent-border, #cfe0ff)`, text `#fff`.
- Light (`html.light`): row pill off `rgba(15,23,42,.04)` / border `rgba(15,23,42,.12)` / text `#0f172a`; active `aria-pressed="true"` background `var(--aero-accent-soft, rgba(2,132,199,.14))`, border `var(--aero-accent-border, #0284c7)`, text `var(--aero-accent-ink, #0369a1)`.
- Touch targets >=40px height on header toggle, Reset, and every module switch button; `:focus-visible` 2px outline using `var(--aero-accent, #7da6ff)` (light `var(--aero-accent, #0284c7)`); `@media (prefers-reduced-motion:reduce)` disables all transitions.
- 2-column responsive toggle grid on 360px-430px phones (`grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;`) or crisp stacked compact rows with `min-width:0`.

## Acceptance Checks
1. `web/src/patches/feature_flags.js` exists, pure ES5, LF with trailing LF, <=290 lines, balanced delimiters/CSS, zero forbidden APIs.
2. Registered in `web/src.manifest` and `web/index.html` (CRLF preserved) immediately after `export_chat.js` and before `bridge.core.js`; `web/generated/patches/feature_flags.js` matches source.
3. Disabling each of the 6 flags persists across reload, applies immediately via `html.aero-off-*` (or `__agHaptics`), unclips collapsed `<pre>` blocks when `code_toolbar` is off, and keeps Haptics synced with `control_sheet.js`.
4. Dark, light, all 4 accents, and `prefers-reduced-motion` render cleanly with >=40px touch targets and zero overlap at 360px width.
5. Zero edits to `do_not_touch` files or `control_sheet.js`; zero `pm install` calls.
6. `python3 tools/agarmor_harness.py check` exits 0 with all web bundles valid, signed APK verified on disk, and `METRIC=100.0`.
