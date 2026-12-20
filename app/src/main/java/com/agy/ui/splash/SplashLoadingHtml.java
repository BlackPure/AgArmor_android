package com.agy.ui.splash;

import android.webkit.WebView;

import com.agy.theme.ThemeColors;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * The authentic Antigravity loading dots (three 3px dots, 2px gap, vertical
 * bounce, 1.6s ease-in-out, delays 0/120/240ms). Colors are pre-resolved for
 * the current mode and accent; no prefers-color-scheme media query (WebView
 * would resolve that from the system scheme and override an in-app choice).
 */
public final class SplashLoadingHtml {

    private static final Pattern HEX_COLOR = Pattern.compile("^#[0-9a-fA-F]{6}$");

    private SplashLoadingHtml() {
    }

    public static String getLoadingHtml(String foregroundColor, String backgroundColor) {
        String safeBg = sanitizeHex(backgroundColor, ThemeColors.BG_DARK_HEX);
        boolean dark = isDarkHex(safeBg);
        return getLoadingHtml(foregroundColor, safeBg,
                ThemeColors.accentPaletteHex(dark, ThemeColors.ACCENT_MIDNIGHT));
    }

    public static String getLoadingHtml(String foregroundColor, String backgroundColor,
                                        String[] dotColors) {
        String safeBg = sanitizeHex(backgroundColor, ThemeColors.BG_DARK_HEX);
        boolean dark = isDarkHex(safeBg);
        String safeFg = sanitizeHex(foregroundColor,
                dark ? ThemeColors.FG_DARK_HEX : ThemeColors.FG_LIGHT_HEX);
        String[] fallbackPalette = ThemeColors.accentPaletteHex(dark, ThemeColors.ACCENT_MIDNIGHT);
        String d1 = resolveDot(dotColors, 0, fallbackPalette[0]);
        String d2 = resolveDot(dotColors, 1, fallbackPalette[1]);
        String d3 = resolveDot(dotColors, 2, fallbackPalette[2]);
        String halo = hexToRgba(d1, dark ? "0.11" : "0.07");
        String dotOpacity = dark ? "0.85" : "0.78";

        return "<!DOCTYPE html>\n"
                + "<html>\n"
                + "<head>\n"
                + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n"
                + "<style>\n"
                + "  :root {\n"
                + "    --bg: " + safeBg + ";\n"
                + "    --fg: " + safeFg + ";\n"
                + "    --d1: " + d1 + ";\n"
                + "    --d2: " + d2 + ";\n"
                + "    --d3: " + d3 + ";\n"
                + "    --halo: " + halo + ";\n"
                + "  }\n"
                + "  html, body {\n"
                + "    margin: 0;\n"
                + "    padding: 0;\n"
                + "    height: 100%;\n"
                + "    width: 100%;\n"
                + "    background: radial-gradient(circle at 50% 50%, var(--halo) 0%, transparent 48%), var(--bg);\n"
                + "    color: var(--fg);\n"
                + "    display: flex;\n"
                + "    align-items: center;\n"
                + "    justify-content: center;\n"
                + "    overflow: hidden;\n"
                + "    -webkit-user-select: none;\n"
                + "  }\n"
                + "  @keyframes dot-bounce {\n"
                + "    0%, 100% { transform: translateY(0); }\n"
                + "    15% { transform: translateY(-2px); }\n"
                + "    30% { transform: translateY(0); }\n"
                + "  }\n"
                + "  .dots {\n"
                + "    display: inline-flex;\n"
                + "    align-items: center;\n"
                + "    gap: 2px;\n"
                + "    height: 16px;\n"
                + "    padding: 0 4px;\n"
                + "    opacity: " + dotOpacity + ";\n"
                + "  }\n"
                + "  .animate-dot-bounce {\n"
                + "    display: inline-block;\n"
                + "    width: 3px;\n"
                + "    height: 3px;\n"
                + "    border-radius: 50%;\n"
                + "    animation: dot-bounce 1.6s ease-in-out infinite;\n"
                + "  }\n"
                + "  .dot-1 { background-color: var(--d1); box-shadow: 0 0 6px var(--d1); }\n"
                + "  .dot-2 { background-color: var(--d2); box-shadow: 0 0 6px var(--d2); }\n"
                + "  .dot-3 { background-color: var(--d3); box-shadow: 0 0 6px var(--d3); }\n"
                + "  @media (prefers-reduced-motion: reduce) {\n"
                + "    .animate-dot-bounce {\n"
                + "      animation: none;\n"
                + "      transform: none;\n"
                + "    }\n"
                + "  }\n"
                + "</style>\n"
                + "</head>\n"
                + "<body>\n"
                + "  <span class=\"dots\" aria-label=\"Loading\">\n"
                + "    <span class=\"animate-dot-bounce dot-1\" style=\"animation-delay:0ms;\"></span>\n"
                + "    <span class=\"animate-dot-bounce dot-2\" style=\"animation-delay:120ms;\"></span>\n"
                + "    <span class=\"animate-dot-bounce dot-3\" style=\"animation-delay:240ms;\"></span>\n"
                + "  </span>\n"
                + "</body>\n"
                + "</html>\n";
    }

    public static void load(WebView splashView, String foregroundColor, String backgroundColor) {
        if (splashView == null) {
            return;
        }
        splashView.loadDataWithBaseURL(null, getLoadingHtml(foregroundColor, backgroundColor),
                "text/html", "utf-8", null);
    }

    public static void load(WebView splashView, String foregroundColor, String backgroundColor,
                            String[] dotColors) {
        if (splashView == null) {
            return;
        }
        splashView.loadDataWithBaseURL(null,
                getLoadingHtml(foregroundColor, backgroundColor, dotColors),
                "text/html", "utf-8", null);
    }

    private static String resolveDot(String[] dotColors, int index, String fallback) {
        if (dotColors == null || index < 0 || index >= dotColors.length) {
            return fallback;
        }
        return sanitizeHex(dotColors[index], fallback);
    }

    private static String sanitizeHex(String value, String fallback) {
        if (value == null) {
            return fallback;
        }
        String trimmed = value.trim();
        if (!HEX_COLOR.matcher(trimmed).matches()) {
            return fallback;
        }
        return trimmed.toLowerCase(Locale.US);
    }

    private static boolean isDarkHex(String hex) {
        int r = Integer.parseInt(hex.substring(1, 3), 16);
        int g = Integer.parseInt(hex.substring(3, 5), 16);
        int b = Integer.parseInt(hex.substring(5, 7), 16);
        return (r * 299 + g * 587 + b * 114) < 128000;
    }

    private static String hexToRgba(String hex, String alpha) {
        int r = Integer.parseInt(hex.substring(1, 3), 16);
        int g = Integer.parseInt(hex.substring(3, 5), 16);
        int b = Integer.parseInt(hex.substring(5, 7), 16);
        return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
    }
}
