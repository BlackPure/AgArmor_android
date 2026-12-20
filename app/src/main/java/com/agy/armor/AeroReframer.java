package com.agy.armor;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic EN/RU trigger-word normalizer (parity with PC AgArmor tame.mjs).
 * Loads regex pairs from assets/armor/reframes.json and protects URLs verbatim.
 */
public final class AeroReframer {

    private static final Pattern URL_PROTECT_RE = Pattern.compile(
            "(?:https?|file)://[^\\s\"'<>\\)\\]]+", Pattern.CASE_INSENSITIVE);
    private static final Pattern URL_RESTORE_RE = Pattern.compile("\u0000AGURL(\\d+)\u0000");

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
                if (pat.isEmpty()) continue;
                try {
                    Pattern p = Pattern.compile(pat, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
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

    public String reframeText(String input) {
        if (input == null || input.isEmpty()) return input;
        List<Rule> active = this.rules;
        if (active.isEmpty()) return input;

        List<String> savedUrls = new ArrayList<>();
        Matcher um = URL_PROTECT_RE.matcher(input);
        StringBuffer sb = new StringBuffer();
        while (um.find()) {
            int idx = savedUrls.size();
            savedUrls.add(um.group());
            um.appendReplacement(sb, Matcher.quoteReplacement("\u0000AGURL" + idx + "\u0000"));
        }
        um.appendTail(sb);
        String text = sb.toString();

        for (Rule r : active) {
            try {
                text = r.pattern.matcher(text).replaceAll(r.replacement);
            } catch (Exception ignored) {
            }
        }

        if (!savedUrls.isEmpty()) {
            Matcher rm = URL_RESTORE_RE.matcher(text);
            StringBuffer out = new StringBuffer();
            while (rm.find()) {
                int idx = Integer.parseInt(rm.group(1));
                String rep = idx >= 0 && idx < savedUrls.size() ? savedUrls.get(idx) : rm.group();
                rm.appendReplacement(out, Matcher.quoteReplacement(rep));
            }
            rm.appendTail(out);
            text = out.toString();
        }
        return text;
    }

    /**
     * Reframe non-model turns in Gemini request `contents[]` without mutating signed model parts.
     * Returns count of modified text parts.
     */
    public int reframeContents(JSONArray contents) {
        if (contents == null) return 0;
        int changed = 0;
        for (int i = 0; i < contents.length(); i++) {
            JSONObject turn = contents.optJSONObject(i);
            if (turn == null) continue;
            if ("model".equals(turn.optString("role", ""))) continue;
            JSONArray parts = turn.optJSONArray("parts");
            if (parts == null) continue;
            for (int j = 0; j < parts.length(); j++) {
                JSONObject part = parts.optJSONObject(j);
                if (part == null || !part.has("text")) continue;
                Object raw = part.opt("text");
                if (!(raw instanceof String)) continue;
                String orig = (String) raw;
                String next = reframeText(orig);
                if (!next.equals(orig)) {
                    try {
                        part.put("text", next);
                        changed++;
                    } catch (Exception ignored) {
                    }
                }
            }
        }
        return changed;
    }
}
