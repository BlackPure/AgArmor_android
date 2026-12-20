package com.agy.core;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.Build;
import android.util.Log;

import com.agy.gateway.handlers.NotificationHandler;

import java.io.File;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.CRC32;

/**
 * Tracks live and completed AI agent tasks per conversationId:
 * - Resolves real conversation titles from .gemini/antigravity-app/conversation_summaries.db
 *   (including parent titles for subagents), falling back to sanitized prompt text only until
 *   the sidebar title is created.
 * - While tasks are running: updates ONLY the single silent foreground notification (id=1001,
 *   core_channel, IMPORTANCE_LOW) — zero duplicate cards, zero sound/vibration.
 * - When a task finishes: posts a single loud heads-up dismissible alert on agy_alerts
 *   (IMPORTANCE_HIGH, sound + banner) with the conversation title and elapsed duration, and
 *   returns id=1001 cleanly to remaining active tasks or "Core running".
 */
public final class TaskNotificationManager {

    private static final String TAG = "TaskNotif";
    private static final String GROUP_DONE = "com.agy.TASKS_DONE";
    private static final int SUMMARY_RUNNING_ID = 19999;
    private static final int SUMMARY_DONE_ID = 19998;
    private static final long STALE_RUNNING_MS = 20L * 60L * 1000L;
    private static final long COMPLETED_RETENTION_MS = 30L * 60L * 1000L;
    private static final int MAX_COMPLETED_KEPT = 8;

    private static final TaskNotificationManager INSTANCE = new TaskNotificationManager();

    public static TaskNotificationManager get() {
        return INSTANCE;
    }

    private enum Status {
        RUNNING,
        DONE,
        FAILED
    }

    private static final class TaskRecord {
        final String conversationId;
        final String tag;
        final int notifId;
        String label;
        boolean hasRealTitle;
        String step;
        Status status;
        long startedAt;
        long updatedAt;
        long completedAt;
        int stepCount;

        TaskRecord(String cid) {
            this.conversationId = cid;
            long crc = crc32(cid);
            this.tag = "task_" + Long.toHexString(crc);
            this.notifId = 20000 + (int) (crc % 40000L);
            this.label = "Задача";
            this.hasRealTitle = false;
            this.step = "";
            this.status = Status.RUNNING;
            long now = System.currentTimeMillis();
            this.startedAt = now;
            this.updatedAt = now;
            this.completedAt = 0L;
            this.stepCount = 0;
        }
    }

    private volatile Context appContext;
    private volatile NotificationManager manager;
    private final Map<String, TaskRecord> tasks = new LinkedHashMap<>();

    private TaskNotificationManager() {
    }

    public synchronized void init(Context context) {
        if (context == null) return;
        this.appContext = context.getApplicationContext();
        this.manager = (NotificationManager) this.appContext.getSystemService(Context.NOTIFICATION_SERVICE);
        ensureChannels();
        // Clean up any leftover running summary from older builds
        cancelSafe("running_summary", SUMMARY_RUNNING_ID);
    }

