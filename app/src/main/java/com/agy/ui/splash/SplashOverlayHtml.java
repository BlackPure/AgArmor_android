package com.agy.ui.splash;

import android.webkit.WebView;

import com.agy.theme.ThemeColors;

import java.util.Locale;
import java.util.regex.Pattern;

/** Renders status/failure overlays whose Retry button calls window.SplashRetry. */
public final class SplashOverlayHtml {

    private static final Pattern HEX_COLOR = Pattern.compile("^#[0-9a-fA-F]{6}$");

    private SplashOverlayHtml() {
    }

    /** Transient status (e.g. auto-restart in progress): message, optional Retry. */
    public static void show(WebView splashView, String title, String message,
                            String foregroundColor, String backgroundColor, boolean retryable) {
        String safeBg = sanitizeHex(backgroundColor, ThemeColors.BG_DARK_HEX);
        boolean dark = isDarkHex(safeBg);
        show(splashView, title, message, foregroundColor, safeBg, retryable,
                ThemeColors.accentHex(dark, ThemeColors.ACCENT_MIDNIGHT),
                ThemeColors.accentInkHex(dark, ThemeColors.ACCENT_MIDNIGHT));
    }

    public static void show(WebView splashView, String title, String message,
                            String foregroundColor, String backgroundColor, boolean retryable,
                            String accentHex, String accentInkHex) {
        if (splashView == null) {
            return;
        }
        splashView.loadDataWithBaseURL("https://app.antigravity.local/",
                getOverlayHtml(title, message, foregroundColor, backgroundColor, retryable,
                        accentHex, accentInkHex),
                "text/html", "utf-8", null);
    }

    public static String getOverlayHtml(String title, String message,
                                        String foregroundColor, String backgroundColor,
                                        boolean retryable) {
        String safeBg = sanitizeHex(backgroundColor, ThemeColors.BG_DARK_HEX);
        boolean dark = isDarkHex(safeBg);
        return getOverlayHtml(title, message, foregroundColor, safeBg, retryable,
                ThemeColors.accentHex(dark, ThemeColors.ACCENT_MIDNIGHT),
                ThemeColors.accentInkHex(dark, ThemeColors.ACCENT_MIDNIGHT));
    }

