package com.agy.theme;

import java.util.Locale;

/** Resolved colors and mode names. Three modes collapse to two real themes. */
public final class ThemeColors {

    public static final int MODE_SYSTEM = 0;
    public static final int MODE_DARK = 1;
    public static final int MODE_LIGHT = 2;

    public static final int COLOR_DARK = 0xFF0B1020;
    public static final int COLOR_LIGHT = 0xFFFFFFFF;

    public static final String THEME_DARK = "dark";
    public static final String THEME_LIGHT = "light";

    public static final String ACCENT_MIDNIGHT = "midnight";
    public static final String ACCENT_EMERALD = "emerald";
    public static final String ACCENT_AMBER = "amber";
    public static final String ACCENT_ROSE = "rose";

    public static final String BG_DARK_HEX = "#0b1020";
    public static final String BG_LIGHT_HEX = "#ffffff";
    public static final String FG_DARK_HEX = "#edf3ff";
    public static final String FG_LIGHT_HEX = "#101010";

    private ThemeColors() {
    }

    public static boolean isValidAccent(String accent) {
        if (accent == null) {
            return false;
        }
        String norm = accent.trim().toLowerCase(Locale.US);
        return ACCENT_MIDNIGHT.equals(norm)
                || ACCENT_EMERALD.equals(norm)
                || ACCENT_AMBER.equals(norm)
                || ACCENT_ROSE.equals(norm);
    }

    public static String normalizeAccent(String accent) {
        if (accent == null) {
            return ACCENT_MIDNIGHT;
        }
        String norm = accent.trim().toLowerCase(Locale.US);
        if (ACCENT_EMERALD.equals(norm)) {
            return ACCENT_EMERALD;
        }
        if (ACCENT_AMBER.equals(norm)) {
            return ACCENT_AMBER;
        }
        if (ACCENT_ROSE.equals(norm)) {
            return ACCENT_ROSE;
        }
        return ACCENT_MIDNIGHT;
    }

    public static int barColor(boolean dark, String accent) {
        String norm = normalizeAccent(accent);
        if (dark) {
            if (ACCENT_EMERALD.equals(norm)) {
                return 0xFF071411;
            }
            if (ACCENT_AMBER.equals(norm)) {
                return 0xFF151009;
            }
            if (ACCENT_ROSE.equals(norm)) {
                return 0xFF160C18;
            }
            return COLOR_DARK;
        }
        if (ACCENT_EMERALD.equals(norm)) {
            return 0xFFF4FBF8;
        }
        if (ACCENT_AMBER.equals(norm)) {
            return 0xFFFDF8F0;
        }
        if (ACCENT_ROSE.equals(norm)) {
            return 0xFFFDF5F9;
        }
        return COLOR_LIGHT;
    }

    public static int dividerColor(boolean dark, String accent) {
        String norm = normalizeAccent(accent);
        if (dark) {
            if (ACCENT_EMERALD.equals(norm)) {
                return 0x3334D399;
            }
            if (ACCENT_AMBER.equals(norm)) {
                return 0x33FBBF24;
            }
            if (ACCENT_ROSE.equals(norm)) {
                return 0x33F472B6;
            }
            return 0x337DA6FF;
        }
        if (ACCENT_EMERALD.equals(norm)) {
            return 0x24059669;
        }
        if (ACCENT_AMBER.equals(norm)) {
            return 0x24D97706;
        }
        if (ACCENT_ROSE.equals(norm)) {
            return 0x24DB2777;
        }
        return 0x1F0284C7;
    }
}