    private void ensureChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {
            NotificationChannel alertsCh = new NotificationChannel(
                    NotificationHandler.CHANNEL_ALERTS,
                    "Antigravity Alerts",
                    NotificationManager.IMPORTANCE_HIGH);
            alertsCh.setDescription("High-priority alerts and task completions");
            alertsCh.enableVibration(true);
            manager.createNotificationChannel(alertsCh);
        }
    }

    public synchronized void onTaskStart(String conversationId, String promptText) {
        if (appContext == null) return;
        long now = System.currentTimeMillis();
        pruneLocked(now);

        String cid = normalizeCid(conversationId);
        boolean hadRunning = countByStatusLocked(Status.RUNNING) > 0;
        TaskRecord rec = tasks.get(cid);

        if (!hadRunning && (rec == null || rec.status != Status.RUNNING)) {
            clearCompletedHistoryLocked();
            rec = null;
        }

        if (rec == null) {
            rec = new TaskRecord(cid);
            tasks.put(cid, rec);
        } else {
            tasks.remove(cid);
            tasks.put(cid, rec);
        }

        String resolvedTitle = resolveConversationTitle(cid);
        String fallbackLabel = sanitizeLabel(promptText);

        if (rec.status != Status.RUNNING) {
            rec.status = Status.RUNNING;
            rec.startedAt = now;
            rec.completedAt = 0L;
            rec.step = "";
            rec.stepCount = 0;
            cancelSafe("done_" + rec.tag, rec.notifId);
        }

        if (!resolvedTitle.isEmpty()) {
            rec.label = resolvedTitle;
            rec.hasRealTitle = true;
        } else if (!rec.hasRealTitle && !fallbackLabel.isEmpty()) {
            rec.label = fallbackLabel;
        }

        rec.updatedAt = now;
        renderForegroundLocked();
    }

    public synchronized void onTaskStep(String conversationId, String stepSummary) {
        if (appContext == null) return;
        long now = System.currentTimeMillis();
        pruneLocked(now);

        String cid = normalizeCid(conversationId);
        TaskRecord rec = tasks.get(cid);
        if (rec == null) {
            rec = new TaskRecord(cid);
            tasks.put(cid, rec);
        } else if (rec.status != Status.RUNNING) {
            rec.status = Status.RUNNING;
            rec.startedAt = now;
            rec.completedAt = 0L;
            rec.stepCount = 0;
            cancelSafe("done_" + rec.tag, rec.notifId);
        }

        // Re-check DB title in case the sidebar title was just generated for a new chat
        if (!rec.hasRealTitle || "Задача".equals(rec.label)) {
            String resolvedTitle = resolveConversationTitle(cid);
            if (!resolvedTitle.isEmpty()) {
                rec.label = resolvedTitle;
                rec.hasRealTitle = true;
            }
        }

        String cleanStep = sanitizeStep(stepSummary);
        if (!cleanStep.isEmpty()) {
            rec.step = cleanStep;
        }
        rec.stepCount++;
        rec.updatedAt = now;

        renderForegroundLocked();
    }

    public synchronized void onTaskComplete(String conversationId, boolean ok, String reason) {
        if (appContext == null) return;
        long now = System.currentTimeMillis();
        pruneLocked(now);

        String cid = normalizeCid(conversationId);
        TaskRecord rec = tasks.get(cid);
        if (rec == null || rec.status != Status.RUNNING) {
            return;
        }

        // Refresh conversation title one final time before showing completion alert
        String resolvedTitle = resolveConversationTitle(cid);
        if (!resolvedTitle.isEmpty()) {
            rec.label = resolvedTitle;
            rec.hasRealTitle = true;
        }

        rec.status = ok ? Status.DONE : Status.FAILED;
        rec.completedAt = now;
        rec.updatedAt = now;

        // Post loud heads-up dismissible completion notification on agy_alerts
        postCompletionAlertLocked(rec);

        trimCompletedLocked();
        renderForegroundLocked();
        updateDoneSummaryLocked();
    }

    public synchronized void onCoreStopped() {
        cancelSafe("running_summary", SUMMARY_RUNNING_ID);
        tasks.clear();
    }

    public synchronized int getRunningCount() {
        pruneLocked(System.currentTimeMillis());
        return countByStatusLocked(Status.RUNNING);
    }

    public synchronized int getCompletedCount() {
        pruneLocked(System.currentTimeMillis());
        return countByStatusLocked(Status.DONE) + countByStatusLocked(Status.FAILED);
    }

    /**
     * Updates ONLY the single silent foreground notification (id=1001, core_channel, IMPORTANCE_LOW).
     * Never posts duplicate running cards into agy_tasks, and returns to "Core running" once all
     * tasks finish so the completion alert on agy_alerts is never duplicated in the silent section.
     */
    private void renderForegroundLocked() {
        if (appContext == null || manager == null) return;

        List<TaskRecord> running = new ArrayList<>();
        for (TaskRecord r : tasks.values()) {
            if (r.status == Status.RUNNING) {
                running.add(r);
            }
        }

        if (running.isEmpty()) {
            ForegroundNotification.updateRich(
                    appContext, "Antigravity", "Core running", null, null, false, null);
        } else if (running.size() == 1) {
            TaskRecord r = running.get(0);
            String body = buildRunningBody(r);
            ForegroundNotification.updateRich(
                    appContext, "Задача выполняется", body, null, null, true, r.conversationId);
        } else {
            List<String> lines = new ArrayList<>();
            StringBuilder compact = new StringBuilder();
            for (int i = 0; i < running.size(); i++) {
                TaskRecord r = running.get(i);
                if (i > 0) compact.append(", ");
                compact.append(r.label);
                lines.add("• " + buildRunningBody(r));
            }
            TaskRecord latest = running.get(running.size() - 1);
            ForegroundNotification.updateRich(
                    appContext,
                    "Выполняется задач: " + running.size(),
                    compact.toString(),
                    null,
                    lines,
                    true,
                    latest.conversationId);
        }
    }

    private void postCompletionAlertLocked(TaskRecord r) {
        if (appContext == null || manager == null) return;
        try {
            int icon = resolveIcon();
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(appContext, NotificationHandler.CHANNEL_ALERTS)
                    : new Notification.Builder(appContext);

            String title = r.status == Status.DONE ? "Задача выполнена" : "Задача прервана";
            String dur = formatDuration(r.completedAt - r.startedAt);
            String body = r.label + " · " + dur;

            b.setContentTitle(title)
                    .setContentText(body)
                    .setSmallIcon(icon)
                    .setOngoing(false)
                    .setAutoCancel(true)
                    .setGroup(GROUP_DONE)
                    .setWhen(r.completedAt)
                    .setShowWhen(true)
                    .setContentIntent(ForegroundNotification.createLaunchIntent(
                            appContext, r.notifId + 50000, r.conversationId));

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                b.setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN);
            }
            if (body.length() > 36) {
                b.setStyle(new Notification.BigTextStyle().bigText(body));
            }
            manager.notify("done_" + r.tag, r.notifId, b.build());
        } catch (Exception e) {
            Log.w(TAG, "postCompletionAlert error: " + e.getMessage());
        }
    }

    private void updateDoneSummaryLocked() {
        if (appContext == null || manager == null) return;
        List<TaskRecord> finished = new ArrayList<>();
        for (TaskRecord r : tasks.values()) {
            if (r.status != Status.RUNNING) {
                finished.add(r);
            }
        }
        if (finished.size() < 2) {
            cancelSafe("done_summary", SUMMARY_DONE_ID);
            return;
        }
        try {
            int icon = resolveIcon();
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(appContext, NotificationHandler.CHANNEL_ALERTS)
                    : new Notification.Builder(appContext);

            Notification.InboxStyle style = new Notification.InboxStyle();
            style.setBigContentTitle("Выполнено задач: " + finished.size());
            for (int i = 0; i < Math.min(finished.size(), 6); i++) {
                TaskRecord r = finished.get(i);
                String mark = r.status == Status.DONE ? "✓ " : "✕ ";
                style.addLine(mark + r.label + " (" + formatDuration(r.completedAt - r.startedAt) + ")");
            }

            TaskRecord latestDone = finished.get(finished.size() - 1);
            b.setContentTitle("Выполнено задач: " + finished.size())
                    .setContentText(latestDone.label)
                    .setSmallIcon(icon)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .setGroup(GROUP_DONE)
                    .setGroupSummary(true)
                    .setStyle(style)
                    .setContentIntent(ForegroundNotification.createLaunchIntent(
                            appContext, SUMMARY_DONE_ID, latestDone.conversationId));

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                b.setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN);
            }
            manager.notify("done_summary", SUMMARY_DONE_ID, b.build());
        } catch (Exception e) {
            Log.w(TAG, "updateDoneSummary error: " + e.getMessage());
        }
    }

    /**
     * Reads the sidebar conversation title from .gemini/antigravity-app/conversation_summaries.db
     * in read-only mode (WAL-safe). For subagents without their own title, resolves the parent
     * conversation's title.
     */
    private String resolveConversationTitle(String conversationId) {
        if (appContext == null || conversationId == null || conversationId.isEmpty() || "default".equals(conversationId)) {
            return "";
        }
        File dbFile = new File(appContext.getFilesDir(), ".gemini/antigravity-app/conversation_summaries.db");
        if (!dbFile.isFile() || !dbFile.canRead()) {
            return "";
        }
        SQLiteDatabase db = null;
        try {
            db = SQLiteDatabase.openDatabase(
                    dbFile.getAbsolutePath(),
                    null,
                    SQLiteDatabase.OPEN_READONLY | SQLiteDatabase.NO_LOCALIZED_COLLATORS);

            String title = "";
            String agentName = "";
            String parentId = "";
            try (Cursor c = db.rawQuery(
                    "SELECT title, agent_name, parent_conversation_id FROM conversation_summaries WHERE conversation_id = ? LIMIT 1",
                    new String[] { conversationId })) {
                if (c != null && c.moveToFirst()) {
                    title = c.isNull(0) ? "" : c.getString(0);
                    agentName = c.isNull(1) ? "" : c.getString(1);
                    parentId = c.isNull(2) ? "" : c.getString(2);
                }
            }

            title = sanitizeLabel(title);
            if (!title.isEmpty()) {
                return title;
            }

            if (parentId != null && !parentId.isEmpty()) {
                String parentTitle = "";
                try (Cursor pc = db.rawQuery(
                        "SELECT title FROM conversation_summaries WHERE conversation_id = ? LIMIT 1",
                        new String[] { parentId })) {
                    if (pc != null && pc.moveToFirst()) {
                        parentTitle = pc.isNull(0) ? "" : pc.getString(0);
                    }
                }
                parentTitle = sanitizeLabel(parentTitle);
                if (!parentTitle.isEmpty()) {
                    if (agentName != null && !agentName.trim().isEmpty()) {
                        return sanitizeLabel(parentTitle + " (" + agentName.trim() + ")");
                    }
                    return parentTitle;
                }
            }
        } catch (Exception e) {
            Log.d(TAG, "resolveConversationTitle skipped: " + e.getMessage());
        } finally {
            if (db != null) {
                try { db.close(); } catch (Exception ignored) {}
            }
        }
        return "";
    }

    private void pruneLocked(long now) {
        Iterator<Map.Entry<String, TaskRecord>> it = tasks.entrySet().iterator();
        while (it.hasNext()) {
            TaskRecord r = it.next().getValue();
            if (r.status == Status.RUNNING && (now - r.updatedAt) > STALE_RUNNING_MS) {
                it.remove();
            } else if (r.status != Status.RUNNING && r.completedAt > 0L
                    && (now - r.completedAt) > COMPLETED_RETENTION_MS) {
                it.remove();
            }
        }
    }

    private void clearCompletedHistoryLocked() {
        Iterator<Map.Entry<String, TaskRecord>> it = tasks.entrySet().iterator();
        while (it.hasNext()) {
            if (it.next().getValue().status != Status.RUNNING) {
                it.remove();
            }
        }
    }

    private void trimCompletedLocked() {
        int completed = countByStatusLocked(Status.DONE) + countByStatusLocked(Status.FAILED);
        if (completed <= MAX_COMPLETED_KEPT) return;
        int toRemove = completed - MAX_COMPLETED_KEPT;
        Iterator<Map.Entry<String, TaskRecord>> it = tasks.entrySet().iterator();
        while (it.hasNext() && toRemove > 0) {
            if (it.next().getValue().status != Status.RUNNING) {
                it.remove();
                toRemove--;
            }
        }
    }

    private int countByStatusLocked(Status st) {
        int n = 0;
        for (TaskRecord r : tasks.values()) {
            if (r.status == st) n++;
        }
        return n;
    }

    private void cancelSafe(String tag, int id) {
        try {
            if (manager != null) {
                manager.cancel(tag, id);
            }
        } catch (Exception ignored) {
        }
    }

    private int resolveIcon() {
        int icon = appContext.getResources().getIdentifier(
                "ic_notification", "drawable", appContext.getPackageName());
        return icon != 0 ? icon : android.R.drawable.stat_notify_sync;
    }

    private static String buildRunningBody(TaskRecord r) {
        if (r.step != null && !r.step.isEmpty()) {
            return r.label + " — " + r.step;
        }
        return r.label;
    }

    private static String normalizeCid(String cid) {
        if (cid == null) return "default";
        String s = cid.trim();
        return s.isEmpty() ? "default" : s;
    }

    private static String sanitizeLabel(String raw) {
        if (raw == null) return "";
        String s = raw.replace('\r', ' ').replace('\n', ' ').replaceAll("\\s+", " ").trim();
        if (s.isEmpty()) return "";
        if (s.length() > 64) {
            s = s.substring(0, 61).trim() + "…";
        }
        return s;
    }

    private static String sanitizeStep(String raw) {
        if (raw == null) return "";
        String s = raw.replace('\r', ' ').replace('\n', ' ').replaceAll("\\s+", " ").trim();
        if (s.length() > 48) {
            s = s.substring(0, 45).trim() + "…";
        }
        return s;
    }

    private static String formatDuration(long ms) {
        if (ms < 1000L) return "<1с";
        long sec = ms / 1000L;
        if (sec < 60L) return sec + "с";
        long min = sec / 60L;
        long remSec = sec % 60L;
        if (min < 60L) {
            return remSec > 0 ? (min + "м " + remSec + "с") : (min + "м");
        }
        long hr = min / 60L;
        long remMin = min % 60L;
        return hr + "ч " + remMin + "м";
    }

    private static long crc32(String s) {
        CRC32 crc = new CRC32();
        crc.update(s.getBytes());
        return crc.getValue();
    }
}
