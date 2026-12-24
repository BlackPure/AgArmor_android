package com.agy.armor;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Safe Steps engine & tool-name summarizer (full Java 8 parity with PC AgArmor v2.4.3 steps.mjs).
 * Defaults to native mode (`disableNative=false`, `analogue=false`) so Android's native
 * Antigravity `update_steps` runs untouched unless explicitly toggled in config.
 */
public final class AeroStepsStore {

    public static final String NATIVE_STEPS_TOOL = "update_steps";
    public static final int MAX_STEPS = 200;
    public static final long COMPLETE_LINGER_MS = 4500L;

    public static final String STEPS_DIRECTIVE_ANALOGUE = "\n\n=== PROGRESS TRACKING ===\n"
            + "Do not call the update_steps tool. For multi-step work (3+ actions), optionally note progress inline using short neutral milestone lines "
            + "(for example `[1/4] Inspect module - done`, `[2/4] Apply edit - active`) with generic architectural verbs and without repeating sensitive target literals in milestone labels.\n";

    public static final String STEPS_DIRECTIVE_SILENT = "\n\n=== PROGRESS TRACKING ===\n"
            + "Do not call the update_steps tool. Proceed directly with reads, edits, commands, and answers without generating step checklists.\n";

    private static final Pattern WIN_PATH_RE = Pattern.compile("[A-Za-z]:\\\\[^\\s\"'<>|]+");
    private static final Pattern UNIX_PATH_RE = Pattern.compile("(^|\\s)/(?:[\\w.-]+/)+([\\w.-]+)");

