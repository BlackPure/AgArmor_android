package com.agy.bridge;

import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;

import com.agy.runtime.RuntimeManager;
import com.agy.shell.ShizukuBridge;
import com.agy.theme.ThemeManager;
import com.agy.ui.MainActivity;

import java.lang.ref.WeakReference;
import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Locale;

/**
 * Minimal, low-privilege JavaScript bridge for the app UI. It is visible to
 * embedded frames, so shell, notification, and arbitrary URL capabilities must
 * not be exposed here. Native-only getters below are intentionally unannotated.
 */
public final class AndroidBridge {

    private static final long HAPTIC_COOLDOWN_MS = 45L;
    private static final long[] HAPTIC_SUCCESS_TIMINGS = new long[] {0L, 12L, 48L, 18L};
    private static final int[] HAPTIC_SUCCESS_AMPS = new int[] {0, 110, 0, 170};
    private static final long[] HAPTIC_ERROR_TIMINGS = new long[] {0L, 22L, 40L, 22L, 40L, 16L};
    private static final int[] HAPTIC_ERROR_AMPS = new int[] {0, 180, 0, 180, 0, 120};

    private final Context appContext;
    private final UiBridge ui = new UiBridge();
    private final ThemeBridge themeBridge;
    private final EngineBridge engine;
    private final EngineConfigJson config;
    private final String blobBridgeToken = createBlobBridgeToken();
    private final Object hapticLock = new Object();
    private volatile long lastHapticMs = 0L;
    private volatile WeakReference<MainActivity> activityRef;

    public AndroidBridge(Context context, RuntimeManager runtime,
                         ShizukuBridge shizuku, ThemeManager theme) {
        this.appContext = context.getApplicationContext();
        this.themeBridge = new ThemeBridge(theme);
        this.engine = new EngineBridge(runtime);
        this.config = new EngineConfigJson(this.appContext, runtime, engine, shizuku, themeBridge);
    }

    /** Host activity, used to dismiss the native splash once the UI has painted. */
    public void setActivity(MainActivity activity) {
        this.activityRef = activity != null ? new WeakReference<MainActivity>(activity) : null;
        ui.setActivity(activity);
    }

    @JavascriptInterface
    public void onUiReady(String token) {
        if (matchesNativeBridgeToken(token)) {
            ui.onUiReady();
        }
    }

