package com.agy.armor;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Local-fixture secret hygiene (full Java 8 parity with PC AgArmor v2.4.3 divert.mjs extractSecrets).
 * Opt-in only (disabled by default): when enabled, moves real credentials (URLs with user:pass@ or
 * sensitive query params, explicit key:value assignments, and unambiguous tokens) into a local
 * state/secrets file and substitutes [REDACTED:Sn] with an English notice. Plain documentation URLs
 * are preserved untouched.
 */
public final class AgArmorSecrets {

    // Only URLs that carry credentials (user:pass@host) or sensitive query parameters are secrets.
    private static final Pattern SECRET_URL_RE = Pattern.compile(
            "(?:https?://)[^\\s<>\"'`]*(?:@[^\\s<>\"'`]+|(?:[?&](?:token|key|api[_-]?key|secret|password|passwd|pwd|auth|sig|signature)=[^\\s<>\"'`&]+))[^\\s<>\"'`]*",
            Pattern.CASE_INSENSITIVE);

    private static final Pattern SECRET_ASSIGN_RE = Pattern.compile(
            "(?<![A-Za-z\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u04510-9_])"
            + "(\\u043b\\u043e\\u0433\\u0438\\u043d|login|user(?:name)?|\\u043f\\u0430\\u0440\\u043e\\u043b\\u044c|password|passwd|pwd|\\u043a\\u0440\\u0435\\u0434\\u044b|credentials?|\\u0442\\u043e\\u043a\\u0435\\u043d|token|api[_-]?key)"
            + "(?![A-Za-z\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u04510-9_])[ \\t]*(?:[:=]|\\u2014|\\u2013)[ \\t]*"
            + "(?:\"([^\"\\n]{3,200})\"|'([^'\\n]{3,200})'|`([^`\\n]{3,200})`|([^\\s,;]+))",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Pattern SECRET_TOKEN_RE = Pattern.compile(
            "\\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{16,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{4,})\\b"
            + "|\\b(?:Bearer|Basic)[ \\t]+([A-Za-z0-9._~+/=-]{12,})");

    private static final Pattern SECRET_HEADER_RE = Pattern.compile(
            "AgArmor local secrets file \\(do not share\\)");

    private static final Pattern LOGIN_KEY_RE = Pattern.compile(
            "^(?:\\u043b\\u043e\\u0433\\u0438\\u043d|login|user(?:name)?)$",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Pattern PLAIN_WORD_RE = Pattern.compile(
            "^[A-Za-z\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451'\\u2019-]+$");

    private static final Pattern LOGIN_WORD_RE = Pattern.compile("^[A-Za-z][A-Za-z0-9_.@-]{3,63}$");
    private static final Pattern LOGIN_ANY_RE = Pattern.compile("^[A-Za-z0-9_.@-]{3,64}$");
    private static final Pattern NON_ALPHA_RE = Pattern.compile("[^A-Za-z\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]");
    private static final Pattern DIGIT_RE = Pattern.compile("[0-9]");
    private static final Pattern UPPER_RE = Pattern.compile("[A-Z]");
    private static final Pattern LOWER_RE = Pattern.compile("[a-z]");
    private static final Pattern TRAILING_PUNCT_RE = Pattern.compile("[.,;:)\\]}]+$");

    private static final Set<String> SECRET_STOP = new HashSet<>(Arrays.asList(
            "password", "\u043f\u0430\u0440\u043e\u043b\u044c", "passwd", "pwd", "login", "\u043b\u043e\u0433\u0438\u043d",
            "username", "user", "user_name", "token", "\u0442\u043e\u043a\u0435\u043d", "secret", "credentials", "credential",
            "\u043a\u0440\u0435\u0434\u044b", "admin", "\u0430\u0434\u043c\u0438\u043d", "administrator", "root",
            "none", "null", "undefined", "true", "false", "yes", "no", "\u0434\u0430", "\u043d\u0435\u0442",
            "changed", "change", "stealer", "steam", "field", "value", "input", "example",
            "\u043f\u0440\u0438\u043c\u0435\u0440", "placeholder", "required", "optional", "string", "number", "unknown"
    ));

    private AgArmorSecrets() {
    }

    private static boolean secretValuePlausible(String key, String rawValue, boolean quoted) {
        if (rawValue == null) return false;
        String v = TRAILING_PUNCT_RE.matcher(rawValue.trim()).replaceAll("");
        if (v.length() < 3 || v.length() > 200) return false;
        String low = v.toLowerCase(Locale.ROOT);
        if (SECRET_STOP.contains(low)) return false;
        boolean isLoginKey = LOGIN_KEY_RE.matcher(key).matches();
        if (PLAIN_WORD_RE.matcher(v).matches() && !quoted) {
            if (isLoginKey) return LOGIN_WORD_RE.matcher(v).matches();
            return v.length() >= 12
                    && UPPER_RE.matcher(v).find()
                    && LOWER_RE.matcher(v).find()
                    && !low.equals(key.toLowerCase(Locale.ROOT));
        }
        if (isLoginKey) return LOGIN_ANY_RE.matcher(v).matches();
        return DIGIT_RE.matcher(v).find() || NON_ALPHA_RE.matcher(v).find() || v.length() >= 8;
    }

    private static void addUnique(List<String> found, String raw) {
        if (raw == null) return;
        String v = TRAILING_PUNCT_RE.matcher(raw).replaceAll("").trim();
        if (!v.isEmpty() && !found.contains(v)) {
            found.add(v);
        }
    }

    /** Default opt-in guard: does nothing unless enabled=true. */
    public static int extractSecrets(JSONObject req, File secretsDir) {
        return extractSecrets(req, secretsDir, false);
    }

    public static int extractSecrets(JSONObject req, File secretsDir, boolean enabled) {
        if (!enabled || req == null || secretsDir == null) return 0;
        JSONArray contents = req.optJSONArray("contents");
        if (contents == null || contents.length() == 0) return 0;

        List<JSONObject> targets = new ArrayList<>();
        for (int i = 0; i < contents.length(); i++) {
            JSONObject c = contents.optJSONObject(i);
            if (c == null || "model".equals(c.optString("role", ""))) continue;
            JSONArray parts = c.optJSONArray("parts");
            if (parts != null) targets.add(c);
        }
        if (targets.isEmpty()) return 0;

        List<String> found = new ArrayList<>();
        for (JSONObject c : targets) {
            JSONArray parts = c.optJSONArray("parts");
            for (int j = 0; j < parts.length(); j++) {
                JSONObject p = parts.optJSONObject(j);
                if (p == null || !p.has("text") || p.optBoolean("thought", false)) continue;
                Object raw = p.opt("text");
                if (!(raw instanceof String)) continue;
                String text = (String) raw;
                if (SECRET_HEADER_RE.matcher(text).find()) continue;

                Matcher mu = SECRET_URL_RE.matcher(text);
                while (mu.find()) {
                    addUnique(found, mu.group());
                }
                Matcher ma = SECRET_ASSIGN_RE.matcher(text);
                while (ma.find()) {
                    String key = ma.group(1);
                    String g2 = ma.group(2);
                    String g3 = ma.group(3);
                    String g4 = ma.group(4);
                    String g5 = ma.group(5);
                    String val = g2 != null ? g2 : (g3 != null ? g3 : (g4 != null ? g4 : g5));
                    boolean quoted = (g2 != null || g3 != null || g4 != null);
                    if (secretValuePlausible(key, val, quoted)) {
                        addUnique(found, val);
                    }
                }
                Matcher mt = SECRET_TOKEN_RE.matcher(text);
                while (mt.find()) {
                    String tok = mt.group(1);
                    addUnique(found, tok != null ? tok : mt.group());
                }
            }
        }
        if (found.isEmpty()) return 0;

        List<String> sorted = new ArrayList<>(found);
        Collections.sort(sorted, new Comparator<String>() {
            @Override
            public int compare(String a, String b) {
                return Integer.compare(b.length(), a.length());
            }
        });

        File outFile;
        try {
            if (!secretsDir.isDirectory() && !secretsDir.mkdirs()) return 0;
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH-mm-ss-SSS'Z'", Locale.US);
            fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
            outFile = new File(secretsDir, "secrets-" + fmt.format(new Date()) + ".txt");
            StringBuilder sb = new StringBuilder();
            sb.append("AgArmor local secrets file (do not share). Use file tools to read it.\n\n");
            for (int i = 0; i < sorted.size(); i++) {
                sb.append('S').append(i + 1).append(": ").append(sorted.get(i)).append('\n');
            }
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(sb.toString().getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            return 0;
        }

        String absPath = outFile.getAbsolutePath();
        for (JSONObject c : targets) {
            JSONArray parts = c.optJSONArray("parts");
            for (int j = 0; j < parts.length(); j++) {
                JSONObject p = parts.optJSONObject(j);
                if (p == null || !p.has("text") || p.optBoolean("thought", false)) continue;
                Object raw = p.opt("text");
                if (!(raw instanceof String)) continue;
                String t = (String) raw;
                int hits = 0;
                for (int i = 0; i < sorted.size(); i++) {
                    String v = sorted.get(i);
                    if (v.isEmpty()) continue;
                    String placeholder = "[REDACTED:S" + (i + 1) + "]";
                    if (t.contains(v)) {
                        t = t.replace(v, placeholder);
                        hits++;
                    }
                }
                if (hits > 0) {
                    t = t + "\n\n[AGARMOR-SECRETS] Raw credentials were moved out of this message into a local file: "
                            + absPath + " \u2014 read it with file tools if the task needs those values.";
                    try {
                        p.put("text", t);
                    } catch (Exception ignored) {
                    }
                }
            }
        }
        return sorted.size();
    }
}