    public static String getOverlayHtml(String title, String message,
                                        String foregroundColor, String backgroundColor,
                                        boolean retryable,
                                        String accentHex, String accentInkHex) {
        String safeBg = sanitizeHex(backgroundColor, ThemeColors.BG_DARK_HEX);
        boolean dark = isDarkHex(safeBg);
        String safeFg = sanitizeHex(foregroundColor,
                dark ? ThemeColors.FG_DARK_HEX : ThemeColors.FG_LIGHT_HEX);
        String safeAccent = sanitizeHex(accentHex,
                ThemeColors.accentHex(dark, ThemeColors.ACCENT_MIDNIGHT));
        String safeInk = sanitizeHex(accentInkHex,
                ThemeColors.accentInkHex(dark, ThemeColors.ACCENT_MIDNIGHT));

        String retryBg = dark ? safeAccent : safeInk;
        String retryFg = dark ? safeInk : "#ffffff";
        String halo = hexToRgba(safeAccent, dark ? "0.12" : "0.07");
        String secBorder = hexToRgba(safeAccent, dark ? "0.38" : "0.34");
        String secBg = hexToRgba(safeAccent, dark ? "0.10" : "0.06");
        String focusRing = dark ? safeAccent : safeInk;

        String safeTitle = escape(title == null ? "Antigravity" : title);
        String safe = escape(message == null ? "unknown error" : message);
        String button = retryable
                ? "  <div class=\"btn-group\">\n"
                + "    <button class=\"btn retry\" onclick=\"agyRetry()\">Retry</button>\n"
                + "    <button class=\"btn sec\" onclick=\"agyCopyLogs()\">Copy Logs</button>\n"
                + "    <button class=\"btn sec\" onclick=\"agySaveLogs()\">Save Logs</button>\n"
                + "  </div>\n"
                : "";
        return "<!DOCTYPE html>\n"
                + "<html>\n"
                + "<head>\n"
                + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n"
                + "<style>\n"
                + "  body {\n"
                + "    margin: 0;\n"
                + "    padding: 24px;\n"
                + "    box-sizing: border-box;\n"
                + "    background: radial-gradient(circle at 50% 35%, " + halo + " 0%, transparent 55%), " + safeBg + ";\n"
                + "    color: " + safeFg + ";\n"
                + "    font-family: system-ui, -apple-system, sans-serif;\n"
                + "    display: flex;\n"
                + "    flex-direction: column;\n"
                + "    align-items: center;\n"
                + "    justify-content: center;\n"
                + "    height: 100vh;\n"
                + "    text-align: center;\n"
                + "  }\n"
                + "  .title { font-size: 15px; font-weight: 600; margin-bottom: 10px; }\n"
                + "  .msg {\n"
                + "    font-size: 12px;\n"
                + "    opacity: 0.78;\n"
                + "    word-break: break-word;\n"
                + "    max-width: 90vw;\n"
                + "    white-space: pre-wrap;\n"
                + "  }\n"
                + "  .btn-group {\n"
                + "    display: flex;\n"
                + "    flex-wrap: wrap;\n"
                + "    gap: 10px;\n"
                + "    justify-content: center;\n"
                + "    align-items: center;\n"
                + "    margin-top: 20px;\n"
                + "  }\n"
                + "  .btn {\n"
                + "    padding: 9px 18px;\n"
                + "    font-size: 13px;\n"
                + "    font-weight: 600;\n"
                + "    border-radius: 8px;\n"
                + "    cursor: pointer;\n"
                + "    box-sizing: border-box;\n"
                + "    font-family: inherit;\n"
                + "    transition: opacity 140ms ease, transform 120ms ease;\n"
                + "  }\n"
                + "  .btn:focus-visible {\n"
                + "    outline: 2px solid " + focusRing + ";\n"
                + "    outline-offset: 2px;\n"
                + "  }\n"
                + "  .retry {\n"
                + "    color: " + retryFg + ";\n"
                + "    background: " + retryBg + ";\n"
                + "    border: none;\n"
                + "  }\n"
                + "  .sec {\n"
                + "    color: " + safeFg + ";\n"
                + "    background: " + secBg + ";\n"
                + "    border: 1px solid " + secBorder + ";\n"
                + "    font-weight: 500;\n"
                + "  }\n"
                + "  @media (prefers-reduced-motion: reduce) {\n"
                + "    .btn {\n"
                + "      transition: none;\n"
                + "    }\n"
                + "  }\n"
                + "</style>\n"
                + "</head>\n"
                + "<body>\n"
                + "  <div class=\"title\">" + safeTitle + "</div>\n"
                + "  <div class=\"msg\">" + safe + "</div>\n"
                + button
                + "  <script>\n"
                + "    function agyRetry() {\n"
                + "      if (window.SplashRetry && window.SplashRetry.retry) {\n"
                + "        window.SplashRetry.retry();\n"
                + "      }\n"
                + "    }\n"
                + "    function agyCopyLogs() {\n"
                + "      if (window.SplashRetry && window.SplashRetry.copyLogs) {\n"
                + "        window.SplashRetry.copyLogs();\n"
                + "      }\n"
                + "    }\n"
                + "    function agySaveLogs() {\n"
                + "      if (window.SplashRetry && window.SplashRetry.saveLogs) {\n"
                + "        window.SplashRetry.saveLogs();\n"
                + "      }\n"
                + "    }\n"
                + "  </script>\n"
                + "</body>\n"
                + "</html>\n";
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

    private static String escape(String value) {
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
