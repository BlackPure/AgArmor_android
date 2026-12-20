package com.agy.ui.lifecycle;

import android.app.Activity;
import android.view.View;

import com.agy.theme.ThemeColors;
import com.agy.theme.ThemeManager;
import com.agy.ui.splash.SplashController;
import com.agy.ui.webview.WebViewHost;

/** Re-applies the resolved theme to the activity, splash and host WebView. */
public final class ThemeRefresher {

    private ThemeRefresher() {
    }

    public static void refresh(Activity activity, ThemeManager theme, View rootLayout,
                               SplashController splash, WebViewHost host) {
        if (theme != null) {
            theme.updateContext(activity);
            theme.applyToActivity(activity);
        }
        if (rootLayout != null) {
            rootLayout.setBackgroundColor(
                    theme != null ? theme.getSplashBackgroundColor() : ThemeColors.COLOR_DARK);
        }
        if (splash != null) {
            splash.refresh();
        }
        if (host != null && theme != null) {
            theme.applyToWebView(host.getWebView());
        }
    }
}