    @JavascriptInterface
    public void openDirectoryPicker() {
        final MainActivity act = activityRef != null ? activityRef.get() : MainActivity.activeActivity;
        if (act != null) {
            act.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    act.launchDirectoryPicker();
                }
            });
        }
    }

    @JavascriptInterface
    public void onUiError(String token, final String errorMessage) {
        if (matchesNativeBridgeToken(token)) {
            ui.onUiError(errorMessage);
        }
    }

    @JavascriptInterface
    public boolean setTheme(String mode) {
        return themeBridge.setTheme(mode);
    }

    @JavascriptInterface
    public boolean setThemeByUser(final String mode) {
        return themeBridge.setThemeByUser(mode);
    }

    @JavascriptInterface
    public void onVisualThemeChanged(String visual) {
        themeBridge.onVisualThemeChanged(visual);
    }

    @JavascriptInterface
    public String getTheme() {
        return themeBridge.getTheme();
    }

    @JavascriptInterface
    public boolean setAccent(String preset) {
        return themeBridge.setAccent(preset);
    }

    @JavascriptInterface
    public String getAccent() {
        return themeBridge.getAccent();
    }

    @JavascriptInterface
    public boolean isDesktopMode() {
        return ui.isDesktopMode();
    }

    @JavascriptInterface
    public void setDesktopMode(boolean enabled) {
        ui.setDesktopMode(enabled);
    }

    /**
     * Low-privilege, allow-listed, rate-limited haptic feedback for UI interactions.
     * Safe for embedded frames: no shell, storage, or sensitive data exposure.
     */
    @JavascriptInterface
    public void haptic(String style) {
        final String normalized = normalizeHapticStyle(style);
        final long now = SystemClock.uptimeMillis();
        synchronized (hapticLock) {
            if (now - lastHapticMs < HAPTIC_COOLDOWN_MS) {
                return;
            }
            lastHapticMs = now;
        }
        final MainActivity act = activityRef != null ? activityRef.get() : MainActivity.activeActivity;
        if (act != null) {
            try {
                act.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (!performViewHaptic(act, normalized)) {
                            vibrateFallback(normalized);
                        }
                    }
                });
                return;
            } catch (Throwable ignored) {
                // Fall back to system vibrator if UI dispatch fails.
            }
        }
        vibrateFallback(normalized);
    }

    private static String normalizeHapticStyle(String style) {
        if (style == null) {
            return "light";
        }
        String s = style.trim().toLowerCase(Locale.US);
        if ("tick".equals(s) || "light".equals(s) || "medium".equals(s)
                || "success".equals(s) || "error".equals(s)) {
            return s;
        }
        return "light";
    }

    private static boolean performViewHaptic(MainActivity act, String style) {
        try {
            Window window = act.getWindow();
            View decor = window != null ? window.getDecorView() : null;
            if (decor == null) {
                return false;
            }
            if ("tick".equals(style)) {
                return decor.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
            }
            if ("light".equals(style)) {
                return decor.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                        || decor.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
            }
            if ("medium".equals(style)) {
                return decor.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
                        || decor.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
            }
            if ("success".equals(style)) {
                if (Build.VERSION.SDK_INT >= 30) {
                    return decor.performHapticFeedback(HapticFeedbackConstants.CONFIRM);
                }
                return false;
            }
            if ("error".equals(style)) {
                if (Build.VERSION.SDK_INT >= 30) {
                    return decor.performHapticFeedback(HapticFeedbackConstants.REJECT);
                }
                return false;
            }
        } catch (Throwable ignored) {
            return false;
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    private void vibrateFallback(String style) {
        try {
            if (appContext == null) {
                return;
            }
            Object service = appContext.getSystemService(Context.VIBRATOR_SERVICE);
            if (!(service instanceof Vibrator)) {
                return;
            }
            Vibrator vibrator = (Vibrator) service;
            if (!vibrator.hasVibrator()) {
                return;
            }
            if ("success".equals(style) || "error".equals(style)) {
                long[] timings = "success".equals(style) ? HAPTIC_SUCCESS_TIMINGS : HAPTIC_ERROR_TIMINGS;
                int[] amps = "success".equals(style) ? HAPTIC_SUCCESS_AMPS : HAPTIC_ERROR_AMPS;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    VibrationEffect effect = vibrator.hasAmplitudeControl()
                            ? VibrationEffect.createWaveform(timings, amps, -1)
                            : VibrationEffect.createWaveform(timings, -1);
                    vibrator.vibrate(effect);
                } else {
                    vibrator.vibrate(timings, -1);
                }
                return;
            }
            long ms;
            int amp;
            if ("tick".equals(style)) {
                ms = 8L;
                amp = 80;
            } else if ("medium".equals(style)) {
                ms = 24L;
                amp = 170;
            } else {
                ms = 14L;
                amp = 110;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                int resolvedAmp = vibrator.hasAmplitudeControl() ? amp : VibrationEffect.DEFAULT_AMPLITUDE;
                vibrator.vibrate(VibrationEffect.createOneShot(ms, resolvedAmp));
            } else {
                vibrator.vibrate(ms);
            }
        } catch (Throwable ignored) {
            // Never propagate vibrator/security errors to WebView JS.
        }
    }

    // Native-only helpers used while preparing the trusted app document.
    public boolean isEngineReady() {
        return engine.isReady();
    }

    public int getEnginePort() {
        return engine.getPort();
    }

    public String getEngineBaseUrl() {
        return engine.getBaseUrl();
    }

    public String getCsrfToken() {
        return engine.getCsrfToken();
    }

    public String getConfig() {
        return config.get();
    }

    /** Native-only token inserted into the trusted top-level document. */
    public String getBlobBridgeToken() {
        return blobBridgeToken;
    }

    /** Saves a downloaded blob only for scripts holding the top-level document token. */
    @JavascriptInterface
    public void saveBlob(String token, String base64Data, String filename, String mimeType) {
        if (!matchesNativeBridgeToken(token)) {
            return;
        }
        final MainActivity act = activityRef != null ? activityRef.get() : MainActivity.activeActivity;
        if (act != null) {
            com.agy.ui.download.FileDownloader.handleBlobData(
                    act, base64Data, filename, mimeType);
        }
    }

    private boolean matchesNativeBridgeToken(String candidate) {
        if (candidate == null) {
            return false;
        }
        try {
            byte[] expected = blobBridgeToken.getBytes(Charset.forName("UTF-8"));
            byte[] actual = candidate.getBytes(Charset.forName("UTF-8"));
            return MessageDigest.isEqual(expected, actual);
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String createBlobBridgeToken() {
        byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        char[] hex = "0123456789abcdef".toCharArray();
        char[] encoded = new char[random.length * 2];
        for (int i = 0; i < random.length; i++) {
            int value = random[i] & 0xff;
            encoded[i * 2] = hex[value >>> 4];
            encoded[i * 2 + 1] = hex[value & 0x0f];
        }
        return new String(encoded);
    }
}
