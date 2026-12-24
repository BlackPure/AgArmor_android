package com.agy.theme;

import android.content.Context;
import android.content.res.Configuration;

/** Resolves MODE_SYSTEM / MODE_DARK / MODE_LIGHT to an effective boolean dark flag. */
public final class ThemeResolver {

    private ThemeResolver() {
    }

    public static boolean isDark(int mode, Context context) {
        if (mode == ThemeColors.MODE_DARK) return true;
        if (mode == ThemeColors.MODE_LIGHT) return false;
        if (context != null && context.getResources() != null && context.getResources().getConfiguration() != null) {
            int uiMode = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            return uiMode == Configuration.UI_MODE_NIGHT_YES;
        }
        return true;
    }
}
