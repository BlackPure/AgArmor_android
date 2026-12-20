# AgArmor-Android — EvoForge 30-Round Final Release Summary

- **App / Package:** `AgArmor-Android` (`com.agy`, Core `v2.42.0`, minSdk `24`, targetSdk `28`)
- **Evolution Arc:** 30 completed milestones (`UX-01` through `UX-30`, `22` modular ES5 patches all `<350` lines, `0` `setInterval` polls, `0` `console.log` spam)
- **Version Progression:** `2.5.11` (swipe baseline) -> `2.5.41 (code 59)` (Final R30 release)
- **Metric Curve:** `58.0` (baseline) -> `100.0` (harness cap sustained through R09–R30)
- **Safety Guarantees:** Zero edits to `do_not_touch` files (`tools/agarmor_harness.py`, `tools/debug.keystore`, `tools/android.jar`, `tools/r8.jar`, `app/src/main/java/com/agy/oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`); every candidate APK compiled, 4-byte aligned, and v2/v3 `apksigner`-verified.

## Round-by-Round Ledger (`UX-01`..`UX-30`)

| R# | PRD | Title | Key Files | Milestone APK |
|---|---|---|---|---|
| 01 | UX-01 | Visual Depth & Chat Polish | `web/src/patches/visual_polish.js` | `AgArmor-evo-r01-visual_polish.apk` |
| 02 | UX-02 | Smart Code Block Toolbar | `web/src/patches/code_ux.js` | `AgArmor-evo-r02-code_ux.apk` |
| 03 | UX-03 | Floating Scroll-to-Bottom FAB | `web/src/patches/scroll_fab.js` | `AgArmor-evo-r03-scroll_fab.apk` |
| 04 | UX-04 | Native Android Haptic Bridge + Web Haptics | `AndroidBridge.java`, `AndroidManifest.xml`, `haptics.js` | `AgArmor-evo-r04-haptics.apk` |
| 05 | UX-05 | Frosted Aero Control Sheet | `control_sheet.js`, `swipe_nav.js` | `AgArmor-evo-r05-control_sheet.apk` |
| 06 | UX-06 | Mobile Composer Ergonomics | `web/src/patches/composer_polish.js` | `AgArmor-evo-r06-composer_polish.apk` |
| 07 | UX-07 | Quick Starter Prompt Chips | `web/src/patches/quick_chips.js` | `AgArmor-evo-r07-quick_chips.apk` |
| 08 | UX-08 | Swipe Gesture Physics, Title Hint & Haptics | `web/src/patches/swipe_nav.js` | `AgArmor-evo-r08-swipe_physics_haptics.apk` |
| 09 | UX-09 | Live Core & Network Connection HUD | `conn_hud.js`, `swipe_nav.js` | `AgArmor-evo-r09-conn_hud.apk` |
| 10 | UX-10 | Density Presets, Font Scale & Full A11y Polish | `web/src/patches/density_a11y.js` | `AgArmor-evo-r10-density_a11y.apk` |
| 11 | UX-11 | Cross-Patch Mobile Layout Harmony & Z-Index Audit | `layout_harmony.js`, `haptics.js`, `visual_polish.js`, `swipe_nav.js` | `AgArmor-evo-r11-layout_harmony.apk` |
| 12 | UX-12 | In-Chat Search & Message Jump Bar | `chat_search.js`, `control_sheet.js`, `swipe_nav.js`, `layout_harmony.js` | `AgArmor-evo-r12-chat_search.apk` |
| 13 | UX-13 | Reading Progress Hairline & Top Header Depth | `reading_bar.js`, `layout_harmony.js` | `AgArmor-evo-r13-reading_bar.apk` |
| 14 | UX-14 | Message Quick-Action Toolbar | `msg_actions.js`, `swipe_nav.js` | `AgArmor-evo-r14-msg_actions.apk` |
| 15 | UX-15 | Image & Diagram Lightbox Pinch-Zoom Viewer | `media_lightbox.js`, `layout_harmony.js`, `swipe_nav.js` | `AgArmor-evo-r15-media_lightbox.apk` |
| 16 | UX-16 | Smart Native Back-Button Sync | `BackNavigator.java`, `MainActivity.java`, `control_sheet.js`, `swipe_nav.js` | `AgArmor-evo-r16-back_button_sync.apk` |
| 17 | UX-17 | Control Sheet Live Diagnostics & Accent Presets | `web/src/patches/accent_themes.js` | `AgArmor-evo-r17-accent_themes_diag.apk` |
| 18 | UX-18 | Mobile Frame-Budget, Idle Throttling & Memory Hygiene | 9 patches (`aero_ui`, `swipe_nav`, `code_ux`, `visual_polish`, `density_a11y`, `quick_chips`, `composer_polish`, `scroll_fab`, `layout_harmony`) | `AgArmor-evo-r18-frame_budget_hygiene.apk` |
| 19 | UX-19 | Sidebar Conversation List Visual Polish | `web/src/patches/sidebar_polish.js` | `AgArmor-evo-r19-sidebar_polish.apk` |
| 20 | UX-20 | Markdown Tables, Callouts & Blockquotes Polish | `markdown_polish.js`, `swipe_nav.js` | `AgArmor-evo-r20-markdown_polish.apk` |
| 21 | UX-21 | One-Tap Export Conversation as Clean Markdown | `web/src/patches/export_chat.js` | `AgArmor-evo-r21-export_chat.apk` |
| 22 | UX-22 | Native Status/Nav Bar Accent Sync | `ThemeColors.java`, `ThemePrefs.java`, `ActivityPainter.java`, `ThemeController.java`, `ThemeManager.java`, `ThemeBridge.java`, `AndroidBridge.java`, `accent_themes.js` | `AgArmor-evo-r22-native_accent_bars.apk` |
| 23 | UX-23 | Cross-Patch Deduplication, Error Boundary & Startup Audit | 10 patches (`layout_harmony`, `accent_themes`, `haptics`, `chat_search`, `reading_bar`, `conn_hud`, `density_a11y`, `media_lightbox`, `aero_ui`, `markdown_polish`) | `AgArmor-evo-r23-patch_audit_hygiene.apk` |
| 24 | UX-24 | Final Micro-Polish & Consolidated Release Summary | `visual_polish.js`, `control_sheet.js`, `swipe_nav.js`, `haptics.js`, `.evoforge/RELEASE_SUMMARY.md` | `AgArmor-evo-r24-final_polish_release_summary.apk` |
| 25 | UX-25 | Unified Aero Feature-Flag Toggles inside Control Sheet | `web/src/patches/feature_flags.js`, `control_sheet.js` | `AgArmor-evo-r25-feature_flags.apk` |
| 26 | UX-26 | Native Splash Screen Accent Harmonization | `ThemeColors.java`, `ThemeController.java`, `SplashController.java`, `NativeSplashDotsView.java`, `SplashLoadingHtml.java` | `AgArmor-evo-r26-native_splash_accent.apk` |
| 27 | UX-27 | Recent Conversations Quick-Switch Strip | `web/src/patches/quick_switch.js` | `AgArmor-evo-r27-quick_switch.apk` |
| 28 | UX-28 | Smart Streaming Scroll-Lock & Live Activity Dot on Scroll FAB | `web/src/patches/scroll_fab.js` | `AgArmor-2.42.0-evo-r30-final.apk` |
| 29 | UX-29 | Touch & Gesture Conflict Hardening Pass | `web/src/patches/swipe_nav.js` | `AgArmor-2.42.0-evo-r30-final.apk` |
| 30 | UX-30 | Zero-Bloat CSS/JS Hygiene Trim & Final Release Summary | `scroll_fab.js`, `swipe_nav.js`, `.evoforge/RELEASE_SUMMARY.md` | `AgArmor-2.42.0-evo-r30-final.apk` |

