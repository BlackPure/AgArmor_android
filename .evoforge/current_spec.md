# UX-26 — Native Splash Screen Accent Harmonization

## Goal
Eliminate cold-start color/accent mismatch by harmonizing the native splash logo view, loading dots HTML, retry/error overlay HTML, and splash container background with the persisted Aero theme mode and accent preset (`midnight`, `emerald`, `amber`, `rose`) from `ThemePrefs` (`agy_prefs` / `aero_accent_preset_v1`).

## Files to Edit (Java only; zero web bundle bloat)
1. `app/src/main/java/com/agy/theme/ThemeColors.java`
   - Keep existing constants, `isValidAccent`, `normalizeAccent`, `barColor`, and `dividerColor` unchanged.
   - Add single-source accent helpers matching `web/src/patches/accent_themes.js`:
     - `accentColor(boolean dark, String accent)` -> dark: `0xFF7DA6FF` / `0xFF34D399` / `0xFFFBBF24` / `0xFFF472B6`; light: `0xFF0284C7` / `0xFF059669` / `0xFFD97706` / `0xFFDB2777`.
     - `accentHex(boolean dark, String accent)` -> matching lowercase `#rrggbb` string.
     - `accentInkHex(boolean dark, String accent)` -> high-contrast Retry button fill/ink: dark `#0b1020` text on accent bg; light `#ffffff` text on darker ink (`#0369a1` / `#047857` / `#b45309` / `#be123c`, WCAG AA >=4.5:1 for 13px button text).
     - `accentPaletteHex(boolean dark, String accent)` -> 3-element `String[]` dot gradient palette:
       - `midnight`: dark `["#7da6ff","#ae9aff","#f2a6c8"]`, light `["#0284c7","#6366f1","#ec4899"]`
       - `emerald`: dark `["#34d399","#2dd4bf","#a7f3d0"]`, light `["#059669","#0d9488","#10b981"]`
       - `amber`: dark `["#fbbf24","#fb923c","#f472b6"]`, light `["#d97706","#ea580c","#db2777"]`
       - `rose`: dark `["#f472b6","#c084fc","#7da6ff"]`, light `["#db2777","#9333ea","#2563eb"]`
     - `splashBackgroundColor(boolean dark, String accent)` -> delegates to `barColor(dark, accent)` for seamless system-bar/splash continuity.
     - `splashBackgroundHex(boolean dark, String accent)` -> lowercase `#rrggbb` via `String.format(Locale.US, "#%06x", 0xFFFFFF & splashBackgroundColor(dark, accent))`.
2. `app/src/main/java/com/agy/theme/ThemeController.java` & `ThemeManager.java`
   - Expose `getAccentHex()`, `getAccentPaletteHex()`, `getAccentInkHex()`, `getSplashBackgroundColor()`, and `getSplashBackgroundHex()` delegating to `ThemeColors` with `isDark()` and `this.accent` (preserving all existing methods/signatures).
3. `app/src/main/java/com/agy/ui/splash/NativeSplashDotsView.java`
   - In `init()`, safely load persisted mode (`ThemePrefs.load`) and accent (`ThemePrefs.loadAccent`) via `ThemeResolver.isDark(...)` inside `try/catch (Throwable)`, falling back to `isDark=true` and `ThemeColors.ACCENT_MIDNIGHT`.
   - Update `updateTint()` to apply `ThemeColors.accentColor(isDark, accent)` (`PorterDuff.Mode.SRC_IN`) unless an explicit non-B/W color override is passed.
   - Add `setAccent(String accent)` and `getAccent()`; preserve backward-compatible `setDark(boolean)` and `setDotColor(int)` (`WHITE`->dark+accent, `BLACK`->light+accent, other->explicit tint override).
4. `app/src/main/java/com/agy/ui/splash/SplashLoadingHtml.java`
   - Keep 2-arg `getLoadingHtml(fg, bg)` and `load(wv, fg, bg)` delegating to midnight dark/light fallback (no breaking changes).
   - Add `getLoadingHtml(fg, bg, String[] dotColors)` and `load(wv, fg, bg, String[] dotColors)`.
   - Color the 3 authentic bouncing dots (`3px`, `2px` gap, `1.6s`, `0/120/240ms`) with `--d1`, `--d2`, `--d3` and a subtle dot glow (`0 0 6px`) plus an ultra-soft center ambient radial tint on `body`; preserve no `prefers-color-scheme` rule.
   - Add `@media (prefers-reduced-motion: reduce)` disabling bounce animation.
   - Sanitize all injected color literals with strict `#rrggbb` regex validation (fallback to safe defaults) to prevent CSS/HTML injection.