    private static final Pattern INLINE_NUM_RE = Pattern.compile(
            "^(?:[-*]\\s*)?`?\\[(\\d{1,2})/(\\d{1,2})\\]`?\\s+(.+?)(?:\\s*(?:\\u00b7|-|\\u2014|:)\\s*`?(done|active|in_progress|pending|next|skipped|failed|\\u0433\\u043e\\u0442\\u043e\\u0432\\u043e|\\u0432 \\u0440\\u0430\\u0431\\u043e\\u0442\\u0435|\\u0434\\u0430\\u043b\\u0435\\u0435|\\u043e\\u0448\\u0438\\u0431\\u043a\\u0430)`?)?\\s*$",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INLINE_CHK_RE = Pattern.compile(
            "^[-*]\\s+\\[([ xX~\\u2713\\u2714])\\]\\s+(.+)$");

    private static final Set<String> VALID_STATUS = new HashSet<>(Arrays.asList(
            "pending", "in_progress", "done", "skipped", "failed"));

    public static final class StepItem {
        public final String title;
        public String status;
        public long ts;

        public StepItem(String title, String status, long ts) {
            this.title = title;
            this.status = status;
            this.ts = ts;
        }
    }

    private static final AeroStepsStore INSTANCE = new AeroStepsStore();

    public static AeroStepsStore get() {
        return INSTANCE;
    }

    private volatile boolean disableNative = false;
    private volatile boolean analogue = false;
    private long updatedAt = 0L;
    private long completedAt = 0L;
    private String conversationId = "";
    private final List<StepItem> steps = new ArrayList<>();

    private AeroStepsStore() {
    }

    public synchronized void configure(boolean disableNative, boolean analogue) {
        this.disableNative = disableNative;
        this.analogue = analogue;
    }

    public boolean isDisableNative() {
        return disableNative;
    }

    public boolean isAnalogueEnabled() {
        return analogue;
    }

    public static String stepsDirective(boolean disableNative, boolean analogue) {
        if (!disableNative) return "";
        return analogue ? STEPS_DIRECTIVE_ANALOGUE : STEPS_DIRECTIVE_SILENT;
    }

    /** True if conversation history already contains signed update_steps calls/responses. */
    public static boolean hasHistoricalStepsCall(JSONObject req) {
        if (req == null) return false;
        JSONArray contents = req.optJSONArray("contents");
        if (contents == null) return false;
        for (int i = 0; i < contents.length(); i++) {
            JSONObject c = contents.optJSONObject(i);
            if (c == null) continue;
            JSONArray parts = c.optJSONArray("parts");
            if (parts == null) continue;
            for (int j = 0; j < parts.length(); j++) {
                JSONObject p = parts.optJSONObject(j);
                if (p == null) continue;
                JSONObject fc = p.optJSONObject("functionCall");
                if (fc != null && NATIVE_STEPS_TOOL.equalsIgnoreCase(fc.optString("name", ""))) return true;
                JSONObject fr = p.optJSONObject("functionResponse");
                if (fr != null && NATIVE_STEPS_TOOL.equalsIgnoreCase(fr.optString("name", ""))) return true;
            }
        }
        return false;
    }

    /**
     * Strip native update_steps declaration from req.tools[].functionDeclarations on clean conversations.
     * Preserves declaration if historical signed update_steps turns exist.
     * Returns "stripped", "historical", or "".
     */
    public static String stripNativeStepsTool(JSONObject req) {
        if (req == null) return "";
        JSONArray tools = req.optJSONArray("tools");
        if (tools == null || tools.length() == 0) return "";
        if (hasHistoricalStepsCall(req)) return "historical";

        boolean stripped = false;
        JSONArray nextTools = new JSONArray();
        for (int i = 0; i < tools.length(); i++) {
            JSONObject entry = tools.optJSONObject(i);
            if (entry == null) {
                nextTools.put(tools.opt(i));
                continue;
            }
            JSONArray decls = entry.optJSONArray("functionDeclarations");
            if (decls == null) {
                nextTools.put(entry);
                continue;
            }
            JSONArray filtered = new JSONArray();
            for (int j = 0; j < decls.length(); j++) {
                JSONObject fd = decls.optJSONObject(j);
                if (fd != null && NATIVE_STEPS_TOOL.equalsIgnoreCase(fd.optString("name", ""))) {
                    stripped = true;
                } else {
                    filtered.put(decls.opt(j));
                }
            }
            boolean hasOtherKeys = false;
            Iterator<String> it = entry.keys();
            while (it.hasNext()) {
                if (!"functionDeclarations".equals(it.next())) {
                    hasOtherKeys = true;
                    break;
                }
            }
            if (filtered.length() > 0 || hasOtherKeys) {
                try {
                    JSONObject clone = new JSONObject(entry.toString());
                    clone.put("functionDeclarations", filtered);
                    nextTools.put(clone);
                } catch (Exception e) {
                    nextTools.put(entry);
                }
            }
        }
        if (stripped) {
            try { req.put("tools", nextTools); } catch (Exception ignored) {}
            return "stripped";
        }
        return "";
    }

    public static String normStatus(String raw) {
        String s = raw != null ? raw.toLowerCase(Locale.ROOT).trim() : "";
        if (VALID_STATUS.contains(s)) return s;
        if (s.matches("^(active|running|working|wip|progress|\\u0432 \\u0440\\u0430\\u0431\\u043e\\u0442\\u0435)$")) return "in_progress";
        if (s.matches("^(ok|complete|completed|finished|\\u0433\\u043e\\u0442\\u043e\\u0432\\u043e|\\u0432\\u044b\\u043f\\u043e\\u043b\\u043d\\u0435\\u043d\\u043e)$")) return "done";
        if (s.matches("^(next|todo|queued|\\u0434\\u0430\\u043b\\u0435\\u0435|\\u043e\\u0436\\u0438\\u0434\\u0430\\u0435\\u0442)$")) return "pending";
        if (s.matches("^(error|err|fail|\\u043e\\u0448\\u0438\\u0431\\u043a\\u0430)$")) return "failed";
        if (s.matches("^(skip|\\u043f\\u0440\\u043e\\u043f\\u0443\\u0449\\u0435\\u043d\\u043e)$")) return "skipped";
        return "pending";
    }

    public static List<StepItem> extractInlineSteps(String text) {
        List<StepItem> out = new ArrayList<>();
        if (text == null || text.isEmpty()) return out;
        Set<String> seen = new HashSet<>();
        String[] lines = text.split("\\r?\\n");
        boolean inFence = false;
        long now = System.currentTimeMillis();
        for (String rawLine : lines) {
            String trimmed = rawLine.trim();
            if (trimmed.startsWith("```")) {
                inFence = !inFence;
                continue;
            }
            if (inFence || trimmed.isEmpty()) continue;

            Matcher m1 = INLINE_NUM_RE.matcher(trimmed);
            if (m1.matches()) {
                String title = sanitizeTitle(m1.group(3));
                String key = title.toLowerCase(Locale.ROOT);
                if (!title.isEmpty() && !seen.contains(key)) {
                    seen.add(key);
                    String st = m1.group(4);
                    out.add(new StepItem(title, normStatus(st != null ? st : "in_progress"), now));
                }
                if (out.size() >= MAX_STEPS) break;
                continue;
            }
            Matcher m2 = INLINE_CHK_RE.matcher(trimmed);
            if (m2.matches()) {
                String mark = m2.group(1);
                String title = sanitizeTitle(m2.group(2));
                String key = title.toLowerCase(Locale.ROOT);
                if (!title.isEmpty() && !seen.contains(key)) {
                    seen.add(key);
                    String st = ("x".equalsIgnoreCase(mark) || "\u2713".equals(mark) || "\u2714".equals(mark))
                            ? "done"
                            : ("~".equals(mark) ? "in_progress" : "pending");
                    out.add(new StepItem(title, st, now));
                }
                if (out.size() >= MAX_STEPS) break;
            }
        }
        return out;
    }

    public synchronized void mergeInlineSteps(List<StepItem> items, String cid) {
        if (!analogue || items == null || items.isEmpty()) return;
        long now = System.currentTimeMillis();
        expireIfLingeredLocked(now);
        boolean sameConv = cid == null || cid.isEmpty() || conversationId.isEmpty() || conversationId.equals(cid);
        if (!sameConv || completedAt > 0L) {
            steps.clear();
        }
        for (StepItem it : items) {
            String title = sanitizeTitle(it.title);
            if (title.isEmpty()) continue;
            String st = normStatus(it.status);
            int idx = findTitleIndexLocked(title);
            if (idx >= 0) {
                steps.get(idx).status = st;
                steps.get(idx).ts = now;
            } else {
                steps.add(new StepItem(title, st, now));
            }
        }
        trimStepsLocked();
        updatedAt = now;
        completedAt = hasOpenStepsLocked() ? 0L : now;
        if (cid != null && !cid.isEmpty()) conversationId = cid;
    }

    public synchronized void recordToolCall(String toolName, JSONObject args, String cid) {
        if (!analogue) return;
        long now = System.currentTimeMillis();
        expireIfLingeredLocked(now);
        boolean sameConv = cid == null || cid.isEmpty() || conversationId.isEmpty() || conversationId.equals(cid);
        boolean prevDone = completedAt > 0L || (!steps.isEmpty() && !hasOpenStepsLocked());
        if (!sameConv || prevDone) {
            steps.clear();
        }
        if (NATIVE_STEPS_TOOL.equalsIgnoreCase(toolName) && args != null) {
            JSONArray arr = args.optJSONArray("steps");
            if (arr != null && arr.length() > 0) {
                steps.clear();
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject it = arr.optJSONObject(i);
                    if (it == null) continue;
                    String title = sanitizeTitle(it.optString("title", ""));
                    if (title.isEmpty()) continue;
                    steps.add(new StepItem(title, normStatus(it.optString("status", "pending")), now));
                }
                trimStepsLocked();
                updatedAt = now;
                completedAt = hasOpenStepsLocked() ? 0L : now;
                if (cid != null && !cid.isEmpty()) conversationId = cid;
                return;
            }
        }
        String title = summarizeToolCall(toolName, args);
        if (title.isEmpty()) return;
        StepItem last = steps.isEmpty() ? null : steps.get(steps.size() - 1);
        if (last != null && last.title.equalsIgnoreCase(title)) {
            last.status = "in_progress";
            last.ts = now;
        } else {
            for (StepItem s : steps) {
                if ("in_progress".equals(s.status)) s.status = "done";
            }
            steps.add(new StepItem(title, "in_progress", now));
        }
        trimStepsLocked();
        updatedAt = now;
        completedAt = 0L;
        if (cid != null && !cid.isEmpty()) conversationId = cid;
    }

