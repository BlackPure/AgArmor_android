package com.agy.theme;

import android.app.Activity;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

/** Paints the activity window (bars, background, system-ui flags). */
public final class ActivityPainter {

    private ActivityPainter() {
    }

    public static void apply(Activity activity, boolean dark) {
        apply(activity, dark, ThemeColors.ACCENT_MIDNIGHT);
    }

    public static void apply(Activity activity, boolean dark, String accent) {
        if (activity == null
                || activity.isFinishing()
                || (Build.VERSION.SDK_INT >= 17 && activity.isDestroyed())) {
            return;
        }
        Window window = activity.getWindow();
        if (window == null) {
            return;
        }
        int barBg = ThemeColors.barColor(dark, accent);
        int baseBg = dark ? ThemeColors.COLOR_DARK : ThemeColors.COLOR_LIGHT;
        int divider = ThemeColors.dividerColor(dark, accent);

        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        try {
            if (window.getStatusBarColor() != barBg) {
                window.setStatusBarColor(barBg);
            }
            if (window.getNavigationBarColor() != barBg) {
                window.setNavigationBarColor(barBg);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    && window.getNavigationBarDividerColor() != divider) {
                window.setNavigationBarDividerColor(divider);
            }
        } catch (Throwable ignored) {
            // Avoid crashing if a device OEM restricts bar/divider styling.
        }

        View decor = window.getDecorView();
        if (decor == null) {
            return;
        }
        // Window background comes from a day/night resource (system-resolved);
        // override it only when needed so forced modes never flash.
        Drawable currentBg = decor.getBackground();
        boolean needsBaseBg = !(currentBg instanceof ColorDrawable)
                || ((ColorDrawable) currentBg).getColor() != baseBg;
        if (needsBaseBg) {
            window.setBackgroundDrawable(new ColorDrawable(baseBg));
            decor.setBackgroundColor(baseBg);
        }

        int flags = decor.getSystemUiVisibility();
        int newFlags = flags;
        if (dark) {
            newFlags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                newFlags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
        } else {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                newFlags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                newFlags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
        }
        if (newFlags != flags) {
            decor.setSystemUiVisibility(newFlags);
        }
    }
}
