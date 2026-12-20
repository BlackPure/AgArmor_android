package com.agy.ui.lifecycle;

import android.webkit.ValueCallback;
import android.webkit.WebView;

import java.util.concurrent.atomic.AtomicBoolean;

/** Back handling: dismiss active overlays/gestures before walking WebView history or finishing. */
public final class BackNavigator {

    private static final long PROBE_TIMEOUT_MS = 350L;
    private static final AtomicBoolean IN_FLIGHT = new AtomicBoolean(false);

    private static final String BACK_PROBE_JS =
            "(function(){try{"
            + "if(typeof window.__agBackHandler==='function'){return window.__agBackHandler();}"
            + "var h=function(){try{if(window.__agHaptics&&typeof window.__agHaptics.trigger==='function'){window.__agHaptics.trigger('tick');}}catch(_){}};"
            + "if(window.__agMediaLightbox&&typeof window.__agMediaLightbox.isOpen==='function'&&window.__agMediaLightbox.isOpen()){"
            + "if(typeof window.__agMediaLightbox.close==='function'){window.__agMediaLightbox.close();}h();return 'lightbox';}"
            + "if(window.__agControlSheet&&typeof window.__agControlSheet.isOpen==='function'&&window.__agControlSheet.isOpen()){"
            + "if(typeof window.__agControlSheet.close==='function'){window.__agControlSheet.close();}h();return 'sheet';}"
            + "if(window.__agChatSearch&&typeof window.__agChatSearch.isOpen==='function'&&window.__agChatSearch.isOpen()){"
            + "if(typeof window.__agChatSearch.close==='function'){window.__agChatSearch.close();}h();return 'search';}"
            + "if(window.__agSwipeNav&&typeof window.__agSwipeNav.cancelGesture==='function'&&window.__agSwipeNav.cancelGesture()){"
            + "return 'gesture';}"
            + "}catch(_){}return 'none';})()";

    private BackNavigator() {
    }

    /** Returns true when the WebView consumed the back press. */
    public static boolean handle(WebView webView) {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return true;
        }
        return false;
    }

    /**
     * Async Back router: probes active JS overlays/gestures in z-index priority order
     * before falling back to WebView history or the activity fallback runnable.
     */
    public static void handle(final WebView webView, final Runnable fallback) {
        if (webView == null) {
            if (fallback != null) {
                fallback.run();
            }
            return;
        }
        if (!IN_FLIGHT.compareAndSet(false, true)) {
            return;
        }
        final AtomicBoolean settled = new AtomicBoolean(false);
        final Runnable timeout = new Runnable() {
            @Override
            public void run() {
                if (settled.compareAndSet(false, true)) {
                    IN_FLIGHT.set(false);
                }
            }
        };
        try {
            webView.postDelayed(timeout, PROBE_TIMEOUT_MS);
            webView.evaluateJavascript(BACK_PROBE_JS, new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (!settled.compareAndSet(false, true)) {
                        return;
                    }
                    try {
                        webView.removeCallbacks(timeout);
                    } catch (Throwable ignored) {
                    }
                    IN_FLIGHT.set(false);
                    if (!isConsumedResult(value)) {
                        fallbackNavigate(webView, fallback);
                    }
                }
            });
        } catch (Throwable t) {
            if (settled.compareAndSet(false, true)) {
                try {
                    webView.removeCallbacks(timeout);
                } catch (Throwable ignored) {
                }
                IN_FLIGHT.set(false);
                fallbackNavigate(webView, fallback);
            }
        }
    }

    private static boolean isConsumedResult(String value) {
        if (value == null) {
            return false;
        }
        String trimmed = value.trim();
        if (trimmed.length() >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) {
            trimmed = trimmed.substring(1, trimmed.length() - 1);
        }
        return "lightbox".equals(trimmed)
                || "sheet".equals(trimmed)
                || "search".equals(trimmed)
                || "gesture".equals(trimmed);
    }

    private static void fallbackNavigate(WebView webView, Runnable fallback) {
        try {
            if (handle(webView)) {
                return;
            }
        } catch (Throwable ignored) {
        }
        if (fallback != null) {
            fallback.run();
        }
    }
}
