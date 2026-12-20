package com.agy.theme;

import android.content.Context;
import android.content.SharedPreferences;

/** Persists the user's theme mode. */
public final class ThemePrefs {

    private static final String PREFS = "agy_prefs";
    private static final String KEY_MODE = "theme_mode_v3";
    private static final String KEY_ACCENT = "aero_accent_preset_v1";

    private ThemePrefs() {
    }

    public static int load(Context appContext) {
        return appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getInt(KEY_MODE, ThemeColors.MODE_SYSTEM);
    }

    public static void save(Context appContext, int mode) {
        appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putInt(KEY_MODE, mode).apply();
    }

    public static String loadAccent(Context appContext) {
        if (appContext == null) {
            return ThemeColors.ACCENT_MIDNIGHT;
        }
        String saved = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(KEY_ACCENT, ThemeColors.ACCENT_MIDNIGHT);
        return ThemeColors.normalizeAccent(saved);
    }

    public static void saveAccent(Context appContext, String accent) {
        if (appContext == null) {
            return;
        }
        String normalized = ThemeColors.normalizeAccent(accent);
        appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_ACCENT, normalized).apply();
    }
}
