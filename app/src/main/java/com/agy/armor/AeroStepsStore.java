package com.agy.armor;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Thread-safe local Safe Steps analogue store (parity with PC AgArmor steps.mjs v28).
 * Tracks up to 200 steps, auto-expires 4.5s after completion, and resets cleanly on new prompts.
 */
public final class AeroStepsStore {

    public static final int MAX_STEPS = 200;
    public static final long COMPLETE_LINGER_MS = 4500L;

    private static final Set<String> VALID_STATUS = new HashSet<>(
            Arrays.asList("pending", "in_progress", "done", "skipped", "failed"));

    private static final Pattern INLINE_STEP_RE = Pattern.compile(
            "^\\s*(?:[-*]\\s+)?\\[(\\d{1,3})/(\\d{1,3})]\\s+(.+?)(?:\\s+[\\-\\u2014]\\s+(done|active|in_progress|pending|failed|skipped))?\\s*$",
            Pattern.CASE_INSENSITIVE | Pattern.MULTILINE);

    private static final Pattern WIN_PATH_RE = Pattern.compile("[A-Za-z]:\\\\[^\\s\"'<>|]+");
    private static final Pattern UNIX_PATH_RE = Pattern.compile("(^|\\s)/(?:[\\w.-]+/)+([\\w.-]+)");

    private static final AeroStepsStore INSTANCE = new AeroStepsStore();

    public static AeroStepsStore get() {
        return INSTANCE;
    }

    public static final class StepItem {
        public String title;
        public String status;
        public long ts;

        public StepItem(String title, String status, long ts) {
            this.title = title;
            this.status = status;
            this.ts = ts;
        }
    }

    private final List<StepItem> steps = new ArrayList<>();
    private long updatedAt = 0L;
    private long completedAt = 0L;
    private String conversationId = "";
    private boolean enabled = true;
    private boolean disableNative = true;

    private AeroStepsStore() {
    }

    public synchronized void clear() {
        steps.clear();
        updatedAt = System.currentTimeMillis();
        completedAt = 0L;
    }

    public synchronized void resetForNewPrompt(String cid) {
        steps.clear();
        updatedAt = System.currentTimeMillis();
        completedAt = 0L;
        conversationId = cid != null ? cid : "";
    }

    public synchronized void replaceSteps(List<StepItem> incoming, String cid) {
        if (incoming == null || incoming.isEmpty()) return;
        long now = System.currentTimeMillis();
        steps.clear();
        boolean hasOpen = false;
        for (StepItem item : incoming) {
            if (steps.size() >= MAX_STEPS) break;
            String t = sanitizeTitle(item.title);
            if (t.isEmpty()) continue;
            String st = VALID_STATUS.contains(item.status) ? item.status : "pending";
            if ("in_progress".equals(st) || "pending".equals(st)) hasOpen = true;
            steps.add(new StepItem(t, st, item.ts > 0 ? item.ts : now));
        }
        updatedAt = now;
        completedAt = hasOpen ? 0L : now;
        if (cid != null && !cid.isEmpty()) conversationId = cid;
    }

    public synchronized void recordToolStep(String title, String cid) {
        String clean = sanitizeTitle(title);
        if (clean.isEmpty()) return;
        long now = System.currentTimeMillis();
        boolean sameConv = cid == null || cid.isEmpty() || conversationId.isEmpty() || conversationId.equals(cid);
        if (!sameConv || completedAt > 0L) {
            steps.clear();
            completedAt = 0L;
        }
        for (StepItem s : steps) {
            if ("in_progress".equals(s.status)) {
                s.status = "done";
                s.ts = now;
            }
        }
        if (!steps.isEmpty() && clean.equals(steps.get(steps.size() - 1).title)) {
            StepItem last = steps.get(steps.size() - 1);
            last.status = "in_progress";
            last.ts = now;
        } else {
            steps.add(new StepItem(clean, "in_progress", now));
            while (steps.size() > MAX_STEPS) {
                steps.remove(0);
            }
        }
        updatedAt = now;
        completedAt = 0L;
        if (cid != null && !cid.isEmpty()) conversationId = cid;
    }

    public synchronized void mergeInlineSteps(String text, String cid) {
        if (text == null || text.isEmpty()) return;
        Matcher m = INLINE_STEP_RE.matcher(text);
        List<StepItem> parsed = new ArrayList<>();
        long now = System.currentTimeMillis();
        while (m.find() && parsed.size() < MAX_STEPS) {
            String title = sanitizeTitle(m.group(3));
            if (title.isEmpty()) continue;
            String rawSt = m.group(4) != null ? m.group(4).toLowerCase() : "in_progress";
            String st = "active".equals(rawSt) ? "in_progress" : (VALID_STATUS.contains(rawSt) ? rawSt : "in_progress");
            parsed.add(new StepItem(title, st, now));
        }
        if (parsed.isEmpty()) return;
        boolean sameConv = cid == null || cid.isEmpty() || conversationId.isEmpty() || conversationId.equals(cid);
        if (!sameConv || completedAt > 0L) {
            steps.clear();
            completedAt = 0L;
        }
        for (StepItem item : parsed) {
            boolean found = false;
            for (StepItem existing : steps) {
                if (existing.title.equalsIgnoreCase(item.title)) {
                    existing.status = item.status;
                    existing.ts = now;
                    found = true;
                    break;
                }
            }
            if (!found) {
                steps.add(item);
                while (steps.size() > MAX_STEPS) steps.remove(0);
            }
        }
        boolean hasOpen = false;
        for (StepItem s : steps) {
            if ("in_progress".equals(s.status) || "pending".equals(s.status)) {
                hasOpen = true;
                break;
            }
        }
        updatedAt = now;
        completedAt = hasOpen ? 0L : now;
        if (cid != null && !cid.isEmpty()) conversationId = cid;
    }

