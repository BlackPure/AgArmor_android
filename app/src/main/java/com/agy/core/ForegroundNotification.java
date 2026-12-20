package com.agy.core;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;

import com.agy.ui.MainActivity;

import java.util.List;

/** Builds and updates the low-importance ongoing core / task status notification. */
public final class ForegroundNotification {

    public static final int NOTIFICATION_ID = 1001;
    public static final String CHANNEL_ID = "core_channel";

    private ForegroundNotification() {
    }

    public static void start(Service service) {
        ensureChannel(service);
        Notification notification = buildRich(service, "Antigravity", "Core running", null, null, false, null);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            service.startForeground(NOTIFICATION_ID, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            service.startForeground(NOTIFICATION_ID, notification);
        }
    }

    public static void update(Service service, String status) {
        updateRich(service, "Antigravity", status, null, null, false);
    }

    public static void updateRich(Context context, String title, String text, String subText,
                                  List<String> inboxLines, boolean indeterminateProgress) {
        updateRich(context, title, text, subText, inboxLines, indeterminateProgress, null);
    }

    public static void updateRich(Context context, String title, String text, String subText,
                                  List<String> inboxLines, boolean indeterminateProgress,
                                  String conversationId) {
        if (context == null) return;
        ensureChannel(context);
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.notify(NOTIFICATION_ID,
                    buildRich(context, title, text, subText, inboxLines, indeterminateProgress, conversationId));
        }
    }

    static PendingIntent createLaunchIntent(Context context, int requestCode) {
        return createLaunchIntent(context, requestCode, null);
    }

    static PendingIntent createLaunchIntent(Context context, int requestCode, String conversationId) {
        Intent launch = null;
        try {
            launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        } catch (Exception ignored) {
        }
        if (launch == null) {
            launch = new Intent(context, MainActivity.class);
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (conversationId != null && !conversationId.trim().isEmpty() && !"default".equals(conversationId.trim())) {
            launch.putExtra(MainActivity.EXTRA_CONVERSATION_ID, conversationId.trim());
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, requestCode, launch, flags);
    }

    private static void ensureChannel(Context context) {
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "Core", NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
    }

    private static Notification buildRich(Context context, String title, String text, String subText,
                                          List<String> inboxLines, boolean indeterminateProgress,
                                          String conversationId) {
        int icon = context.getResources().getIdentifier(
                "ic_notification", "drawable", context.getPackageName());
        if (icon == 0) {
            icon = android.R.drawable.stat_notify_sync;
        }
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, CHANNEL_ID)
                : new Notification.Builder(context);

        builder.setContentTitle(title != null && !title.isEmpty() ? title : "Antigravity")
                .setContentText(text != null ? text : "")
                .setSmallIcon(icon)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(createLaunchIntent(context, NOTIFICATION_ID, conversationId));

        if (subText != null && !subText.isEmpty()) {
            builder.setSubText(subText);
        }
        if (indeterminateProgress) {
            builder.setProgress(0, 0, true);
        } else {
            builder.setProgress(0, 0, false);
        }

        if (inboxLines != null && inboxLines.size() > 1) {
            Notification.InboxStyle style = new Notification.InboxStyle();
            style.setBigContentTitle(title);
            for (int i = 0; i < Math.min(inboxLines.size(), 6); i++) {
                style.addLine(inboxLines.get(i));
            }
            if (inboxLines.size() > 6) {
                style.setSummaryText("+" + (inboxLines.size() - 6));
            }
            builder.setStyle(style);
        } else if (text != null && text.length() > 36) {
            builder.setStyle(new Notification.BigTextStyle().bigText(text));
        }

        return builder.build();
    }
}