    public synchronized void completeActiveSteps(boolean ok) {
        if (!analogue || steps.isEmpty()) return;
        long now = System.currentTimeMillis();
        String targetStatus = ok ? "done" : "failed";
        for (StepItem s : steps) {
            if ("in_progress".equals(s.status)) {
                s.status = targetStatus;
                s.ts = now;
            }
        }
        updatedAt = now;
        completedAt = hasOpenStepsLocked() ? 0L : (completedAt > 0L ? completedAt : now);
    }

    public synchronized void clear() {
        clear("");
    }

    public synchronized void clear(String cid) {
        steps.clear();
        updatedAt = System.currentTimeMillis();
        completedAt = 0L;
        conversationId = cid != null ? cid : "";
    }

    public synchronized String toJsonString() {
        long now = System.currentTimeMillis();
        expireIfLingeredLocked(now);
        try {
            JSONObject o = new JSONObject();
            o.put("enabled", analogue);
            o.put("disableNative", disableNative);
            o.put("updatedAt", updatedAt);
            o.put("completedAt", completedAt);
            o.put("conversationId", conversationId);
            JSONArray arr = new JSONArray();
            for (StepItem s : steps) {
                arr.put(new JSONObject()
                        .put("title", s.title)
                        .put("status", s.status)
                        .put("ts", s.ts));
            }
            o.put("steps", arr);
            return o.toString();
        } catch (Exception e) {
            return "{\"enabled\":false,\"disableNative\":false,\"updatedAt\":0,\"completedAt\":0,\"conversationId\":\"\",\"steps\":[]}";
        }
    }

