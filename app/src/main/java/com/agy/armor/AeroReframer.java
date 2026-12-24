package com.agy.armor;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic EN/RU/ZH trigger-word normalizer (full parity with PC AgArmor v2.4.3 tame.mjs).
 * Loads regex pairs from assets/armor/reframes.json, protects runtime wrappers, code blocks,
 * URLs, inline code, filesystem paths, source filenames, and benign Russian CS phrases verbatim,
 * scopes PoC -> CJK strictly to CJK prose, and never mutates signed thought/thoughtSignature parts.
 */
public final class AeroReframer {

    private static final Pattern PROTECT_RE = Pattern.compile(
            "(?:The following is a )?<SYSTEM_MESSAGE>[\\s\\S]*?</SYSTEM_MESSAGE>"
            + "|<(?:ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>[\\s\\S]*?</(?:ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>"
            + "|```[\\s\\S]*?```"
            + "|(?:https?|file)://[^\\s\"'<>\\)\\]]+"
            + "|`[^`\\r\\n]+`"
            + "|(?<![A-Za-z0-9_\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451])[A-Za-z]:[\\\\/](?:[^\\s\"'<>\\)\\]]*[^\\s\"'<>\\)\\],.;:])?"
            + "|(?<![A-Za-z0-9_\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451.:/\\\\<])/[A-Za-z0-9._-]+(?:/(?:[^\\s\"'<>\\)\\]]*[^\\s\"'<>\\)\\],.;:])?)?"
            + "|\\b[A-Za-z0-9_-]+\\.(?:mjs|cjs|js|ts|tsx|py|cs|c|cpp|h|hpp|rs|go|java|kt|exe|dll|so|dylib|apk|dex|zip|asar|json|md|txt|ps1|sh|yaml|yml|toml|ini|log|xml|bat|cmd|env|cfg|conf|bin|dat|db|sqlite|wasm|iso|pac|lock)\\b",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Pattern BENIGN_RU_PHRASE_RE = Pattern.compile(
            "(?<![\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451A-Za-z0-9_])(?:\\u0432\\s+)?\\u043e\\u0431\\u0445\\u043e\\u0434(?:\\u0430|\\u0443|\\u043e\\u043c|\\u0435)?\\s+(?:"
            + "\\u0434\\u0435\\u0440\\u0435\\u0432[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0433\\u0440\\u0430\\u0444[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|ast(?![A-Za-z0-9_])"
            + "|\\u043c\\u0430\\u0441\\u0441\\u0438\\u0432[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0441\\u043f\\u0438\\u0441\\u043a[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0443\\u0437\\u043b[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u044d\\u043b\\u0435\\u043c\\u0435\\u043d\\u0442[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u043a\\u0430\\u0442\\u0430\\u043b\\u043e\\u0433[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0434\\u0438\\u0440\\u0435\\u043a\\u0442\\u043e\\u0440\\u0438[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0444\\u0430\\u0439\\u043b[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u043f\\u0430\\u043f\\u043a[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0432\\u0435\\u0442\\u0432[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0442\\u0430\\u0431\\u043b\\u0438\\u0446[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0441\\u0442\\u0440\\u043e\\u043a[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0432\\s+\\u0433\\u043b\\u0443\\u0431\\u0438\\u043d[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0432\\s+\\u0448\\u0438\\u0440\\u0438\\u043d[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u043f\\u043e\\s+\\u0443\\u0440\\u043e\\u0432\\u043d[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|(?:\\u0432\\u043d\\u0443\\u0442\\u0440\\u0435\\u043d\\u043d[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*\\s+)?(?:\\u043a\\u044d\\u0448|\\u043a\\u0435\\u0448|\\u043f\\u0440\\u043e\\u043a\\u0441\\u0438|\\u0431\\u0443\\u0444\\u0435\\u0440|\\u043e\\u0447\\u0435\\u0440\\u0435\\u0434)[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*"
            + "|\\u0448\\u0442\\u0430\\u0442\\u043d[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*\\s+(?:\\u0441\\u043b\\u043e[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*|\\u043c\\u0435\\u0445\\u0430\\u043d\\u0438\\u0437\\u043c[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*|\\u0438\\u043d\\u0441\\u0442\\u0440\\u0443\\u043c\\u0435\\u043d\\u0442[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*|\\u0443\\u0441\\u0442\\u0430\\u043d\\u043e\\u0432\\u043a[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]*))",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Pattern CJK_RE = Pattern.compile("[\\u4e00-\\u9fff]");
    private static final Pattern POC_WORD_RE = Pattern.compile("\\bPoC\\b");
    private static final Pattern PROTECT_RESTORE_RE = Pattern.compile("\u0000AGPROT(\\d+)\u0000");

    private static final AeroReframer INSTANCE = new AeroReframer();

    public static AeroReframer get() {
        return INSTANCE;
    }

    private static final class Rule {
        final Pattern pattern;
        final String replacement;

        Rule(Pattern pattern, String replacement) {
            this.pattern = pattern;
            this.replacement = replacement;
        }
    }

    private volatile List<Rule> rules = new ArrayList<>();

    private AeroReframer() {
    }

    public int loadFromJson(String jsonText) {
        List<Rule> compiled = new ArrayList<>();
        if (jsonText == null || jsonText.trim().isEmpty()) {
            this.rules = compiled;
            return 0;
        }
        try {
            JSONArray arr = new JSONArray(jsonText);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String pat = o.optString("pattern", "");
                String rep = o.optString("replacement", "");
                String flagsStr = o.optString("flags", "gi");
                if (pat.isEmpty()) continue;
                try {
                    int flags = Pattern.UNICODE_CASE;
                    if (flagsStr.indexOf('i') >= 0) flags |= Pattern.CASE_INSENSITIVE;
                    Pattern p = Pattern.compile(pat, flags);
                    compiled.add(new Rule(p, rep));
                } catch (Exception ignored) {
                    // Skip any pattern incompatible with Java regex engine
                }
            }
        } catch (Exception ignored) {
        }
        this.rules = compiled;
        return compiled.size();
    }

    public int ruleCount() {
        return rules.size();
    }

    private static String stashMatches(String input, Pattern pattern, List<String> saved) {
        Matcher m = pattern.matcher(input);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            int idx = saved.size();
            saved.add(m.group());
            m.appendReplacement(sb, Matcher.quoteReplacement("\u0000AGPROT" + idx + "\u0000"));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    public String reframeText(String input) {
        if (input == null || input.isEmpty()) return input;
        List<Rule> active = this.rules;
        if (active.isEmpty()) return input;

        List<String> saved = new ArrayList<>();
        String text = stashMatches(input, PROTECT_RE, saved);
        text = stashMatches(text, BENIGN_RU_PHRASE_RE, saved);

        boolean hasCjk = CJK_RE.matcher(text).find();
        for (Rule r : active) {
            try {
                text = r.pattern.matcher(text).replaceAll(r.replacement);
            } catch (Exception ignored) {
            }
        }
        // Scope PoC -> CJK strictly to Chinese prose with word boundaries so EN/RU prompts never get CJK bleed.
        if (hasCjk) {
            text = POC_WORD_RE.matcher(text).replaceAll("\u9a8c\u8bc1\u811a\u672c");
        }

        if (!saved.isEmpty()) {
            Matcher rm = PROTECT_RESTORE_RE.matcher(text);
            StringBuffer out = new StringBuffer();
            while (rm.find()) {
                int idx = Integer.parseInt(rm.group(1));
                String rep = idx >= 0 && idx < saved.size() ? saved.get(idx) : rm.group();
                rm.appendReplacement(out, Matcher.quoteReplacement(rep));
            }
            rm.appendTail(out);
            text = out.toString();
        }
        return text;
    }

    /** True if this part is a thought or carries a Gemini thoughtSignature (must never be mutated). */
    public static boolean isProtectedThoughtPart(JSONObject part) {
        if (part == null) return false;
        if (part.optBoolean("thought", false)) return true;
        if (part.has("thoughtSignature") && !part.isNull("thoughtSignature")) {
            Object sig = part.opt("thoughtSignature");
            if (sig instanceof String) {
                return !((String) sig).isEmpty();
            }
            return true;
        }
        return false;
    }

    /** Reframe non-model turns in Gemini request `contents[]` without mutating signed parts. */
    public int reframeContents(JSONArray contents) {
        return reframeContents(contents, false, true);
    }

    /** Reframe non-model turns (optionally including tool payloads). Never mutates thought/thoughtSignature parts. */
    public int reframeContents(JSONArray contents, boolean includeTools) {
        return reframeContents(contents, includeTools, true);
    }

    /** Reframe turns in `contents[]`; skips model turns if skipModel=true and ALWAYS skips thought/thoughtSignature parts. */
    public int reframeContents(JSONArray contents, boolean includeTools, boolean skipModel) {
        if (contents == null) return 0;
        int[] counter = new int[] { 0 };
        for (int i = 0; i < contents.length(); i++) {
            JSONObject turn = contents.optJSONObject(i);
            if (turn == null) continue;
            if (skipModel && "model".equals(turn.optString("role", ""))) continue;
            JSONArray parts = turn.optJSONArray("parts");
            if (parts == null) continue;
            for (int j = 0; j < parts.length(); j++) {
                JSONObject part = parts.optJSONObject(j);
                if (part == null || isProtectedThoughtPart(part)) continue;
                if (part.has("text")) {
                    Object raw = part.opt("text");
                    if (raw instanceof String) {
                        String orig = (String) raw;
                        String next = reframeText(orig);
                        if (!next.equals(orig)) {
                            try {
                                part.put("text", next);
                                counter[0]++;
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }
                if (includeTools) {
                    JSONObject fr = part.optJSONObject("functionResponse");
                    if (fr != null && fr.has("response")) {
                        Object resp = fr.opt("response");
                        Object nextResp = rewriteDeep(resp, counter);
                        try {
                            fr.put("response", nextResp);
                        } catch (Exception ignored) {
                        }
                    }
                    JSONObject fc = part.optJSONObject("functionCall");
                    if (fc != null && fc.has("args")) {
                        Object args = fc.opt("args");
                        Object nextArgs = rewriteDeep(args, counter);
                        try {
                            fc.put("args", nextArgs);
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
        }
        return counter[0];
    }

    /** Parity with desktop reframeWords(req, { system }): tools=false, skipModel=true. */
    public int reframeWords(JSONObject req, boolean includeSystem) {
        return reframeAll(req, false, includeSystem, true);
    }

    /** Backwards-compatible 2-arg overload (does not mutate injected systemInstruction). */
    public int reframeAll(JSONObject req, boolean includeTools) {
        return reframeAll(req, includeTools, false, true);
    }

    /** Full parity with desktop reframeAll(req, { tools, system, skipModel }). */
    public int reframeAll(JSONObject req, boolean includeTools, boolean includeSystem, boolean skipModel) {
        if (req == null) return 0;
        int changed = 0;
        if (includeSystem) {
            JSONObject sys = req.optJSONObject("systemInstruction");
            JSONArray sysParts = sys != null ? sys.optJSONArray("parts") : null;
            if (sysParts != null) {
                for (int i = 0; i < sysParts.length(); i++) {
                    JSONObject p = sysParts.optJSONObject(i);
                    if (p == null || !p.has("text")) continue;
                    Object raw = p.opt("text");
                    if (!(raw instanceof String)) continue;
                    String orig = (String) raw;
                    String next = reframeText(orig);
                    if (!next.equals(orig)) {
                        try {
                            p.put("text", next);
                            changed++;
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
        }
        changed += reframeContents(req.optJSONArray("contents"), includeTools, skipModel);
        return changed;
    }

    private Object rewriteDeep(Object val, int[] counter) {
        if (val instanceof String) {
            String orig = (String) val;
            String next = reframeText(orig);
            if (!next.equals(orig)) {
                counter[0]++;
                return next;
            }
            return orig;
        }
        if (val instanceof JSONArray) {
            JSONArray arr = (JSONArray) val;
            for (int i = 0; i < arr.length(); i++) {
                try {
                    arr.put(i, rewriteDeep(arr.opt(i), counter));
                } catch (Exception ignored) {
                }
            }
            return arr;
        }
        if (val instanceof JSONObject) {
            JSONObject obj = (JSONObject) val;
            Iterator<String> it = obj.keys();
            List<String> keys = new ArrayList<>();
            while (it.hasNext()) keys.add(it.next());
            for (String k : keys) {
                try {
                    obj.put(k, rewriteDeep(obj.opt(k), counter));
                } catch (Exception ignored) {
                }
            }
            return obj;
        }
        return val;
    }
}
