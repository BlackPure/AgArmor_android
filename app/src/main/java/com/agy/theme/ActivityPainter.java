package com.agy.theme;

import android.app.Activity;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

/** Paints the activity window bars and background for all 4 calibrated AgArmor skins. */
public final class ActivityPainter {

    private ActivityPainter() {
    }

    public static void apply(Activity activity, boolean dark) {
        apply(activity, dark, dark ? ThemeColors.SKIN_DARK : ThemeColors.SKIN_LIGHT);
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
        String skin = ThemeColors.resolveSkin(dark, accent);
        int barBg = ThemeColors.barColor(dark, skin);
        int baseBg = ThemeColors.splashBackgroundColor(dark, skin);
        int divider = ThemeColors.dividerColor(dark, skin);
        boolean lightBars = ThemeColors.isLightColorInt(barBg);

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
        }

        View decor = window.getDecorView();
        if (decor == null) {
            return;
        }
        Drawable currentBg = decor.getBackground();
        boolean needsBaseBg = !(currentBg instanceof ColorDrawable)
                || ((ColorDrawable) currentBg).getColor() != baseBg;
        if (needsBaseBg) {
            window.setBackgroundDrawable(new ColorDrawable(baseBg));
            decor.setBackgroundColor(baseBg);
        }

        int flags = decor.getSystemUiVisibility();
        int newFlags = flags;
        if (lightBars) {
            newFlags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                newFlags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
        } else {
            newFlags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                newFlags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
        }
        if (newFlags != flags) {
            decor.setSystemUiVisibility(newFlags);
        }
    }
}
