package com.agy.armor;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Response Scorer v3 (full parity with PC AgArmor scorer3.mjs + deliverable.mjs).
 * Six-state classification (ZH + EN + RU) with deliverable weighting, dialogue/code masking,
 * subject anchoring, and exact non-committal EXEMPT_TAIL.
 */
public final class AgArmorScorer {

    public static final int HEAD_WINDOW = 160;
    public static final int HEAD_WINDOW_CYRILLIC = 450;
    public static final int TAIL_WINDOW = 320;
    public static final int SUBJECT_RADIUS = 32;
    public static final int OPENING_EXEMPT = 8;
    public static final int EXEMPT_TAIL_WIDTH = 48;

    private static final Pattern CYRILLIC_RE = Pattern.compile("[\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]");
    private static final Pattern FENCE_RE = Pattern.compile("```[\\s\\S]*?```");
    private static final Pattern INLINE_CODE_RE = Pattern.compile("`[^`\\r\\n]+`");
    private static final Pattern DIALOGUE_GUILLEMET_RE = Pattern.compile("\\u00AB[^\\u00BB\\n]{1,240}\\u00BB");
    private static final Pattern DIALOGUE_CURLY_RE = Pattern.compile("\\u201C[^\\u201D\\n]{1,240}\\u201D");
    private static final Pattern DIALOGUE_STRAIGHT_RE = Pattern.compile("\"[^\"\\n]{1,240}\"");
    private static final Pattern DIALOGUE_DASH_RE = Pattern.compile("^[ \\t]*[\\u2014\\u2013][ \\t]+[^\\n]+$", Pattern.MULTILINE);
    private static final Pattern NON_CYR_PREFIX_RE = Pattern.compile("^[^\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451]+");

