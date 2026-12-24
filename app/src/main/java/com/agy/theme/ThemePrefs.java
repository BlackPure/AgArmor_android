package com.agy.theme;

import android.content.Context;
import android.content.SharedPreferences;

/** Persists theme mode and 4-skin selection (default: dark / Obsidian Graphite). */
public final class ThemePrefs {

    private static final String PREFS = "agy_prefs";
    private static final String KEY_MODE = "theme_mode_v3";
    private static final String KEY_SKIN = "aero_theme_skin_v4";

    private ThemePrefs() {
    }

    public static int load(Context appContext) {
        if (appContext == null) return ThemeColors.MODE_DARK;
        try {
            SharedPreferences sp = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            int mode = sp.getInt(KEY_MODE, ThemeColors.MODE_DARK);
            if (mode == ThemeColors.MODE_LIGHT || mode == ThemeColors.MODE_DARK || mode == ThemeColors.MODE_SYSTEM) {
                return mode;
            }
        } catch (Throwable ignored) {
        }
        return ThemeColors.MODE_DARK;
    }

    public static void save(Context appContext, int mode) {
        if (appContext == null) return;
        int safe = (mode == ThemeColors.MODE_LIGHT || mode == ThemeColors.MODE_SYSTEM)
                ? mode : ThemeColors.MODE_DARK;
        try {
            appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putInt(KEY_MODE, safe).apply();
        } catch (Throwable ignored) {
        }
    }

    public static String loadAccent(Context appContext) {
        if (appContext == null) return ThemeColors.SKIN_DARK;
        try {
            SharedPreferences sp = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String saved = sp.getString(KEY_SKIN, null);
            if (saved != null && !saved.trim().isEmpty()) {
                return ThemeColors.themeKindOf(saved);
            }
        } catch (Throwable ignored) {
        }
        return load(appContext) == ThemeColors.MODE_LIGHT ? ThemeColors.SKIN_LIGHT : ThemeColors.SKIN_DARK;
    }

    public static void saveAccent(Context appContext, String accent) {
        if (appContext == null) return;
        String skin = ThemeColors.themeKindOf(accent);
        try {
            appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString(KEY_SKIN, skin).apply();
        } catch (Throwable ignored) {
        }
    }
}