## Feature Index by Domain

- **Visual & Themes:** Layered frosted midnight/daylight glass with accent-aware focus rings & selection (`visual_polish.js`); 4 persisted CSS custom-property accent presets (`accent_themes.js`); cozy/compact density and `0.85`–`1.25` typography scaling (`density_a11y.js`); sidebar hover/active frosted elevation with accent left-rail (`sidebar_polish.js`); unified `--aero-safe-*` and `--aero-z-*` mobile stacking ladder (`layout_harmony.js`).
- **Navigation & Gestures:** Elastic Bezier edge-swipe navigation with thumb-tracked curve, hysteresis haptics, and remembered conversation title hint (`swipe_nav.js`); floating scroll-to-bottom FAB with `>280px` / `<=160px` hysteresis (`scroll_fab.js`); 2px gradient top reading progress hairline and scroll-depth veil (`reading_bar.js`); image & SVG lightbox with pinch/double-tap zoom, pan, and swipe-down dismissal (`media_lightbox.js`); deterministic Android Back priority chain (`BackNavigator.java` + `control_sheet.js`).
- **Reading, Code & Markdown:** Non-reparenting `<pre>` code toolbar with streaming language pill, Copy fallback, Word-Wrap, and `>24`-line collapse (`code_ux.js`); responsive scrollable GFM tables with pure-CSS dual-edge fades, 5 GitHub callouts (`NOTE`/`TIP`/`IMPORTANT`/`WARNING`/`CAUTION`), blockquotes & inline code pills (`markdown_polish.js`); assistant Copy/Quote quick-action bar (`msg_actions.js`); 140ms-debounced TreeWalker in-chat search capped at 250 matches (`chat_search.js`).
- **Control Sheet, Composer & Export:** Frosted `#aero-sheet-overlay` bottom sheet with live `/__agarmor_status` telemetry, Theme/Density/Font Scale/Desktop Mode/Swipe Nav/Haptics toggles, Quick Search, and sanitized Live Diagnostics copy (`control_sheet.js`, `accent_themes.js`); one-tap Copy or `.md` download conversation export (`export_chat.js`); safe-area composer focus aura & long-prompt helper (`composer_polish.js`); collapsible starter prompt chips (`quick_chips.js`).
- **Native Bridges & Hygiene:** Allow-listed 45ms-throttled `Android.haptic(style)` (`AndroidBridge.java`, `haptics.js`); native dark/light status bar, nav bar, and API 28+ divider accent sync (`com.agy.theme.*`); non-intrusive `/__agarmor_alive` reconnect HUD (`conn_hud.js`); zero `setInterval` polls, visibility-paused observers/rAF, pure-ES5 IIFEs with startup error boundaries.

