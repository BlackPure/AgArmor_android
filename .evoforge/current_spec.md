# UX-09: Live Core & Network Connection HUD (`conn_hud.js`)

## Goal
Add a zero-clutter, visibility-aware connection HUD (`#aero-conn-pill`) that monitors `/__agarmor_alive` (and confirms core proxy state via `/__agarmor_status` only on degradation/recovery), stays completely hidden while healthy, and surfaces a sleek frosted reconnect pill only when offline, degraded, or recovering.

## Files to Create / Edit
1. **Create** `web/src/patches/conn_hud.js` (pure ES5 IIFE, <=260 lines, trailing LF).
2. **Edit** `web/src.manifest` — append `bundle iife patches/conn_hud.js` + `src/patches/conn_hud.js` immediately after `quick_chips.js`.
3. **Edit** `web/index.html` — add `<script src="./generated/patches/conn_hud.js"></script>` immediately after `./generated/patches/quick_chips.js` and strictly before `./generated/bridge.core.js`.
4. **Edit** `web/src/patches/swipe_nav.js` — add `#aero-conn-pill` to `BLOCKED_SEL` so tapping the retry pill never starts an edge swipe (do NOT alter gesture physics or API).
5. **Generated** `web/generated/patches/conn_hud.js` and `web/generated/patches/swipe_nav.js` — rebuilt via `python3 tools/agarmor_harness.py check`.

## Strictly Untouched (`do_not_touch`)
- Never touch `tools/agarmor_harness.py`, `tools/debug.keystore`, `tools/android.jar`, `tools/r8.jar`, `app/src/main/java/com/agy/oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`, or `.evoforge/prd.json`. Never run `pm install`.

## Runtime Guards & Public API
- Idempotency guard: `if (window.__AG_CONN_HUD__) return; window.__AG_CONN_HUD__ = true;`
- Single DOM/style guards: `#aero-conn-hud-style`, `#aero-conn-pill` (`role="status"`, `aria-live="polite"`, `aria-atomic="true"`, `type="button"`).
- Public handle: `window.__agConnHud = { installed: true, getState, checkNow, dismiss }` where `state` is `'healthy' | 'degraded' | 'offline' | 'recovering'`.
- Pure ES5 only (no `const`/`let`, arrow functions, classes, template literals, `async`/`await`, `for-of`, optional chaining, or nullish coalescing). Zero `innerHTML`, zero `fetch` overrides, zero `preventDefault` on document listeners.

## Probe & Visibility Behavior
- **Primary probe:** `GET /__agarmor_alive` (`cache: 'no-store'`, AbortController or manual timeout at 3500ms; expects HTTP 200 and trimmed text `'ok'`).
- **Degraded confirmation:** Because `LocalAssetServer.java` returns `'ok'` in-process even if `AeroProxyServer.getActive()` is null, also fetch `GET /__agarmor_status` when `/__agarmor_alive` fails, times out, or on recovery; treat `data.alive === false` as `'degraded'`.
- **Adaptive cadence (NO `setInterval`):** Schedule one-shot `setTimeout` only while `document.visibilityState !== 'hidden'`: 15s when `'healthy'`, exponential backoff `3s -> 6s -> 12s -> 20s` cap when `'degraded'`/`'offline'`, single probe immediately on `visibilitychange` (visible) and `window` `online` event.
- **Anti-flap hysteresis:** Require 2 consecutive failures (or immediate `navigator.onLine === false` / `offline` event) before showing `'degraded'`/`'offline'`. On recovery, flash `'recovering'` ("Back online") for 2200ms then auto-hide (`aria-hidden="true"`, `pointer-events:none`).
- **Tap action:** Tapping `#aero-conn-pill` triggers optional `window.__agHaptics.trigger('tick')`, sets a subtle checking label ("Reconnecting…"), and runs `checkNow()` immediately. No layout thrash; `passive: true` listeners only.

## Layout & Stacking
- Position: `position: fixed; top: calc(max(10px, env(safe-area-inset-top)) + 36px); left: 50%; transform: translate3d(-50%, -8px, 0); max-width: calc(100vw - 32px); min-height: 34px; padding: 6px 12px; border-radius: 999px;`.
- Z-index: `2147482989` (below `#aero-pill` 2147482990, `#aero-toast` 2147482995, `#aero-steps-card` 2147482998, `#aero-sheet-overlay` 2147483000; above `#aero-scroll-fab` 2147482980). Avoids top-left menu and top-right `#aero-pill`.
- GPU hygiene: single `backdrop-filter: blur(12px) saturate(140%)` strictly on `#aero-conn-pill` (no `will-change`, no `translateZ` on ancestors). Transition `opacity` + `transform` 180ms only under default motion.
- Typography: `'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif`, 12px font-weight 600, `touch-action: manipulation`, 6px status dot + crisp text label rendered strictly via `textContent`.

## Dark & Light Theme Styling
- **Dark (`html:not(.light) #aero-conn-pill`, `html.dark #aero-conn-pill`):**
  - Base glass: `background: rgba(15,23,44,0.90); color: #edf3ff; box-shadow: 0 8px 24px rgba(4,8,20,0.48);`
  - Degraded/Offline: `border: 1px solid rgba(242,166,200,0.46);` dot `#f2a6c8` (amber/rose soft glow).
  - Recovering: `border: 1px solid rgba(126,224,184,0.46);` dot `#7ee0b8`.
  - Focus ring: `:focus-visible { outline: 2px solid #7da6ff; outline-offset: 2px; }`.
- **Light (`html.light #aero-conn-pill`):**
  - Base glass: `background: rgba(255,255,255,0.94); color: #0f172a; box-shadow: 0 8px 22px rgba(15,23,42,0.16);`
  - Degraded/Offline: `border: 1px solid rgba(225,29,72,0.34);` dot `#e11d48`.
  - Recovering: `border: 1px solid rgba(5,150,105,0.34);` dot `#059669`.
  - Focus ring: `:focus-visible { outline: 2px solid #0284c7; outline-offset: 2px; }`.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` disables transitions and dot pulse animation (`animation: none!important; transition: none!important;`).

## Acceptance Checks
1. `web/src/patches/conn_hud.js` exists, <=260 lines, pure ES5, guarded by `window.__AG_CONN_HUD__`, single `#aero-conn-hud-style` and `#aero-conn-pill`, exposes `window.__agConnHud`, uses `textContent` only, zero `setInterval` or `fetch` overrides.
2. Registered in `web/src.manifest` and loaded in `web/index.html` immediately after `quick_chips.js` and strictly before `bridge.core.js`; `swipe_nav.js` includes `#aero-conn-pill` in `BLOCKED_SEL`.
3. Hidden (`opacity: 0; pointer-events: none; aria-hidden="true"`) when healthy; pauses polling when `document.visibilityState === 'hidden'`; triggers immediate re-check on `online`, `visibilitychange`, and tap.
4. Full dark (`html:not(.light)` / `html.dark`), light (`html.light`), `:focus-visible`, and `prefers-reduced-motion` rules present with `z-index: 2147482989`.
5. Zero edits to `do_not_touch` files or `.evoforge/prd.json`; no `pm install`.
6. `python3 tools/agarmor_harness.py check` exits 0 with all web bundles valid, signed APK verified on disk, and `METRIC` strictly increased above `96.0`.
