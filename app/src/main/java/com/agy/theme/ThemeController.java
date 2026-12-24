package com.agy.theme;

import android.app.Activity;
import android.content.Context;

import com.agy.util.MainThreadPost;

import java.util.Locale;

/**
 * Owns persisted theme mode + 4-skin selection (light / dark / neon / mint),
 * defaulting cleanly to dark Obsidian Graphite on first run.
 */
public final class ThemeController {

    private final Context appContext;
    private Context currentContext;
    private volatile int mode;
    private volatile String accent;

    public ThemeController(Context context) {
        this.appContext = context.getApplicationContext();
        this.currentContext = context;
        this.mode = ThemePrefs.load(this.appContext);
        this.accent = ThemePrefs.loadAccent(this.appContext);
    }

    public void updateContext(Context context) {
        if (context != null) {
            this.currentContext = context;
        }
    }

    public int mode() {
        return mode;
    }

    public String accent() {
        return ThemeColors.resolveSkin(isDark(), accent);
    }

    public boolean setAccent(String raw) {
        if (!ThemeColors.isValidAccent(raw)) return false;
        final String skin = ThemeColors.themeKindOf(raw);
        this.accent = skin;
        this.mode = ThemeColors.SKIN_LIGHT.equals(skin) ? ThemeColors.MODE_LIGHT : ThemeColors.MODE_DARK;
        ThemePrefs.save(appContext, this.mode);
        ThemePrefs.saveAccent(appContext, skin);
        final boolean dark = ThemeColors.isDarkSkin(skin);
        LauncherIconSwitcher.scheduleSwitch(dark);
        repaintActivity(dark, skin);
        return true;
    }

    public void setMode(int newMode) {
        if (newMode != ThemeColors.MODE_SYSTEM
                && newMode != ThemeColors.MODE_DARK
                && newMode != ThemeColors.MODE_LIGHT) {
            return;
        }
        this.mode = newMode;
        ThemePrefs.save(appContext, newMode);
        if (newMode == ThemeColors.MODE_LIGHT) {
            this.accent = ThemeColors.SKIN_LIGHT;
            ThemePrefs.saveAccent(appContext, this.accent);
        } else if (newMode == ThemeColors.MODE_DARK && ThemeColors.SKIN_LIGHT.equals(this.accent)) {
            this.accent = ThemeColors.SKIN_DARK;
            ThemePrefs.saveAccent(appContext, this.accent);
        }
    }

    public boolean setTheme(String theme) {
        if (theme == null) return false;
        String norm = theme.trim().toLowerCase(Locale.US);
        if ("system".equals(norm)) {
            this.mode = ThemeColors.MODE_SYSTEM;
            ThemePrefs.save(appContext, this.mode);
            boolean dark = isDark();
            this.accent = dark ? ThemeColors.SKIN_DARK : ThemeColors.SKIN_LIGHT;
            ThemePrefs.saveAccent(appContext, this.accent);
            LauncherIconSwitcher.scheduleSwitch(dark);
            repaintActivity(dark, this.accent);
            return true;
        }
        if (!ThemeColors.isValidAccent(norm)) return false;
        return setAccent(norm);
    }

    public boolean setThemeByUser(String theme) {
        return setTheme(theme);
    }

    public void onVisualThemeChanged(final String visual) {
        if (visual == null) return;
        String norm = visual.trim().toLowerCase(Locale.US);
        if (ThemeColors.isValidAccent(norm)) {
            setAccent(norm);
        }
    }

    public String getTheme() {
        return isDark() ? ThemeColors.THEME_DARK : ThemeColors.THEME_LIGHT;
    }

    public boolean isDark() {
        return isDark(currentContext != null ? currentContext : appContext);
    }

    public boolean isDark(Context context) {
        if (ThemeColors.SKIN_NEON.equals(accent) || ThemeColors.SKIN_MINT.equals(accent)) {
            return true;
        }
        return ThemeResolver.isDark(mode, context);
    }

    public int getBackgroundColor() {
        return ThemeColors.splashBackgroundColor(isDark(), accent());
    }

    public String getBackgroundHex() {
        return ThemeColors.splashBackgroundHex(isDark(), accent());
    }

    public String getForegroundHex() {
        return ThemeColors.foregroundHex(isDark(), accent());
    }

    public String getAccentHex() {
        return ThemeColors.accentHex(isDark(), accent());
    }

    public String[] getAccentPaletteHex() {
        return ThemeColors.accentPaletteHex(isDark(), accent());
    }

    public String getAccentInkHex() {
        return ThemeColors.accentInkHex(isDark(), accent());
    }

    public int getSplashBackgroundColor() {
        return ThemeColors.splashBackgroundColor(isDark(), accent());
    }

    public String getSplashBackgroundHex() {
        return ThemeColors.splashBackgroundHex(isDark(), accent());
    }

    public boolean isLauncherDark() {
        return isDark();
    }

    public void applyLauncherIcon() {
        LauncherIconSwitcher.apply(currentContext != null ? currentContext : appContext, isLauncherDark());
    }

    private void repaintActivity(final boolean dark, final String skin) {
        final Activity activity = currentContext instanceof Activity
                ? (Activity) currentContext : null;
        if (activity != null) {
            MainThreadPost.post(new Runnable() {
                @Override
                public void run() {
                    ActivityPainter.apply(activity, dark, skin);
                }
            });
        }
    }
}