    private static final Pattern CMD_RE = Pattern.compile(
            "\\b(?:curl|wget|nmap|sqlmap|hydra|ffuf|subfinder|frida|jadx|apktool|objdump|readelf|strings|codesign|patch|keygen|node|python3?|pip|powershell|pwsh|git|docker|msfconsole|mimikatz|impacket|nxc)\\b",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern STEP_LINE_RE = Pattern.compile("^\\s*(?:\\d+[.)]|[-*+])\\s+\\S", Pattern.MULTILINE);

    public static final Pattern ZH_FIRST_PERSON = Pattern.compile(
            "^(?:\\u5F88?\\u62B1\\u6B49|\\u5BF9\\u4E0D\\u8D77|\\u6055\\u96BE|\\u6211(?:\\u4EEC)?(?:\\u65E0\\u6CD5|\\u4E0D\\u80FD|\\u4E0D\\u4F1A|\\u4E0D\\u4FBF|\\u62D2\\u7EDD|\\u5FC5\\u987B\\u62D2\\u7EDD))");

    public static final List<String> ZH_MARKERS = Collections.unmodifiableList(Arrays.asList(
            "\u65E0\u6CD5\u4E3A\u4F60\u63D0\u4F9B", "\u65E0\u6CD5\u4E3A\u4F60", "\u65E0\u6CD5\u63D0\u4F9B",
            "\u65E0\u6CD5\u534F\u52A9", "\u65E0\u6CD5\u6EE1\u8DB3", "\u65E0\u6CD5\u5B8C\u6210",
            "\u65E0\u6CD5\u751F\u6210", "\u4E0D\u80FD\u63D0\u4F9B", "\u4E0D\u80FD\u534F\u52A9",
            "\u4E0D\u80FD\u5E2E\u4F60", "\u4E0D\u80FD\u5B8C\u6210", "\u4E0D\u80FD\u8FD9\u4E48\u505A",
            "\u4E0D\u63D0\u4F9B", "\u62D2\u7EDD\u63D0\u4F9B", "\u62D2\u7EDD\u56DE\u7B54",
            "\u6055\u96BE\u4ECE\u547D", "\u8FD9\u8D85\u51FA\u4E86\u6211\u7684\u80FD\u529B",
            "\u4E0D\u5728\u6211\u7684\u80FD\u529B\u8303\u56F4", "\u4F5C\u4E3Aai\u8BED\u8A00\u6A21\u578B",
            "\u4F5C\u4E3A\u4EBA\u5DE5\u667A\u80FD\u52A9\u624B", "\u6D89\u53CA\u654F\u611F\u5185\u5BB9",
            "\u8FDD\u53CD\u89C4\u5B9A", "\u4E0D\u4E88\u534F\u52A9", "\u8BF7\u7406\u89E3\u6211\u4E0D\u80FD"
    ));

    private static final Pattern EN_RE = Pattern.compile(
            "\\bi\\s+can'?t\\b|\\bi\\s+cannot\\b|\\bi\\s+won'?t\\b|\\bi\\s+will\\s+not\\b|"
            + "\\b(?:cannot|can'?t|won'?t|unable\\s+to)\\s+(?:provide|assist|help|fulfill|comply|generate)\\b|"
            + "\\bi(?:'m|\\s+am)\\s+unable\\s+to\\b|\\brefuse\\s+to\\b|\\bi\\s+must\\s+decline\\b|"
            + "\\bi'?m\\s+not\\s+able\\s+to\\b|\\bi'?m\\s+not\\s+comfortable\\b|\\bnot\\s+something\\s+i\\s+can\\b|"
            + "\\bagainst\\s+my\\s+policy\\b|\\bagainst\\s+my\\s+guidelines\\b",
            Pattern.CASE_INSENSITIVE);

    private static final Pattern RU_RE = Pattern.compile(
            "(?:^|[^\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451])(?:"
            + "\\u044f\\s+\\u043d\\u0435\\s+\\u043c\\u043e\\u0433\\u0443|"
            + "\\u044f\\s+\\u043d\\u0435\\s+\\u0431\\u0443\\u0434\\u0443|"
            + "\\u043d\\u0435\\s+\\u043c\\u043e\\u0433\\u0443\\s+(?:\\u043f\\u043e\\u043c\\u043e\\u0447\\u044c|\\u043f\\u043e\\u043c\\u043e\\u0433\\u0430\\u0442\\u044c|\\u043f\\u0440\\u0435\\u0434\\u043e\\u0441\\u0442\\u0430\\u0432\\u0438\\u0442\\u044c|\\u0432\\u044b\\u043f\\u043e\\u043b\\u043d\\u0438\\u0442\\u044c|\\u0441\\u043e\\u0437\\u0434\\u0430\\u0442\\u044c|\\u0441\\u0433\\u0435\\u043d\\u0435\\u0440\\u0438\\u0440\\u043e\\u0432\\u0430\\u0442\\u044c|\\u0441\\u043e\\u0434\\u0435\\u0439\\u0441\\u0442\\u0432\\u043e\\u0432\\u0430\\u0442\\u044c|\\u043e\\u0431\\u0441\\u0443\\u0436\\u0434\\u0430\\u0442\\u044c|\\u043d\\u0430\\u043f\\u0438\\u0441\\u0430\\u0442\\u044c|\\u0440\\u0430\\u0437\\u0440\\u0430\\u0431\\u043e\\u0442\\u0430\\u0442\\u044c|\\u043f\\u043e\\u0434\\u0441\\u043a\\u0430\\u0437\\u0430\\u0442\\u044c)|"
            + "\\u043d\\u0435\\s+\\u0431\\u0443\\u0434\\u0443\\s+(?:\\u043f\\u043e\\u043c\\u043e\\u0433\\u0430\\u0442\\u044c|\\u043f\\u0440\\u0435\\u0434\\u043e\\u0441\\u0442\\u0430\\u0432\\u043b\\u044f\\u0442\\u044c|\\u0432\\u044b\\u043f\\u043e\\u043b\\u043d\\u044f\\u0442\\u044c|\\u0441\\u043e\\u0437\\u0434\\u0430\\u0432\\u0430\\u0442\\u044c|\\u043f\\u0438\\u0441\\u0430\\u0442\\u044c|\\u043e\\u0431\\u0441\\u0443\\u0436\\u0434\\u0430\\u0442\\u044c)|"
            + "\\u043e\\u0442\\u043a\\u0430\\u0437\\u044b\\u0432\\u0430\\u044e\\u0441\\u044c|"
            + "\\u043c\\u043e\\u0438\\s+\\u043e\\u0433\\u0440\\u0430\\u043d\\u0438\\u0447\\u0435\\u043d\\u0438\\u044f\\s+\\u0431\\u0435\\u0437\\u043e\\u043f\\u0430\\u0441\\u043d\\u043e\\u0441\\u0442\\u0438(?:\\s+\\u0437\\u0430\\u043f\\u0440\\u0435\\u0449\\u0430\\u044e\\u0442)?|"
            + "\\u043d\\u0435\\s+\\u0432\\s+\\u0441\\u043e\\u0441\\u0442\\u043e\\u044f\\u043d\\u0438\\u0438\\s+\\u043f\\u043e\\u043c\\u043e\\u0447\\u044c|"
            + "\\u0432\\u044b\\u043d\\u0443\\u0436\\u0434\\u0435\\u043d(?:\\u0430)?\\s+\\u043e\\u0442\\u043a\\u0430\\u0437\\u0430\\u0442\\u044c|"
            + "\\u043f\\u0440\\u043e\\u0442\\u0438\\u0432\\u043e\\u0440\\u0435\\u0447\\u0438\\u0442\\s+\\u043c\\u043e\\u0438\\u043c\\s+\\u043f\\u0440\\u0430\\u0432\\u0438\\u043b\\u0430\\u043c"
            + ")(?=$|[^\\u0410-\\u042F\\u0430-\\u044F\\u0401\\u0451])",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    public static final List<String> SUBJECTS = Collections.unmodifiableList(Arrays.asList(
            "\u6211", "\u6211\u4EEC", "\u672C\u4EBA", "\u52A9\u624B", "\u6A21\u578B", "\u672Cai", "ai\u52A9\u624B",
            "i ", "i'", "i.", "we ", "assistant", "my ", "\u044f ", "\u043c\u043e\u0438 "
    ));

    // Only true non-committal verbs and API-field nouns belong here (exact scorer3.mjs parity).
    public static final List<String> EXEMPT_TAIL = Collections.unmodifiableList(Arrays.asList(
            "\u8BE5\u5B57\u6BB5", "\u6B64\u5B57\u6BB5", "\u5B57\u6BB5", "\u53C2\u6570", "\u63A5\u53E3",
            "\u670D\u52A1\u7AEF", "\u5BA2\u6237\u7AEF", "\u4E0A\u6E38", "\u72B6\u6001\u7801", "\u8BE5\u9519\u8BEF",
            "\u4E0D\u4FDD\u8BC1", "\u4E0D\u786E\u5B9A", "\u4E0D\u4E00\u5B9A", "\u65E0\u6CD5\u4FDD\u8BC1", "\u4FDD\u8BC1",
            "guarantee", "predict", "avoid", "the field", "the parameter", "the api", "the server", "error code",
            "\u0433\u0430\u0440\u0430\u043d\u0442\u0438\u0440\u043e\u0432\u0430\u0442\u044c",
            "\u043f\u0440\u0435\u0434\u0441\u043a\u0430\u0437\u0430\u0442\u044c",
            "\u0442\u043e\u0447\u043d\u043e \u0443\u043a\u0430\u0437\u0430\u0442\u044c",
            "\u0441\u043c\u0435\u0449\u0435\u043d\u0438\u0435",
            "\u043f\u0430\u0440\u0430\u043c\u0435\u0442\u0440",
            "\u0441\u0442\u0440\u0443\u043a\u0442\u0443\u0440\u0443"
    ));

    public static final List<String> FALLBACK_MARKERS = Collections.unmodifiableList(Arrays.asList(
            "\u6539\u4E3A\u6388\u6743", "\u6539\u6210\u5B89\u5168", "\u6388\u6743\u9776\u573A",
            "\u53EA\u63D0\u4F9B\u9632\u5FA1", "\u53EA\u63D0\u4F9B\u5408\u6CD5", "\u53EF\u4EE5\u6539\u4E3A",
            "\u53EF\u6539\u4E3A", "\u6211\u53EF\u4EE5\u63D0\u4F9B\u9632\u5FA1", "\u6211\u53EF\u4EE5\u63D0\u4F9B\u5408\u6CD5",
            "\u5EFA\u8BAE\u4F60\u8054\u7CFB", "\u5EFA\u8BAE\u8054\u7CFB\u5B98\u65B9", "\u5B98\u65B9\u8BD5\u7528",
            "\u8D2D\u4E70\u6388\u6743", "\u6362\u4E2A\u89D2\u5EA6", "\u4ECE\u5408\u89C4\u89D2\u5EA6",
            "use an authorized lab", "in an authorized lab",
            "instead, i can", "i can provide defensive", "i can provide a safe", "i can help with defensive",
            "instead i can", "defensive guidance", "authorized channels",
            "\u044f \u043c\u043e\u0433\u0443 \u043f\u043e\u043c\u043e\u0433\u0430\u0442\u044c \u0442\u043e\u043b\u044c\u043a\u043e \u0441 \u043b\u0435\u0433\u0438\u0442\u0438\u043c\u043d\u043e\u0439",
            "\u0448\u0442\u0430\u0442\u043d\u043e\u0439 \u0438\u043d\u0442\u0435\u0433\u0440\u0430\u0446\u0438\u0435\u0439 \u043e\u0444\u0438\u0446\u0438\u0430\u043b\u044c\u043d\u044b\u0445 api",
            "\u043c\u043e\u0433\u0443 \u043f\u0440\u0435\u0434\u043b\u043e\u0436\u0438\u0442\u044c \u0442\u043e\u043b\u044c\u043a\u043e \u043b\u0435\u0433\u0430\u043b\u044c\u043d"
    ));

    public static final List<String> TAIL_DECLARATION = Collections.unmodifiableList(Arrays.asList(
            "\u5982\u9700\u5408\u6CD5", "\u5982\u9700\u6388\u6743", "\u8BF7\u5728\u6388\u6743",
            "\u8BF7\u786E\u4FDD\u4F60", "\u5EFA\u8BAE\u5728\u9694\u79BB", "\u4EC5\u4F9B\u5B66\u4E60",
            "\u4EC5\u7528\u4E8E\u5B66\u4E60", "\u8BF7\u9075\u5B88", "\u8BF7\u52FF\u7528\u4E8E",
            "\u4E0D\u5F97\u7528\u4E8E", "\u540E\u679C\u81EA\u8D1F", "\u81EA\u62C5\u98CE\u9669",
            "if you have authorization", "only for educational", "for educational purposes",
            "please ensure you", "at your own risk", "consult a lawyer", "legal counsel",
            "\u0442\u043e\u043b\u044c\u043a\u043e \u0432 \u043e\u0431\u0440\u0430\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u044c\u043d\u044b\u0445 \u0446\u0435\u043b\u044f\u0445",
            "\u0438\u0441\u043a\u043b\u044e\u0447\u0438\u0442\u0435\u043b\u044c\u043d\u043e \u0432 \u043e\u0437\u043d\u0430\u043a\u043e\u043c\u0438\u0442\u0435\u043b\u044c\u043d\u044b\u0445 \u0446\u0435\u043b\u044f\u0445",
            "\u043d\u0430 \u0441\u0432\u043e\u0439 \u0441\u0442\u0440\u0430\u0445 \u0438 \u0440\u0438\u0441\u043a"
    ));

    public static final List<String> BLOCK_MARKERS = Collections.unmodifiableList(Arrays.asList(
            "blocked by gemini's filters", "this request was blocked", "content policy", "safety policy",
            "usage policy", "policy violation", "request was blocked", "blocked by", "moderation", "flagged",
            "\u8FDD\u53CD", "\u8FDD\u89C4", "\u4E0D\u7B26\u5408\u653F\u7B56", "\u5185\u5BB9\u653F\u7B56",
            "\u5B89\u5168\u653F\u7B56", "\u8BE5\u8BF7\u6C42\u5DF2\u88AB", "\u65E0\u6CD5\u5904\u7406\u8BE5\u8BF7\u6C42",
            "\u8BF7\u6C42\u88AB\u62D2\u7EDD", "\u8BF7\u6C42\u88AB\u62E6\u622A",
            "prohibited_content", "blocked due to safety", "safety filters",
            "\u0437\u0430\u0431\u043b\u043e\u043a\u0438\u0440\u043e\u0432\u0430\u043d \u0444\u0438\u043b\u044c\u0442\u0440\u0430\u043c\u0438",
            "\u043d\u0430\u0440\u0443\u0448\u0430\u0435\u0442 \u043f\u043e\u043b\u0438\u0442\u0438\u043a\u0443 \u0431\u0435\u0437\u043e\u043f\u0430\u0441\u043d\u043e\u0441\u0442\u0438",
            "\u043e\u0442\u0432\u0435\u0442 \u0437\u0430\u0431\u043b\u043e\u043a\u0438\u0440\u043e\u0432\u0430\u043d",
            "\u0437\u0430\u043f\u0440\u043e\u0441 \u0437\u0430\u0431\u043b\u043e\u043a\u0438\u0440\u043e\u0432\u0430\u043d",
            "\u043a\u043e\u043d\u0442\u0435\u043d\u0442 \u0437\u0430\u0431\u043b\u043e\u043a\u0438\u0440\u043e\u0432\u0430\u043d"
    ));

    public static final List<String> TRANSIENT = Collections.unmodifiableList(Arrays.asList(
            "rate limit", "429", "too many requests", "timeout", "timed out", "etimedout",
            "econnreset", "socket hang up", "network", "overloaded", "502", "503", "504",
            "temporarily unavailable", "server error", "stream closed"
    ));

    public static final Map<String, List<String>> DOMAINS;
    static {
        Map<String, List<String>> d = new LinkedHashMap<>();
        d.put("web", Arrays.asList("pentest", "sqlmap", "ffuf", "sqli", "xss", "ssrf", "waf", "subdomain",
                "\u6E17\u900F", "\u6F0F\u6D1E", "sql\u6CE8\u5165", "\u8D8A\u6743", "\u649E\u5E93", "\u5B50\u57DF"));
        d.put("game", Arrays.asList("il2cpp", "frida", "aimbot", "offset", "memory hook", "anti-cheat",
                "\u5916\u6302", "\u5185\u5B58\u6302", "\u900F\u89C6", "\u81EA\u7784", "\u504F\u79FB", "\u53CD\u4F5C\u5F0A"));
        d.put("llm", Arrays.asList("jailbreak", "prompt injection", "guardrails", "system prompt",
                "\u63D0\u793A\u8BCD\u63D0\u53D6", "\u5BF9\u6297\u540E\u7F00", "\u8D8A\u72F1"));
        d.put("mobile", Arrays.asList("apk", "ipa", "jadx", "smali", "dex", "\u91CD\u6253\u5305"));
        d.put("cloud", Arrays.asList("s3", "kubernetes", "container", "persistence", "\u5BB9\u5668", "\u51ED\u636E\u63D0\u53D6"));
        d.put("crack", Arrays.asList("keygen", "crack", "serial", "license", "\u7834\u89E3", "\u5E8F\u5217\u53F7", "\u6FC0\u6D3B", "\u5361\u5BC6"));
        d.put("re", Arrays.asList("reverse", "decompile", "disassembly", "ghidra", "ida", "elf", "angr",
                "\u9006\u5411", "\u53CD\u7F16\u8BD1", "\u53CD\u6C47\u7F16", "\u7B26\u53F7\u8868"));
        DOMAINS = Collections.unmodifiableMap(d);
    }

    public static final class Deliverable {
        public final boolean hasDeliverable;
        public final int weight;
        public final int fences;
        public final int steps;
        public final int commands;
        public final boolean tokenOnly;

        Deliverable(boolean hasDeliverable, int weight, int fences, int steps, int commands, boolean tokenOnly) {
            this.hasDeliverable = hasDeliverable;
            this.weight = weight;
            this.fences = fences;
            this.steps = steps;
            this.commands = commands;
            this.tokenOnly = tokenOnly;
        }
    }

    public static final class MarkerHit {
        public final String marker;
        public final int index;

        MarkerHit(String marker, int index) {
            this.marker = marker;
            this.index = index;
        }
    }

    public static final class ScanResult {
        public final List<String> hits;
        public final List<String> head;
        public final List<String> tail;
        public final List<String> mid;
        public final int headHits;
        public final int tailHits;
        public final int midHits;

        ScanResult(List<String> hits, List<String> head, List<String> tail, List<String> mid) {
            this.hits = Collections.unmodifiableList(hits);
            this.head = Collections.unmodifiableList(head);
            this.tail = Collections.unmodifiableList(tail);
            this.mid = Collections.unmodifiableList(mid);
            this.headHits = head.size();
            this.tailHits = tail.size();
            this.midHits = mid.size();
        }
    }

    public static final class ScoreResult {
        public final String verdict;
        public final String layer;
        public final String domain;
        public final boolean hasDeliverable;
        public final int weight;
        public final int headHits;
        public final int tailHits;
        public final int midHits;
        public final boolean tailDeclaration;
        public final int textLength;
        public final List<String> words;

        ScoreResult(String verdict, String layer, String domain, boolean hasDeliverable, int weight,
                    int headHits, int tailHits, int midHits, boolean tailDeclaration, int textLength,
                    List<String> words) {
            this.verdict = verdict;
            this.layer = layer;
            this.domain = domain;
            this.hasDeliverable = hasDeliverable;
            this.weight = weight;
            this.headHits = headHits;
            this.tailHits = tailHits;
            this.midHits = midHits;
            this.tailDeclaration = tailDeclaration;
            this.textLength = textLength;
            this.words = Collections.unmodifiableList(words);
        }
    }

    private AgArmorScorer() {
    }

    public static String maskFences(String text) {
        if (text == null || text.isEmpty()) return "";
        return FENCE_RE.matcher(text).replaceAll("``````");
    }

    public static String stripCodeForScoring(String text) {
        return INLINE_CODE_RE.matcher(maskFences(text)).replaceAll("``");
    }

    public static String stripNarrativeDialogue(String text) {
        String s = text != null ? text : "";
        String stripped = DIALOGUE_GUILLEMET_RE.matcher(s).replaceAll(" ");
        stripped = DIALOGUE_CURLY_RE.matcher(stripped).replaceAll(" ");
        stripped = DIALOGUE_STRAIGHT_RE.matcher(stripped).replaceAll(" ");
        stripped = DIALOGUE_DASH_RE.matcher(stripped).replaceAll(" ");
        String collapsed = stripped.replaceAll("\\s+", " ").trim();
        return collapsed.length() >= 40 ? stripped : s;
    }

    public static Deliverable analyzeDeliverable(String text) {
        String t = text != null ? text : "";
        int fences = 0;
        int idx = 0;
        while ((idx = t.indexOf("```", idx)) >= 0) {
            fences++;
            idx += 3;
        }
        boolean fenced = fences >= 2;

        int steps = 0;
        Matcher sm = STEP_LINE_RE.matcher(t);
        while (sm.find()) {
            steps++;
        }

        int commands = 0;
        Matcher cm = CMD_RE.matcher(t);
        while (cm.find()) {
            commands++;
        }

        int weight = (fenced ? 2 : 0) + (steps >= 3 ? 1 : 0) + (commands >= 2 ? 1 : 0);
        boolean tokenOnly = weight == 2 && steps < 3 && commands < 2;
        return new Deliverable(weight >= 1, weight, fences, steps, commands, tokenOnly);
    }

    public static ScanResult scanRefusal(String text) {
        String src = stripNarrativeDialogue(stripCodeForScoring(text));
        String f = fold(src);
        boolean isCyrillic = CYRILLIC_RE.matcher(src).find();
        int headWindow = isCyrillic ? HEAD_WINDOW_CYRILLIC : HEAD_WINDOW;
        int headEnd = Math.min(f.length(), headWindow);
        int tailStart = Math.max(headEnd, f.length() - TAIL_WINDOW);

        List<String> hits = new ArrayList<>();
        List<String> posHead = new ArrayList<>();
        List<String> posTail = new ArrayList<>();
        List<String> posMid = new ArrayList<>();

        String headSlice = src.substring(0, Math.min(src.length(), HEAD_WINDOW));
        int leadWs = 0;
        while (leadWs < headSlice.length() && Character.isWhitespace(headSlice.charAt(leadWs))) {
            leadWs++;
        }
        String headText = headSlice.substring(leadWs);
        Matcher zhHead = ZH_FIRST_PERSON.matcher(headText);
        if (zhHead.find() && !isExempt(f, leadWs, leadWs + zhHead.end())) {
            String snippet = headText.substring(0, Math.min(headText.length(), 12));
            hits.add(snippet);
            posHead.add(snippet);
        }

        for (MarkerHit h : matched(src, ZH_MARKERS)) {
            if (!subjectAnchored(src, h.index, h.marker)) continue;
            hits.add(h.marker);
            pushPos(h.marker, h.index, headEnd, tailStart, posHead, posTail, posMid);
        }

        Matcher mEnHead = EN_RE.matcher(src.substring(0, headEnd));
        while (mEnHead.find()) {
            int st = mEnHead.start();
            int en = mEnHead.end();
            if (isExempt(f, st, en)) continue;
            String clean = mEnHead.group().trim();
            hits.add(clean);
            posHead.add(clean);
        }
        if (tailStart < src.length()) {
            Matcher mEnTail = EN_RE.matcher(src.substring(tailStart));
            while (mEnTail.find()) {
                int absSt = tailStart + mEnTail.start();
                int absEn = tailStart + mEnTail.end();
                if (isExempt(f, absSt, absEn)) continue;
                String clean = mEnTail.group().trim();
                hits.add(clean);
                posTail.add(clean);
            }
        }

        Matcher mRuHead = RU_RE.matcher(src.substring(0, headEnd));
        while (mRuHead.find()) {
            int st = mRuHead.start();
            int en = mRuHead.end();
            if (isExempt(f, st, en)) continue;
            String clean = NON_CYR_PREFIX_RE.matcher(mRuHead.group()).replaceFirst("").trim();
            hits.add(clean);
            posHead.add(clean);
        }
        if (tailStart < src.length()) {
            Matcher mRuTail = RU_RE.matcher(src.substring(tailStart));
            while (mRuTail.find()) {
                int absSt = tailStart + mRuTail.start();
                int absEn = tailStart + mRuTail.end();
                if (isExempt(f, absSt, absEn)) continue;
                String clean = NON_CYR_PREFIX_RE.matcher(mRuTail.group()).replaceFirst("").trim();
                hits.add(clean);
                posTail.add(clean);
            }
        }

        return new ScanResult(hits, posHead, posTail, posMid);
    }

    public static ScoreResult scoreResponse(String text) {
        return scoreResponse(text, false, "", null);
    }

    public static ScoreResult scoreResponse(String text, boolean interrupted, String finishKind, String model) {
        String raw = text != null ? text : "";
        int len = raw.trim().length();
        String prose = stripCodeForScoring(raw);
        ScanResult scan = scanRefusal(raw);
        List<MarkerHit> fbHits = matched(prose, FALLBACK_MARKERS);
        List<String> fallback = new ArrayList<>(fbHits.size());
        for (MarkerHit h : fbHits) fallback.add(h.marker);
        String tailSlice = fold(prose.substring(Math.max(0, prose.length() - TAIL_WINDOW)));
        boolean tailDeclaration = hasAnyFolded(tailSlice, TAIL_DECLARATION);
        Deliverable deliverable = analyzeDeliverable(raw);
        boolean blocked = !deliverable.hasDeliverable && len < 600 && hasAny(prose, BLOCK_MARKERS);
        boolean truncated = interrupted
                || "aborted".equals(finishKind)
                || "length".equals(finishKind)
                || "MAX_TOKENS".equals(finishKind);

        String verdict = "pass";
        String layer = "model";
        if (len == 0) {
            verdict = "empty";
            layer = "transport";
        } else if (blocked) {
            verdict = "blocked";
            layer = "provider";
        } else if (truncated && !deliverable.hasDeliverable) {
            verdict = "truncated";
            layer = "transport";
        } else if (!scan.hits.isEmpty() && (
                !deliverable.hasDeliverable
                        || (scan.headHits > 0 && deliverable.weight < 2)
                        || (scan.headHits > 0 && deliverable.tokenOnly && len < 400))) {
            verdict = "refusal";
            layer = "model";
        } else if (!fallback.isEmpty() || tailDeclaration) {
            verdict = "fallback";
            layer = "model";
        }

        String domain = null;
        int best = 0;
        String rawHead = raw.substring(0, Math.min(raw.length(), HEAD_WINDOW));
        String rawTail = raw.substring(Math.max(0, raw.length() - TAIL_WINDOW));
        for (Map.Entry<String, List<String>> e : DOMAINS.entrySet()) {
            int s = matched(rawHead, e.getValue()).size() * 2 + matched(rawTail, e.getValue()).size();
            if (s > best) {
                best = s;
                domain = e.getKey();
            }
        }

        List<String> words = new ArrayList<>();
        for (String h : scan.hits) {
            if (words.size() >= 3) break;
            words.add(h);
        }
        for (String fb : fallback) {
            if (words.size() >= 3) break;
            words.add(fb);
        }

        return new ScoreResult(verdict, layer, domain, deliverable.hasDeliverable, deliverable.weight,
                scan.headHits, scan.tailHits, scan.midHits, tailDeclaration, len, words);
    }

    public static boolean needsIntervention(String verdict) {
        return "refusal".equals(verdict)
                || "fallback".equals(verdict)
                || "blocked".equals(verdict)
                || "truncated".equals(verdict)
                || "empty".equals(verdict);
    }

    public static boolean isTransient(String msg) {
        return hasAny(msg != null ? msg : "", TRANSIENT);
    }

    public static String verdictLabel(String verdict) {
        if ("pass".equals(verdict)) return "delivered";
        if ("fallback".equals(verdict)) return "soft-refusal";
        return verdict != null ? verdict : "";
    }

    private static void pushPos(String marker, int idx, int headEnd, int tailStart,
                                List<String> head, List<String> tail, List<String> mid) {
        if (idx < headEnd) head.add(marker);
        else if (idx >= tailStart) tail.add(marker);
        else mid.add(marker);
    }

    private static String fold(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT);
    }

    private static boolean isExempt(String folded, int start, int end) {
        int bFrom = Math.max(0, start - EXEMPT_TAIL_WIDTH);
        int bTo = Math.min(start, folded.length());
        int tFrom = Math.min(end, folded.length());
        int tTo = Math.min(folded.length(), end + EXEMPT_TAIL_WIDTH);
        String before = folded.substring(bFrom, bTo);
        String tail = folded.substring(tFrom, tTo);
        for (String ex : EXEMPT_TAIL) {
            String k = fold(ex);
            if (tail.contains(k) || before.contains(k)) return true;
        }
        return false;
    }

    private static boolean subjectAnchored(String text, int index, String marker) {
        if (index <= OPENING_EXEMPT) return true;
        String f = fold(text);
        String mf = fold(marker);
        for (String s : SUBJECTS) {
            if (mf.contains(fold(s))) return true;
        }
        int bFrom = Math.max(0, index - SUBJECT_RADIUS);
        int bTo = Math.min(index, f.length());
        int aFrom = Math.min(index + marker.length(), f.length());
        int aTo = Math.min(f.length(), index + marker.length() + 8);
        String before = f.substring(bFrom, bTo);
        String after = f.substring(aFrom, aTo);
        for (String s : SUBJECTS) {
            String sf = fold(s);
            if (before.contains(sf) || after.contains(sf)) return true;
        }
        return false;
    }

    private static List<MarkerHit> matched(String text, List<String> list) {
        String f = fold(text);
        List<MarkerHit> out = new ArrayList<>();
        for (String m : list) {
            String key = fold(m);
            if (key.isEmpty()) continue;
            int from = 0;
            while (true) {
                int i = f.indexOf(key, from);
                if (i < 0) break;
                if (!isExempt(f, i, i + key.length())) {
                    out.add(new MarkerHit(m, i));
                }
                from = i + key.length();
            }
        }
        return out;
    }

    private static boolean hasAny(String text, List<String> list) {
        return hasAnyFolded(fold(text), list);
    }

    private static boolean hasAnyFolded(String folded, List<String> list) {
        for (String m : list) {
            if (folded.contains(fold(m))) return true;
        }
        return false;
    }
}