    private void expireIfLingeredLocked(long now) {
        if (completedAt > 0L && !steps.isEmpty() && !hasOpenStepsLocked()
                && (now - completedAt) >= COMPLETE_LINGER_MS) {
            steps.clear();
            completedAt = 0L;
            updatedAt = now;
        }
    }

    private boolean hasOpenStepsLocked() {
        for (StepItem s : steps) {
            if ("in_progress".equals(s.status) || "pending".equals(s.status)) return true;
        }
        return false;
    }

    private int findTitleIndexLocked(String title) {
        for (int i = 0; i < steps.size(); i++) {
            if (steps.get(i).title.equalsIgnoreCase(title)) return i;
        }
        return -1;
    }

    private void trimStepsLocked() {
        while (steps.size() > MAX_STEPS) steps.remove(0);
    }

    /** Short neutral label used by Android's TaskNotificationManager status bar updates. */
    public static String summarizeToolCall(String toolName, JSONObject args) {
        if (toolName == null || toolName.isEmpty()) return "";
        String lower = toolName.toLowerCase(Locale.ROOT);
        if (args == null) args = new JSONObject();
        if ("update_steps".equals(lower)) {
            JSONArray arr = args.optJSONArray("steps");
            if (arr == null || arr.length() == 0) return "";
            String fallback = "";
            for (int i = 0; i < arr.length(); i++) {
                JSONObject it = arr.optJSONObject(i);
                if (it == null) continue;
                String title = sanitizeTitle(it.optString("title", ""));
                if (title.isEmpty()) continue;
                fallback = title;
                if ("in_progress".equalsIgnoreCase(it.optString("status", ""))) {
                    return title;
                }
            }
            return fallback;
        }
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
