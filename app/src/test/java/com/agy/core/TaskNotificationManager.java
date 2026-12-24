package com.agy.core;

/** No-op TaskNotificationManager stub for standalone JVM tests. */
public final class TaskNotificationManager {
    private static final TaskNotificationManager INSTANCE = new TaskNotificationManager();

    public static TaskNotificationManager get() {
        return INSTANCE;
    }

    public void onTaskStart(String cid, String prompt) {}
    public void onTaskStep(String cid, String step) {}
    public void onTaskComplete(String cid, boolean ok, String reason) {}
    public int getRunningCount() { return 0; }
    public int getCompletedCount() { return 0; }
}
