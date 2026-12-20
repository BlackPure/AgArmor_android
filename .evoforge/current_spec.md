# UX-22: Native Status/Nav Bar Accent Sync with Aero Palettes

## Goal
Subtly harmonize Android status bar, navigation bar, and API 28+ navigation-bar divider colors with the 4 Aero accent presets (`midnight`, `emerald`, `amber`, `rose`) in both dark and light modes, persisted natively so cold launches and theme toggles never flash.

## Exact Files to Edit (zero new files, zero `do_not_touch` edits)
1. `app/src/main/java/com/agy/theme/ThemeColors.java`
   - Add constants `ACCENT_MIDNIGHT = "midnight"`, `ACCENT_EMERALD = "emerald"`, `ACCENT_AMBER = "amber"`, `ACCENT_ROSE = "rose"`.
   - Add `isValidAccent(String)` and `normalizeAccent(String)` (trim/lowercase `Locale.US`, fallback `"midnight"`).
   - Add `barColor(boolean dark, String accent)` and `dividerColor(boolean dark, String accent)`:
     - Dark (`dark == true`): `midnight` bar `0xFF0B1020` / div `0x337DA6FF`; `emerald` bar `0xFF071411` / div `0x3334D399`; `amber` bar `0xFF151009` / div `0x33FBBF24`; `rose` bar `0xFF160C18` / div `0x33F472B6`.
     - Light (`dark == false`): `midnight` bar `0xFFFFFFFF` / div `0x1F0284C7`; `emerald` bar `0xFFF4FBF8` / div `0x24059669`; `amber` bar `0xFFFDF8F0` / div `0x24D97706`; `rose` bar `0xFFFDF5F9` / div `0x24DB2777`.
   - Keep `COLOR_DARK` (`0xFF0B1020`) and `COLOR_LIGHT` (`0xFFFFFFFF`) unchanged so splash and WebView base backgrounds never clash or flash.
2. `app/src/main/java/com/agy/theme/ThemePrefs.java`
   - Add `KEY_ACCENT = "aero_accent_preset_v1"` in existing `PREFS = "agy_prefs"`.
   - Add `loadAccent(Context appContext)` (returns `ThemeColors.normalizeAccent(...)`, default `"midnight"`) and `saveAccent(Context appContext, String accent)` (normalizes before `.apply()`, null-safe).
3. `app/src/main/java/com/agy/theme/ActivityPainter.java`
   - Keep `public static void apply(Activity activity, boolean dark)` delegating to `apply(activity, dark, ThemeColors.ACCENT_MIDNIGHT)`.
   - Add `public static void apply(Activity activity, boolean dark, String accent)`:
     - Guard `activity == null || activity.isFinishing() || (Build.VERSION.SDK_INT >= 17 && activity.isDestroyed())` and `window == null`.
     - Compute `barBg = ThemeColors.barColor(dark, accent)`, `baseBg = dark ? ThemeColors.COLOR_DARK : ThemeColors.COLOR_LIGHT`, `divider = ThemeColors.dividerColor(dark, accent)`.
     - Call `window.addFlags(FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)`.
     - Skip redundant paints (compare `window.getStatusBarColor() != barBg`, `window.getNavigationBarColor() != barBg`, and `newFlags != flags`) to prevent frame flashes; wrap bar/divider writes in `try/catch (Throwable ignored)`.
     - API 28+ (`Build.VERSION_CODES.P`): `if (window.getNavigationBarDividerColor() != divider) window.setNavigationBarDividerColor(divider)`.
     - Set `window.setBackgroundDrawable(new ColorDrawable(baseBg))` and `decor.setBackgroundColor(baseBg)` only when needed (keep `baseBg` neutral to match `SplashController` and `WebViewPainter`).
     - Dark mode clears `SYSTEM_UI_FLAG_LIGHT_STATUS_BAR` and (API 26+) `SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR`; light mode sets them.
4. `app/src/main/java/com/agy/theme/ThemeController.java`
   - Hold `private String accent;` initialized from `ThemePrefs.loadAccent(this.appContext)`.
   - Add `public String accent()`, `public boolean setAccent(String raw)` (validate via `ThemeColors.isValidAccent`, normalize, persist via `ThemePrefs.saveAccent`, early-return `true` if unchanged, else post `ActivityPainter.apply(activity, isDark(), accent)` on main thread via `MainThreadPost.post`).
   - Pass `accent` to `ActivityPainter.apply(activity, dark, accent)` in `setTheme(...)` and `onVisualThemeChanged(...)`.
5. `app/src/main/java/com/agy/theme/ThemeManager.java`
   - Delegate `getAccent()` and `setAccent(String)` to `controller`, and pass `controller.accent()` in `applyToActivity(Activity)` (so `MainActivity.onCreate` and `ThemeRefresher.refresh` apply accent automatically with zero edits to either file).
6. `app/src/main/java/com/agy/bridge/ThemeBridge.java`
   - Add unannotated delegates `public boolean setAccent(String preset)` and `public String getAccent()` (null-safe, fallback `"midnight"`).
7. `app/src/main/java/com/agy/bridge/AndroidBridge.java`
   - Expose low-privilege allow-listed `@JavascriptInterface public boolean setAccent(String preset)` and `@JavascriptInterface public String getAccent()` delegating to `themeBridge` (no shell, storage, or arbitrary color injection).
8. `web/src/patches/accent_themes.js` (stay pure ES5, <=350 lines; currently 336 lines)
   - Guard `window.__AG_ACCENT_THEMES__` unchanged; do NOT change `web/src.manifest` or `web/index.html`.
   - Add `syncNativeAccent(preset)` calling `window.Android.setAccent(preset)` inside `try/catch`.
   - Call `syncNativeAccent(valid)` inside `setPreset(id, persist)`.
   - On init, if `lsGet(STORAGE_KEY)` is null/empty, check `window.Android.getAccent()` (if present) before defaulting to `'midnight'`.
   - Rebuild `web/generated/patches/accent_themes.js` via harness.

## Guards, Theme Parity & Non-Goals
- Pure ES5 in JS; zero new `setInterval`, `MutationObserver`, `innerHTML`, or layout reads.
- Dark bars stay luminance < 0.01 (crisp light icons); light bars stay luminance > 0.92 (crisp dark icons).
- Do NOT touch `tools/agarmor_harness.py`, `oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`, `MainActivity.java`, or `ThemeRefresher.java`.
- NEVER run `pm install`.

## Acceptance Checks
1. `ThemeColors`, `ThemePrefs`, `ActivityPainter`, `ThemeController`, `ThemeManager`, `ThemeBridge`, `AndroidBridge` compile cleanly with no new warnings or unhandled exceptions.
2. `AndroidBridge.setAccent` rejects invalid/arbitrary hex strings and returns `false`; valid presets (`midnight`/`emerald`/`amber`/`rose`, case-insensitive) persist in `agy_prefs` and repaint bars on the main thread without flashing.
3. Cold launch (`applyToActivity`), resume (`ThemeRefresher.refresh`), and dark/light toggles (`setTheme`/`onVisualThemeChanged`) preserve the active accent bar tint and proper light/dark system icon flags.
4. `web/src/patches/accent_themes.js` remains pure ES5, <=350 lines, trailing LF, matches `web/generated/patches/accent_themes.js` (modulo bundler newline).
5. `python3 tools/agarmor_harness.py check` exits 0 with valid v2/v3 APK signature and `METRIC=100.0`.
