# UX-04 — Native Android Haptic Bridge + Web Haptics (`haptics.js`)

## Goal
Add a rate-limited, low-privilege native haptic feedback method to `AndroidBridge.java` and a pure-ES5 `web/src/patches/haptics.js` module exposing `window.__agHaptics` (already called by `code_ux.js` and `scroll_fab.js`). Wire crisp tactile ticks and subtle dark/light press-pulse styling into copy, FAB, swipe-threshold, and key Aero/UI taps with zero layout thrash or `do_not_touch` edits.

## Exact Files to Edit / Create
1. **Edit** `app/src/main/AndroidManifest.xml`
   - Add `<uses-permission android:name="android.permission.VIBRATE" />` beside existing `<uses-permission>` entries.
2. **Edit** `app/src/main/java/com/agy/bridge/AndroidBridge.java`
   - Keep `final` fields / existing tokens intact; store `private final Context appContext;` and `private volatile long lastHapticMs = 0L;`.
   - Add `@JavascriptInterface public void haptic(String style)` (low-privilege, safe for embedded frames — no shell/data leak, strictly rate-limited and allow-listed).
   - Normalize `style` (`trim().toLowerCase(Locale.US)`): allow only `"tick"`, `"light"`, `"medium"`, `"success"`, `"error"` (fallback `"light"` on null/unknown).
   - Enforce `45ms` cooldown via `SystemClock.uptimeMillis()` before firing.
   - Dispatch on `MainActivity` UI thread when available (`View.performHapticFeedback` with `CLOCK_TICK` for `tick`, `KEYBOARD_TAP`/`VIRTUAL_KEY` for `light`, `CONTEXT_CLICK` or `LONG_PRESS` for `medium`, `CONFIRM`/`REJECT` on API 30+ else `VibrationEffect`); fall back to `Vibrator` (`VibrationEffect.createOneShot` / `createWaveform` on API 26+, legacy `vibrate(ms)` below) guarded by `hasVibrator()` and `try/catch (Throwable)`.
   - Pattern durations: `tick` 8ms (amp 80), `light` 14ms (amp 110), `medium` 24ms (amp 170), `success` waveform `[0,12,48,18]` (`[0,110,0,170]`), `error` waveform `[0,22,40,22,40,16]` (`[0,180,0,180,0,120]`).
3. **Create** `web/src/patches/haptics.js` (pure ES5 IIFE, `<240` lines, trailing newline)
   - Idempotency guard: `if (window.__AG_HAPTICS__) return; window.__AG_HAPTICS__ = true;`.
   - Single style guard: `#aero-haptics-style` (injected once into `head || documentElement`).
   - Storage key: `aero_haptics_enabled` in `localStorage` (default `true`; fail-safe `try/catch`).
   - Public handle `window.__agHaptics`: `{ installed: true, trigger: trigger, setEnabled: setEnabled, isEnabled: isEnabled, getLastStyle: getLastStyle, test: trigger }`.
   - `trigger(style)` checks `enabled`, enforces `45ms` JS throttle (`Date.now()`), normalizes style against allow-list, calls `window.Android.haptic(style)` (falling back to `window.AndroidBridge.haptic(style)`, then `navigator.vibrate(ms)` when bridge absent), never throws.
   - Wire interactions with passive/non-blocking listeners:
     - Existing callers (`code_ux.js` Copy, `scroll_fab.js` FAB) automatically activate via `window.__agHaptics.trigger('light')`.
     - **Swipe threshold**: observe `#aero-swipe-pill` (via lightweight `MutationObserver` on `attributes: ['class']`, re-checked on `DOMContentLoaded`/body mutation once until attached) and fire `trigger('tick')` strictly on the transition from not-ready to `.ag-ready` (no edits to `swipe_nav.js` required here).
     - **Key taps**: single capture-phase `{ passive: true }` `click` listener on `document` firing `tick` for `#aero-pill`, `#aero-steps-head`, `[role="tab"]`, `[role="menuitem"]`, `[data-aero-code-bar] button`, `[data-aero-code-expand]`, and `medium` for composer submit/send buttons; JS 45ms throttle prevents double-firing with direct callers.
4. **Edit** `web/src.manifest`
   - Register `bundle iife patches/haptics.js` -> `src/patches/haptics.js` immediately after `patches/scroll_fab.js`.
5. **Edit** `web/index.html`
   - Load `<script src="./generated/patches/haptics.js"></script>` immediately after `./generated/patches/scroll_fab.js` and strictly before `./generated/bridge.core.js`.

## Dark & Light Mode Tactile Styling (`#aero-haptics-style`)
- Brief opt-in class `.aero-haptic-ack` (toggled for `140ms` on direct Aero control taps, no forced reflow, zero `backdrop-filter`, zero `translateZ`, zero `will-change`):
  - **Dark (`html:not(.light)`, `html.dark`)**: `box-shadow: 0 0 0 2px rgba(125,166,255,0.42), 0 0 12px rgba(174,154,255,0.22); transition: box-shadow 140ms ease-out;`
  - **Light (`html.light`)**: `box-shadow: 0 0 0 2px rgba(2,132,199,0.34), 0 0 10px rgba(2,132,199,0.16); transition: box-shadow 140ms ease-out;`
  - **Accessibility**: `@media (prefers-reduced-motion: reduce)` disables the box-shadow transition (`transition: none;`).
  - Keep existing Aero `#aero-pill`, `#aero-toast`, `#aero-steps-card`, `#aero-scroll-fab`, and `#aero-swipe-pill` IDs/layout untouched.

## Guards & Non-Goals
- Pure ES5 only (`var`, `function`); zero `const`/`let`/`class`/arrows/template literals/`async`/`for-of`/optional chaining/nullish coalescing/`setInterval`/fetch overrides.
- NEVER edit `do_not_touch` files (`tools/agarmor_harness.py`, `tools/*.jar`, `tools/debug.keystore`, `app/src/main/java/com/agy/oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`, `.evoforge/prd.json`).
- NEVER run `pm install` or install APKs.
- Keep `haptics.js` safe when `document.body` is null at script evaluation (`DOMContentLoaded` `{ once: true, passive: true }`).

## Acceptance Checks
1. `AndroidManifest.xml` declares `android.permission.VIBRATE` exactly once.
2. `AndroidBridge.haptic(String)` compiles cleanly under Android API 28 target with `VibrationEffect` SDK_INT guard, allow-list, 45ms cooldown, and `try/catch` safety.
3. `web/src/patches/haptics.js` exists, is `<240` lines, pure ES5, guarded by `window.__AG_HAPTICS__`, `#aero-haptics-style`, and exposes `window.__agHaptics.{installed,trigger,setEnabled,isEnabled,getLastStyle,test}`.
4. `web/src.manifest` and `web/index.html` load `haptics.js` after `scroll_fab.js` and before `bridge.core.js`; `web/generated/patches/haptics.js` matches source.
5. `git status` shows only expected EvoForge/web/AndroidManifest/AndroidBridge files (zero `do_not_touch` or `prd.json` edits).
6. `python3 tools/agarmor_harness.py check` exits `0` with valid v2/v3 `apksigner verify`, all 13 web bundles valid, and `METRIC` strictly `>= 70.0`.
