# UX-05 Spec — Frosted Aero Control Sheet (`control_sheet.js`)

## Goal
Upgrade the `#aero-pill` tap from a transient `#aero-toast` into a thumb-friendly frosted bottom sheet showing live `/__agarmor_status` telemetry and persisted UX toggles (theme, density, font scale, desktop mode, swipe nav, haptics) in pure ES5 with zero polling overhead.

## Files to Create / Edit
- **Create:** `web/src/patches/control_sheet.js` (pure ES5 IIFE, `<340` lines, trailing LF).
- **Edit:** `web/src/patches/swipe_nav.js` (minimal hook: read/write `localStorage` key `aero_swipe_enabled`, short-circuit `touchstart`/`touchmove` when disabled, add `#aero-sheet-overlay` to `isBlockedTarget`, expose `isEnabled()` / `setEnabled(bool)` on `window.__agSwipeNav`).
- **Edit:** `web/src.manifest` (append `bundle iife patches/control_sheet.js` + `src/patches/control_sheet.js` immediately after `patches/haptics.js`).
- **Edit:** `web/index.html` (add `<script src="./generated/patches/control_sheet.js"></script>` after `./generated/patches/haptics.js` and strictly before `./generated/bridge.core.js`).
- **Do NOT touch:** `aero_ui.js`, `tools/agarmor_harness.py`, `tools/*.jar|*.keystore`, `app/src/main/java/com/agy/oauth/**`, `app/src/main/java/com/agy/core/CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`, `.evoforge/prd.json`. Never run `pm install`.

## Guards & Public API
- Idempotency guard: `if (window.__AG_CONTROL_SHEET__) return; window.__AG_CONTROL_SHEET__ = true;`
- Single DOM/style guards: `<style id="aero-control-sheet-style">` and `<div id="aero-sheet-overlay">`.
- Expose `window.__agControlSheet = { installed, open, close, toggle, isOpen, refreshStatus, getPrefs }`.
- Zero `const`/`let`/`class`/arrows/template literals/`async`/`for-of`/optional chaining (pure ES5).
- Zero `setInterval`, zero fetch overrides; fetch `/__agarmor_status` (`cache: 'no-store'`) only on sheet open or Refresh tap.

## Pill Intercept & Dismissal UX
- Register a capture-phase `click` listener on `document` matching `#aero-pill` (`closest('#aero-pill')`): call `preventDefault()` + `stopImmediatePropagation()` before `aero_ui.js`'s bubble listener, remove `.show` from `#aero-toast`, trigger `window.__agHaptics.trigger('tick')` if present, and toggle the sheet.
- Dismiss via backdrop tap, Close button, `Escape` key, or downward pointer drag on sheet handle (`dy > 72px`, passive where possible). Set `aria-expanded` on `#aero-pill` in sync with open state.
- Apply persisted `aero_density` and `aero_font_scale` immediately on load so preferences survive reloads without opening the sheet.

## Live Status Section (`/__agarmor_status`)
- Render compact 2-column stat chips populated safely via `textContent` (never raw HTML interpolation): Core (`coreVersion` / `port`), Apex (`plugins`), Shaped / Reframed (`shaped` / `reframed`), Steps / Hooks (`stepsStripped` / `hooksHandled`), optional `upstreamIp`, and up to 5 sanitized `recentRpc` lines in a scrollable mono box.
- Provide a manual `Refresh` button with subtle loading state and clean offline fallback (`Status unavailable`).

