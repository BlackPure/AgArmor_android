package com.agy.theme;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Unified 4-theme flat 1px outline palette mirroring desktop AgArmor v2.4.4 (bf7bed0, badge.mjs v34):
 * - mint:  Matte Dark Mint   (bg #16191E, shell #111317, card #1E2228, outline #CDE8D7, scheme dark)
 * - neon:  Midnight Aurora   (bg #0B1020, shell #080C18, card #141E36, outline #86A6E8, scheme dark)
 * - light: Ink-on-Paper      (bg #F7F7F4, shell #EFECE5, card #FFFFFF, outline #2A3038, scheme light)
 * - dark:  Obsidian Graphite (bg #121417, shell #0D0F12, card #1B1F24, outline #E8E6DF, scheme dark) [default]
 */
public final class ThemeColors {

    public static final int MODE_SYSTEM = 0;
    public static final int MODE_DARK = 1;
    public static final int MODE_LIGHT = 2;

    public static final String SKIN_LIGHT = "light";
    public static final String SKIN_DARK = "dark";
    public static final String SKIN_NEON = "neon";
    public static final String SKIN_MINT = "mint";

    public static final int COLOR_LIGHT = 0xFFF7F7F4;
    public static final int COLOR_SHELL_LIGHT = 0xFFEFECE5;
    public static final int COLOR_CARD_LIGHT = 0xFFFFFFFF;

    public static final int COLOR_DARK = 0xFF121417;
    public static final int COLOR_SHELL_DARK = 0xFF0D0F12;
    public static final int COLOR_CARD_DARK = 0xFF1B1F24;

    public static final int COLOR_NEON = 0xFF0B1020;
    public static final int COLOR_SHELL_NEON = 0xFF080C18;
    public static final int COLOR_CARD_NEON = 0xFF141E36;

    public static final int COLOR_MINT = 0xFF16191E;
    public static final int COLOR_SHELL_MINT = 0xFF111317;
    public static final int COLOR_CARD_MINT = 0xFF1E2228;

    public static final String THEME_DARK = "dark";
    public static final String THEME_LIGHT = "light";

    // Legacy preset names preserved for compile/storage compatibility
    public static final String ACCENT_MIDNIGHT = "midnight";
    public static final String ACCENT_EMERALD = "emerald";
    public static final String ACCENT_AMBER = "amber";
    public static final String ACCENT_ROSE = "rose";

    public static final String BG_LIGHT_HEX = "#f7f7f4";
    public static final String BG_DARK_HEX = "#121417";
    public static final String BG_NEON_HEX = "#0b1020";
    public static final String BG_MINT_HEX = "#16191e";

    public static final String FG_LIGHT_HEX = "#171715";
    public static final String FG_DARK_HEX = "#f2f4f7";
    public static final String FG_NEON_HEX = "#f2f6ff";
    public static final String FG_MINT_HEX = "#f2f4f7";

    public static final String ACCENT_LIGHT_HEX = "#22272e";
    public static final String ACCENT_DARK_HEX = "#e8e6df";
    public static final String ACCENT_NEON_HEX = "#93b7ff";
    public static final String ACCENT_MINT_HEX = "#cde8d7";

    public static final String ACCENT_INK_LIGHT_HEX = "#ffffff";
    public static final String ACCENT_INK_HEX = "#121417";
    public static final String ACCENT_INK_NEON_HEX = "#090e1c";
    public static final String ACCENT_INK_MINT_HEX = "#16191e";

    // All 23 canonical & legacy MINT_BGS hexes from desktop bf7bed0 badge.mjs
    private static final Set<String> MINT_BGS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "#16191e", "#111317", "#1e2228", "#22272f", "#1c2128",
            "#c5e2d0", "#badac6", "#cde8d7", "#385b50", "#2d4a41", "#42695c",
            "#16261c", "#16241c", "#111d16", "#1f3327", "#111a17", "#0c1210",
            "#182320", "#e8f7ef", "#eaf5ef", "#d5efe2", "#f4fbf7", "#dcf1e6"
    )));

    private ThemeColors() {
    }

    public static boolean isLightThemeColor(String bg) {
        if (bg == null) return true;
        String raw = bg.trim();
        if (raw.startsWith("#")) raw = raw.substring(1);
        String hex = raw;
        if (raw.length() == 3 && isHexDigits(raw)) {
            hex = "" + raw.charAt(0) + raw.charAt(0)
                    + raw.charAt(1) + raw.charAt(1)
                    + raw.charAt(2) + raw.charAt(2);
        }
        if (hex.length() != 6 || !isHexDigits(hex)) return true;
        int r = Integer.parseInt(hex.substring(0, 2), 16);
        int g = Integer.parseInt(hex.substring(2, 4), 16);
        int b = Integer.parseInt(hex.substring(4, 6), 16);
        return (0.299 * r + 0.587 * g + 0.114 * b) >= 128.0;
    }

    public static boolean isLightColorInt(int argb) {
        int r = (argb >> 16) & 0xFF;
        int g = (argb >> 8) & 0xFF;
        int b = argb & 0xFF;
        return (0.299 * r + 0.587 * g + 0.114 * b) >= 128.0;
    }

    /** Theme family for a skin name, legacy preset name, or hex color: 'light' | 'dark' | 'neon' | 'mint'. */
    public static String themeKindOf(String bgOrSkin) {
        if (bgOrSkin == null) return SKIN_DARK;
        String raw = bgOrSkin.trim().toLowerCase(Locale.US);
        if (raw.isEmpty()) return SKIN_DARK;
        if (SKIN_LIGHT.equals(raw)) return SKIN_LIGHT;
        if (SKIN_DARK.equals(raw) || "graphite".equals(raw) || "obsidian".equals(raw)) return SKIN_DARK;
        if (SKIN_NEON.equals(raw) || ACCENT_MIDNIGHT.equals(raw) || "aurora".equals(raw)) return SKIN_NEON;
        if (SKIN_MINT.equals(raw) || ACCENT_EMERALD.equals(raw)) return SKIN_MINT;
        if (ACCENT_AMBER.equals(raw) || ACCENT_ROSE.equals(raw)) return SKIN_DARK;

        String hex = raw;
        if (raw.length() == 4 && raw.charAt(0) == '#' && isHexDigits(raw.substring(1))) {
            hex = "#" + raw.charAt(1) + raw.charAt(1)
                    + raw.charAt(2) + raw.charAt(2)
                    + raw.charAt(3) + raw.charAt(3);
        }
        if (MINT_BGS.contains(hex)) return SKIN_MINT;
        if ("#f7f7f4".equals(hex) || "#efece5".equals(hex)) return SKIN_LIGHT;
        if ("#121417".equals(hex) || "#0d0f12".equals(hex)) return SKIN_DARK;
        if ("#0b1020".equals(hex) || "#080c18".equals(hex)) return SKIN_NEON;
        if (hex.startsWith("#")) {
            return isLightThemeColor(hex) ? SKIN_LIGHT : SKIN_NEON;
        }
        return SKIN_DARK;
    }

    public static boolean isDarkSkin(String skin) {
        return !SKIN_LIGHT.equals(themeKindOf(skin));
    }

    public static boolean isValidAccent(String accent) {
        if (accent == null) return false;
        String norm = accent.trim().toLowerCase(Locale.US);
        return SKIN_LIGHT.equals(norm)
                || SKIN_DARK.equals(norm)
                || SKIN_NEON.equals(norm)
                || SKIN_MINT.equals(norm)
                || ACCENT_MIDNIGHT.equals(norm)
                || ACCENT_EMERALD.equals(norm)
                || ACCENT_AMBER.equals(norm)
                || ACCENT_ROSE.equals(norm)
                || "graphite".equals(norm)
                || norm.startsWith("#");
    }

    public static String normalizeAccent(String accent) {
        return themeKindOf(accent);
    }

    public static String resolveSkin(boolean dark, String accent) {
        if (accent != null && !accent.trim().isEmpty()) {
            String kind = themeKindOf(accent);
            if (SKIN_LIGHT.equals(kind)) return SKIN_LIGHT;
            if (SKIN_NEON.equals(kind)) return SKIN_NEON;
            if (SKIN_MINT.equals(kind)) return SKIN_MINT;
            if (SKIN_DARK.equals(kind)) return dark ? SKIN_DARK : SKIN_LIGHT;
        }
        return dark ? SKIN_DARK : SKIN_LIGHT;
    }

    public static int barColor(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return COLOR_SHELL_LIGHT;
        if (SKIN_NEON.equals(skin)) return COLOR_SHELL_NEON;
        if (SKIN_MINT.equals(skin)) return COLOR_SHELL_MINT;
        return COLOR_SHELL_DARK;
    }

    public static int cardColor(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return COLOR_CARD_LIGHT;
        if (SKIN_NEON.equals(skin)) return COLOR_CARD_NEON;
        if (SKIN_MINT.equals(skin)) return COLOR_CARD_MINT;
        return COLOR_CARD_DARK;
    }

    public static String cardHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return "#ffffff";
        if (SKIN_NEON.equals(skin)) return "#141e36";
        if (SKIN_MINT.equals(skin)) return "#1e2228";
        return "#1b1f24";
    }

    public static int dividerColor(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return 0x1A171715;
        if (SKIN_NEON.equals(skin)) return 0x2493B7FF;
        // Both mint and dark use pure neutral graphite borders (rgba(255,255,255,.08))
        return 0x14FFFFFF;
    }

    public static int accentColor(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return 0xFF22272E;
        if (SKIN_NEON.equals(skin)) return 0xFF93B7FF;
        if (SKIN_MINT.equals(skin)) return 0xFFCDE8D7;
        return 0xFFE8E6DF;
    }

    public static String accentHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return ACCENT_LIGHT_HEX;
        if (SKIN_NEON.equals(skin)) return ACCENT_NEON_HEX;
        if (SKIN_MINT.equals(skin)) return ACCENT_MINT_HEX;
        return ACCENT_DARK_HEX;
    }

    public static String accentInkHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return ACCENT_INK_LIGHT_HEX;
        if (SKIN_NEON.equals(skin)) return ACCENT_INK_NEON_HEX;
        if (SKIN_MINT.equals(skin)) return ACCENT_INK_MINT_HEX;
        return ACCENT_INK_HEX;
    }

    public static String outlineBorderHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return "#2a3038";
        if (SKIN_NEON.equals(skin)) return "#86a6e8";
        if (SKIN_MINT.equals(skin)) return "#cde8d7";
        return "#e8e6df";
    }

    public static String outlineHoverBgHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return "#f1f0ea";
        if (SKIN_NEON.equals(skin)) return "#1c2a4a";
        if (SKIN_MINT.equals(skin)) return "#252b33";
        return "#252b33";
    }

    public static String outlineHoverBorderHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return "#121417";
        if (SKIN_NEON.equals(skin)) return "#a2bff8";
        if (SKIN_MINT.equals(skin)) return "#e2f4e9";
        return "#f7f7f4";
    }

    public static String secondaryFgHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return "#171715";
        if (SKIN_NEON.equals(skin)) return "#ecf2ff";
        if (SKIN_MINT.equals(skin)) return "#edf1f5";
        return "#edf1f5";
    }

    public static String[] accentPaletteHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return new String[]{"#22272e", "#2a3038", "#121417"};
        if (SKIN_NEON.equals(skin)) return new String[]{"#93b7ff", "#a2bff8", "#86a6e8"};
        if (SKIN_MINT.equals(skin)) return new String[]{"#cde8d7", "#e2f4e9", "#b9dac5"};
        return new String[]{"#e8e6df", "#f7f7f4", "#d5d2c8"};
    }

    public static int splashBackgroundColor(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return COLOR_LIGHT;
        if (SKIN_NEON.equals(skin)) return COLOR_NEON;
        if (SKIN_MINT.equals(skin)) return COLOR_MINT;
        return COLOR_DARK;
    }

    public static String splashBackgroundHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return BG_LIGHT_HEX;
        if (SKIN_NEON.equals(skin)) return BG_NEON_HEX;
        if (SKIN_MINT.equals(skin)) return BG_MINT_HEX;
        return BG_DARK_HEX;
    }

    public static String foregroundHex(boolean dark, String accent) {
        String skin = resolveSkin(dark, accent);
        if (SKIN_LIGHT.equals(skin)) return FG_LIGHT_HEX;
        if (SKIN_NEON.equals(skin)) return FG_NEON_HEX;
        if (SKIN_MINT.equals(skin)) return FG_MINT_HEX;
        return FG_DARK_HEX;
    }

    private static boolean isHexDigits(String s) {
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            boolean ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
            if (!ok) return false;
        }
        return true;
    }
}
