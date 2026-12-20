# UX-16 — Smart Native Back-Button Sync with Modals & Swipe History

## Goal
Route Android hardware/gesture Back presses through active AgArmor overlays (`#aero-media-lightbox`, `#aero-sheet-overlay`, `#aero-chat-search`) and any in-progress edge swipe gesture before walking WebView history or finishing `MainActivity`, keeping swipe-history state in sync and preserving clean focus/visual state.

## Files to Edit (no new files, no manifest/index edits, no `do_not_touch` edits)
1. `app/src/main/java/com/agy/ui/lifecycle/BackNavigator.java`
   - Keep existing `public static boolean handle(WebView webView)` overload intact for backwards compatibility.
   - Add `public static void handle(WebView webView, Runnable fallback)` (Android SDK only, no AndroidX, `targetSdkVersion 28` safe).
   - If `webView == null`, immediately invoke `fallback` (if non-null) and return.
   - Guard against rapid double-Back race with a main-thread `AtomicBoolean IN_FLIGHT` flag (reset on callback/error or short 350ms `webView.postDelayed` safety timeout so a stalled renderer never locks Back).
   - Execute a single pure-ES5 `webView.evaluateJavascript(...)` probe:
     - Prefer `window.__agBackHandler()` if registered; otherwise probe directly in z-index priority order:
       1. `window.__agMediaLightbox && __agMediaLightbox.isOpen()` -> `close()` -> return `'lightbox'`
       2. `window.__agControlSheet && __agControlSheet.isOpen()` -> `close()` -> return `'sheet'`
       3. `window.__agChatSearch && __agChatSearch.isOpen()` -> `close()` -> return `'search'`
       4. `window.__agSwipeNav && __agSwipeNav.cancelGesture && __agSwipeNav.cancelGesture()` -> return `'gesture'`
       5. Else return `'none'`.
   - Wrap `evaluateJavascript` in `try/catch (Throwable)`; on `'none'` or error, call `webView.goBack()` if `webView.canGoBack()`, else invoke `fallback`.
   - Trigger optional `haptic('tick')` inside JS only when an overlay/gesture is dismissed (`lightbox`/`sheet`/`search`).
2. `app/src/main/java/com/agy/ui/MainActivity.java`
   - In `onBackPressed()` (around line 363), call `BackNavigator.handle(webViewHost != null ? webViewHost.getWebView() : null, fallback)`.
   - Inside `fallback`, guard `!isFinishing() && (Build.VERSION.SDK_INT < 17 || !isDestroyed())` before invoking `MainActivity.super.onBackPressed()`.
3. `web/src/patches/control_sheet.js` (keep strictly `<350` lines, pure ES5)
   - In `closeSheet()` (line 290), reset `drag = null` and remove `ag-dragging` / inline `sheet.style.transform` so closing mid-drag via hardware Back leaves no stale pointer/transform state.
   - Add idempotent guard `window.__AG_BACK_SYNC__` installing `window.__agBackHandler` with exact priority order (`lightbox -> sheet -> search -> swipe cancelGesture -> 'none'`), plus optional `tick` haptic on overlay close.
   - Register `window.__agControlSheet` unchanged; no new `setInterval`, `MutationObserver`, or `innerHTML`.
4. `web/src/patches/swipe_nav.js` (keep strictly `<350` lines, pure ES5)
   - Add `cancelGesture()` returning `true` if a `track` gesture was active (clears `track = null`, `hapticArmed = false`, calls `hidePill()`), else `false`.
   - Export `cancelGesture` and `syncHistory: recordCurrentIfConv` on `window.__agSwipeNav` alongside existing keys (`installed`, `getLastConversation`, `getLastTitle`, `isEnabled`, `setEnabled`).
   - Call `recordCurrentIfConv()` on `visibilitychange` (only if `document.visibilityState === 'visible'`) or existing `popstate` so remembered `lastConv` / `lastTitle` stays accurate after native `webView.goBack()`.
5. Rebuild generated bundles via `python3 tools/agarmor_harness.py check` (updates `web/generated/patches/control_sheet.js` and `web/generated/patches/swipe_nav.js`).

## Guards & Edge Cases
- Pure ES5 only in JS (`var`, `function`, no `const`/`let`/arrows/template literals/`?.`/`??`).
- `closeLightbox()` returns `undefined`, so always check `isOpen()` first and return `'lightbox'` after calling `close()`.
- Never call `super.onBackPressed()` after `onDestroy()` / `isFinishing()`; never leak `IN_FLIGHT = true` if WebView throws.
- Respect `aero_swipe_enabled` and `window.__agHaptics` availability with `try/catch`.

## Dark & Light Mode Styling
- No new persistent chrome or overlays. Ensure Back-driven dismissal cleanly clears `.ag-open`, `.ag-dragging`, inline `transform`/`opacity`, and `aria-hidden` on `#aero-media-lightbox`, `#aero-sheet-overlay`, and `#aero-chat-search` so no frosted backdrop scrim or dimmed layer lingers in either `html:not(.light)` / `html.dark` or `html.light`.
- Restore focus cleanly to the opener (`#aero-pill`, lightbox opener, or search trigger) so existing dark (`#7da6ff`) and light (`#0284c7`) `:focus-visible` rings render accurately.
- Honor existing `prefers-reduced-motion: reduce` instant-close rules without adding new GPU layers (`will-change`/`translateZ`).

## Acceptance Checks
1. `git status` shows only `BackNavigator.java`, `MainActivity.java`, `web/src/patches/control_sheet.js`, `web/src/patches/swipe_nav.js`, and matching `web/generated/patches/*.js` (plus `.evoforge/current_spec.md`); zero `do_not_touch` edits and zero `pm install`.
2. Pure ES5 static check passes with zero ES6+ tokens and balanced JS/CSS delimiters; both JS files are `<350` lines with trailing LF.
3. Priority trace confirmed in code: `lightbox` -> `sheet` -> `search` -> `cancelGesture` -> `webView.canGoBack()/goBack()` -> guarded `super.onBackPressed()`.
4. `BackNavigator.handle(WebView)` legacy overload remains present; `control_sheet.js` resets `drag = null` on close; `swipe_nav.js` exposes `cancelGesture` and `syncHistory`.
5. `python3 tools/agarmor_harness.py check` exits `0` with all 23 web bundles verified, APK v2/v3 signed and verified, and `METRIC` non-decreasing (`100.0`).