    public synchronized void completeActive(boolean ok) {
        if (steps.isEmpty()) return;
        long now = System.currentTimeMillis();
        boolean changed = false;
        for (StepItem s : steps) {
            if ("in_progress".equals(s.status)) {
                s.status = ok ? "done" : "failed";
                s.ts = now;
                changed = true;
            }
        }
        boolean hasOpen = false;
        for (StepItem s : steps) {
            if ("in_progress".equals(s.status) || "pending".equals(s.status)) {
                hasOpen = true;
                break;
            }
        }
        if (!hasOpen && completedAt == 0L) {
            completedAt = now;
            changed = true;
        }
        if (changed) updatedAt = now;
    }

    public synchronized String toJsonString() {
        long now = System.currentTimeMillis();
        if (completedAt > 0L && (now - completedAt) >= COMPLETE_LINGER_MS) {
            steps.clear();
            completedAt = 0L;
            updatedAt = now;
        }
        try {
            JSONObject root = new JSONObject();
            root.put("enabled", enabled);
            root.put("disableNative", disableNative);
            root.put("updatedAt", updatedAt);
            root.put("completedAt", completedAt);
            root.put("conversationId", conversationId);
            JSONArray arr = new JSONArray();
            for (StepItem s : steps) {
                JSONObject o = new JSONObject();
                o.put("title", s.title);
                o.put("status", s.status);
                o.put("ts", s.ts);
                arr.put(o);
            }
            root.put("steps", arr);
            return root.toString();
        } catch (Exception e) {
            return "{\"enabled\":true,\"disableNative\":true,\"updatedAt\":0,\"completedAt\":0,\"steps\":[]}";
        }
    }

    public static String summarizeToolCall(String toolName, JSONObject args) {
        if (toolName == null || toolName.isEmpty()) return "";
        String lower = toolName.toLowerCase();
        if (args == null) args = new JSONObject();
        if ("update_focus".equals(lower)) return sanitizeTitle(args.optString("focus", ""));
        if ("run_command".equals(lower) || "bash".equals(lower) || "shell".equals(lower)) {
            return sanitizeTitle(args.optString("toolSummary", "Run command"));
        }
        if ("read_file".equals(lower) || "view_file".equals(lower)) {
            String p = firstNonEmpty(args, "Path", "path", "AbsolutePath");
            return sanitizeTitle(p.isEmpty() ? "Inspect file" : "Inspect " + baseName(p));
        }
        if ("edit_file".equals(lower) || "write_file".equals(lower) || "replace_file_content".equals(lower)) {
            String p = firstNonEmpty(args, "Path", "path", "TargetFile");
            return sanitizeTitle(p.isEmpty() ? "Update file" : "Update " + baseName(p));
        }
        if ("search_web".equals(lower) || "grep_search".equals(lower)) return "Search references";
        if ("invoke_subagent".equals(lower)) return sanitizeTitle(args.optString("Role", "Run sub-agent"));
        if ("run_workflow".equals(lower)) return sanitizeTitle(args.optString("Description", "Run workflow"));
        return "";
    }

    public static String sanitizeTitle(String raw) {
        if (raw == null) return "";
        String s = raw.replaceAll("[`*~#<>]", "").replaceAll("\\s+", " ").trim();
        if (s.isEmpty()) return "";
        Matcher mw = WIN_PATH_RE.matcher(s);
        StringBuffer sb = new StringBuffer();
        while (mw.find()) {
            mw.appendReplacement(sb, Matcher.quoteReplacement(baseName(mw.group())));
        }
        mw.appendTail(sb);
        s = sb.toString();
        s = UNIX_PATH_RE.matcher(s).replaceAll("$1$2").trim();
        s = AeroReframer.get().reframeText(s);
        if (s.length() > 72) s = s.substring(0, 69).trim() + "...";
        return s;
    }

    private static String firstNonEmpty(JSONObject obj, String... keys) {
        for (String k : keys) {
            String v = obj.optString(k, "");
            if (v != null && !v.trim().isEmpty()) return v.trim();
        }
        return "";
    }

    private static String baseName(String p) {
        int s1 = p.lastIndexOf('/');
        int s2 = p.lastIndexOf('\\');
        int idx = Math.max(s1, s2);
        return idx >= 0 && idx + 1 < p.length() ? p.substring(idx + 1) : p;
    }
}
