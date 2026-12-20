package com.agy.ui.splash;

import android.app.Activity;
import android.content.Context;
import android.view.View;
import android.webkit.WebView;
import android.widget.FrameLayout;

import com.agy.theme.ThemeColors;
import com.agy.theme.ThemeManager;

/**
 * Owns the 3-dot splash WebView: shows the loading animation, transient
 * restart status, and fail-closed errors; dismisses it when the UI paints.
 */
public final class SplashController {

    public static final int MODE_LOADING = 0;
    public static final int MODE_TRANSIENT = 1;
    public static final int MODE_ERROR = 2;

    private final Context context;
    private final WebView view;
    private final ThemeManager theme;
    private final FrameLayout root;

    private SplashRetryListener retryListener;
    private boolean dismissed = false;
    private boolean fatalShown = false;
    private int mode = MODE_LOADING;
    private String lastKey = null;

    public SplashController(Context context, ThemeManager theme, FrameLayout root) {
        this.context = context;
        this.theme = theme;
        this.root = root;
        this.view = new WebView(context);
        this.view.setBackgroundColor(safeSplashBg());
        android.webkit.WebSettings settings = this.view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
    }

    public WebView view() {
        return view;
    }

    public int mode() {
        return mode;
    }

    public boolean isFatalShown() {
        return fatalShown;
    }

    public void setRetryListener(SplashRetryListener listener) {
        this.retryListener = listener;
        SplashRetryBridge.bind(view, context, listener);
    }

    /** First render of the loading splash (before any show* call). */
    public void loadInitial() {
        mode = MODE_LOADING;
        view.setBackgroundColor(safeSplashBg());
        lastKey = currentKey();
        SplashLoadingHtml.load(view, foreground(), background(), accentPalette());
    }

    /** Show the animated loading splash again (startup or post-restart ready). */
    public void showLoading() {
        setVisible();
        String key = currentKey();
        if (mode != MODE_LOADING || !key.equals(lastKey)) {
            mode = MODE_LOADING;
            lastKey = key;
            SplashLoadingHtml.load(view, foreground(), background(), accentPalette());
        }
    }

    /** Non-fatal status (auto-restart running): overlay without a Retry button. */
    public void showTransient(String message) {
        if (fatalShown) {
            return;
        }
        setVisible();
        String key = currentKey();
        if (mode != MODE_TRANSIENT || !key.equals(lastKey)) {
            mode = MODE_TRANSIENT;
            lastKey = key;
            SplashOverlayHtml.show(view, "Restarting Antigravity", message,
                    foreground(), background(), false, accentHex(), accentInkHex());
        }
    }

    /** Fail-closed startup failure: readable message with a Retry action. */
    public void showFatalError(String message) {
        if (fatalShown) {
            return;
        }
        fatalShown = true;
        mode = MODE_ERROR;
        lastKey = currentKey();
        setVisible();
        SplashRetryBridge.bind(view, context, retryListener);
        SplashOverlayHtml.show(view, "Antigravity failed to start", message,
                foreground(), background(), retryListener != null, accentHex(), accentInkHex());
    }

    /** Called when a fresh ready generation begins; errors can be shown again. */
    public void clearFatal() {
        fatalShown = false;
    }

    public void setVisible() {
        dismissed = false;
        view.setBackgroundColor(safeSplashBg());
        view.setAlpha(1f);
        if (view.getVisibility() != View.VISIBLE) {
            view.setVisibility(View.VISIBLE);
        }
        if (root != null) {
            root.bringChildToFront(view);
        }
    }

    /** Idempotent; called by AndroidBridge.onUiReady() on the main thread. */
    public void dismiss() {
        if (dismissed) {
            return;
        }
        dismissed = true;
        view.animate()
                .alpha(0f)
                .setDuration(280)
                .withEndAction(new Runnable() {
                    @Override
                    public void run() {
                        view.setVisibility(View.GONE);
                        try {
                            view.stopLoading();
                            view.loadUrl("about:blank");
                        } catch (Exception ignored) {
                        }
                    }
                })
                .start();
    }

    /** Re-render the splash after a theme/configuration change. */
    public void refresh() {
        view.setBackgroundColor(safeSplashBg());
        String key = currentKey();
        if (mode == MODE_LOADING && !dismissed && !key.equals(lastKey)) {
            lastKey = key;
            SplashLoadingHtml.load(view, foreground(), background(), accentPalette());
        }
    }

    /** API31+: cross-fade the system splash into this overlay. */
    public void installExitAnimation(Activity activity) {
        SplashExitInstaller.install(activity, view);
    }

    private int safeSplashBg() {
        return theme != null ? theme.getSplashBackgroundColor() : ThemeColors.COLOR_DARK;
    }

    private String currentKey() {
        if (theme == null) {
            return "true:" + ThemeColors.ACCENT_MIDNIGHT;
        }
        return theme.isDark() + ":" + theme.getAccent();
    }

    private String foreground() {
        return theme != null ? theme.getForegroundHex() : ThemeColors.FG_DARK_HEX;
    }

    private String background() {
        return theme != null ? theme.getSplashBackgroundHex() : ThemeColors.BG_DARK_HEX;
    }

    private String[] accentPalette() {
        return theme != null
                ? theme.getAccentPaletteHex()
                : ThemeColors.accentPaletteHex(true, ThemeColors.ACCENT_MIDNIGHT);
    }

    private String accentHex() {
        return theme != null
                ? theme.getAccentHex()
                : ThemeColors.accentHex(true, ThemeColors.ACCENT_MIDNIGHT);
    }

    private String accentInkHex() {
        return theme != null
                ? theme.getAccentInkHex()
                : ThemeColors.accentInkHex(true, ThemeColors.ACCENT_MIDNIGHT);
    }
}