5. `app/src/main/java/com/agy/ui/splash/SplashOverlayHtml.java`
   - Keep existing 5-arg `show(...)` / `getOverlayHtml(...)` delegating with safe midnight accent fallback.
   - Add 7-arg overloads accepting `accentHex` and `accentInkHex` (with strict `#rrggbb` validation) so the Retry button and subtle secondary borders harmonize with the active Aero preset in both dark and light modes, plus `focus-visible` outline and `prefers-reduced-motion` guard.
6. `app/src/main/java/com/agy/ui/splash/SplashController.java`
   - Paint `this.view.setBackgroundColor(safeSplashBg())` on init, `setVisible()`, and `refresh()` (eliminating cold-start white/black frame flash before WebView HTML parses; null-safe if `theme == null`).
   - Pass `theme.getSplashBackgroundHex()`, `theme.getAccentPaletteHex()`, `theme.getAccentHex()`, and `theme.getAccentInkHex()` into `SplashLoadingHtml.load(...)` and `SplashOverlayHtml.show(...)`.
   - Track `lastKey` (`dark + ":" + accent`) so `refresh()` reloads `MODE_LOADING` only when not dismissed and mode or accent actually changed; avoid redundant WebView reloads.
7. `app/src/main/java/com/agy/ui/MainActivity.java` (line 156) & `app/src/main/java/com/agy/ui/lifecycle/ThemeRefresher.java` (line 23)
   - Use `themeManager.getSplashBackgroundColor()` for `rootLayout` background so the root frame matches the status/nav bars and splash HTML identically from frame 0.

## Guards & Safety
- Do NOT touch any `do_not_touch` file (`tools/agarmor_harness.py`, keystores/jars, `com/agy/oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`).
- Never invoke `pm install` or edit `prd.json`.
- Guard all `ThemePrefs`/Context reads in `NativeSplashDotsView.init()` against `null`/`Throwable` so XML preview or early inflation never crashes.
- Guard all color strings written into splash HTML with `^#[0-9a-fA-F]{6}$` validation; keep `minSdk 24` / `targetSdk 28` API compatibility (no Java 9+ APIs).
- Preserve `SplashAnim31` cross-fade, `SplashRetryBridge` contract, and `dismiss()` idempotency.

## Dark + Light Mode Styling
- Dark (`midnight` `#0b1020`, `emerald` `#071411`, `amber` `#151009`, `rose` `#160c18`): `#edf3ff` text, vivid pastel accent dots (`opacity: 0.85`), `#0b1020` ink on Retry button, subtle `rgba` radial halo.
- Light (`midnight` `#ffffff`, `emerald` `#f4fbf8`, `amber` `#fdf8f0`, `rose` `#fdf5f9`): `#101010` text, saturated accent dots (`opacity: 0.78`), white text on high-contrast `accentInkHex` Retry button, soft low-alpha halo.

## Acceptance Checks
1. All 4 presets (`midnight`, `emerald`, `amber`, `rose`) resolve matching bar, root, splash HTML bg, loading dots, Retry button, and `NativeSplashDotsView` tint in both dark and light modes with zero invalid-color fallback crashes.
2. Existing 2-arg `SplashLoadingHtml`, 5-arg `SplashOverlayHtml`, and `NativeSplashDotsView.setDotColor(int)` signatures remain intact.
3. Cold-start splash background matches `ThemeColors.barColor(dark, accent)` from frame 0 (no white/black flash).
4. `prefers-reduced-motion: reduce` stops dot bounce in `SplashLoadingHtml`; WCAG contrast holds on Retry button text across all 4 presets in dark and light modes.
5. `git status` shows only the 8 targeted Java files (plus `.evoforge/current_spec.md`); zero `do_not_touch` edits and zero `pm install`.
6. `python3 tools/agarmor_harness.py check` exits `0` with signed APK verified and `METRIC=100.0`.