## Controls & Persistence
- **Theme:** Segmented `Dark` / `Light` toggle. Updates `html.light` / `html.dark`, persists `aero_theme_mode`, calls `window.Android.setThemeByUser(mode)` (fallback `setTheme`), and calls `window.__agThemeSync.sync()` when available.
- **Density (`aero_density`):** Segmented `Cozy` (default) / `Compact`; applies `aero-density-cozy` or `aero-density-compact` on `document.documentElement` (ready for UX-10 CSS scaling).
- **Font Scale (`aero_font_scale`):** 4-step segmented `90%` / `100%` / `110%` / `120%` (clamped `[0.85, 1.25]`); sets `--aero-font-scale` on `document.documentElement`.
- **Desktop Mode:** Toggle reading/calling `window.Android.isDesktopMode()` / `window.Android.setDesktopMode(bool)`; gracefully disabled with `Bridge N/A` label when running outside Android bridge.
- **Swipe Nav (`aero_swipe_enabled`):** Toggle wired to `window.__agSwipeNav.setEnabled(bool)` (default `true`).
- **Haptics (`aero_haptics_enabled`):** Toggle wired to `window.__agHaptics.setEnabled(bool)` (default `true`; plays `light` pulse when toggled ON).

## Dark & Light Styling, Layering & A11y
- Overlay `z-index: 2147483000` (above `#aero-steps-card` at `2147482998`, `#aero-toast` at `2147482995`, `#aero-pill` at `2147482990`).
- Bottom sheet: `max-width: 480px`, centered, `border-radius: 22px 22px 0 0`, `max-height: 82vh` (with `82dvh` override), `overflow-y: auto`, `padding-bottom: max(18px, env(safe-area-inset-bottom))`, `Comfortaa` UI font + `var(--font-mono)` for RPC/version values.
- **Dark (`html:not(.light), html.dark`):** Scrim `rgba(4,8,20,.56)`; sheet `rgba(13,20,40,.93)` with `backdrop-filter: blur(18px) saturate(145%)` on sheet container only; border `1px solid rgba(147,183,255,.26)`; cards `rgba(147,183,255,.07)`; text `#edf3ff` / muted `#8fa6cf`; active pill `rgba(125,166,255,.26)` with `#cfe0ff` border.
- **Light (`html.light`):** Scrim `rgba(15,23,42,.28)`; sheet `rgba(255,255,255,.95)`; border `1px solid rgba(15,23,42,.14)`; cards `rgba(15,23,42,.04)`; text `#0f172a` / muted `#475569`; active pill `rgba(2,132,199,.14)` with `#0284c7` border.
- **GPU & Motion:** No `backdrop-filter`, `translateZ`, or `will-change` on inner rows; transform/opacity open transition disabled inside `@media (prefers-reduced-motion: reduce)`.
- **Touch & A11y:** All buttons/toggles `min-height: 40px`, `touch-action: manipulation`, `role="dialog"`, `aria-modal="true"`, `aria-labelledby="aero-sheet-title"`, `aria-pressed` on toggles/segments, clear `:focus-visible` outlines.

## Acceptance Checks
1. `web/src/patches/control_sheet.js` is `<340` lines, pure ES5, has `window.__AG_CONTROL_SHEET__` guard, single `#aero-control-sheet-style`, single `#aero-sheet-overlay`, and exposes `window.__agControlSheet`.
2. `web/src/patches/swipe_nav.js` cleanly gates gestures via `aero_swipe_enabled`, excludes `#aero-sheet-overlay`, and exposes `isEnabled`/`setEnabled` without changing existing swipe thresholds/physics.
3. Registered in `web/src.manifest` and `web/index.html` after `haptics.js` and strictly before `bridge.core.js`; generated bundle matches source.
4. No `setInterval`, no fetch override, no `innerHTML` with untrusted `/__agarmor_status` fields, full dark (`html:not(.light)`/`html.dark`) + light (`html.light`) + `prefers-reduced-motion` CSS coverage.
5. `git status` shows only `web/src/patches/control_sheet.js`, `web/src/patches/swipe_nav.js`, `web/src.manifest`, `web/index.html`, and regenerated `web/generated/**` (plus `.evoforge/current_spec.md`); zero `do_not_touch` edits and zero `pm install`.
6. `python3 tools/agarmor_harness.py check` exits `0` with all web bundles valid, APK v2/v3 verified, and `METRIC` strictly higher than `76.0`.