## Shortcuts & Gestures

| Input / Gesture | Action |
|---|---|
| Swipe right (from edge/chat) | Navigate to Chats list (or toggle sidebar on `>=900px` wide layouts) |
| Swipe left (from Chats/home) | Return to remembered conversation (with title hint) or toggle wide sidebar |
| `Ctrl+B` (wide layouts) | Toggle desktop/wide sidebar (also dispatched by wide swipe nav) |
| `Ctrl+F` / `Cmd+F` | Open in-chat search bar (`#aero-chat-search`) |
| `Enter` / `Shift+Enter` | Jump to next / previous search match inside `#aero-chat-search` |
| `Escape` | Close active overlay (`media_lightbox`, `control_sheet`, or `chat_search`) |
| Lightbox gestures & keys | Pinch zoom (`1x`–`4x`), double-tap zoom, drag pan, swipe down to dismiss, `+` / `-` / `0` zoom keys |
| Android Back button / gesture | Deterministic priority: `lightbox -> sheet -> search -> gesture -> WebView history` |

## Accent Presets (`data-aero-accent`)

| Preset ID | Display Name | Dark Primary / Secondary | Light Primary / Secondary |
|---|---|---|---|
| `midnight` | Aero Midnight (default) | `#7da6ff` / `#ae9aff` | `#0284c7` / `#6366f1` |
| `emerald` | Emerald Terminal | `#34d399` / `#2dd4bf` | `#059669` / `#0d9488` |
| `amber` | Amber Dusk | `#fbbf24` / `#fb923c` | `#d97706` / `#ea580c` |
| `rose` | Rose Quartz | `#f472b6` / `#c084fc` | `#db2777` / `#9333ea` |

## Storage Keys & Public `window.__ag*` APIs

| Store | Keys |
|---|---|
| `localStorage` | `aero_theme_mode`, `aero_accent_preset`, `aero_density`, `aero_font_scale`, `aero_swipe_enabled`, `aero_haptics_enabled`, `aero_quick_chips_collapsed`, `aero-steps-pos` |
| `sessionStorage` | `aero_swipe_last_conv`, `aero_swipe_last_title` |
| Android `SharedPreferences` (`agy_prefs`) | `theme_mode_v3`, `aero_accent_preset_v1` |

- **Public `window.__ag*` Handles (20):** `__agVisualPolish`, `__agCodeUx`, `__agScrollFab`, `__agHaptics`, `__agControlSheet`, `__agBackHandler`, `__agComposerPolish`, `__agQuickChips`, `__agSwipeNav`, `__agConnHud`, `__agDensityA11y`, `__agLayoutHarmony`, `__agChatSearch`, `__agReadingBar`, `__agMsgActions`, `__agMediaLightbox`, `__agAccentThemes`, `__agSidebarPolish`, `__agMarkdownPolish`, `__agExportChat`.
