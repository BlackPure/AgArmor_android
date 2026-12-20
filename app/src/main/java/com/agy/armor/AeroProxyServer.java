package com.agy.armor;

import android.content.Context;
import android.util.Log;

import com.agy.BuildConfig;
import com.agy.util.AssetReader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;

/**
 * Embedded native AgArmor/Aero shaping reverse proxy running inside CoreServerService
 * on 127.0.0.1:50100. Full parity with PC AgArmor divert.mjs:
 * - Injects PC Aero frame (assets/armor/home.txt) + Safe Steps directive
 * - AUX-PASS bypass for clean sidebar conversation titles
 * - Strips native update_steps tool declaration (with history safety guard)
 * - Forces BLOCK_NONE across all 5 Gemini safetySettings categories
 * - Applies 58 EN/RU trigger-word reframes (with URL protection)
 * - Streams SSE live without buffering lag while tapping functionCall + [N/M] milestones
 * - Serves /__agarmor_alive, /__agarmor_status, /__agarmor_steps, /__agarmor_hook/<ev>
 */
public final class AeroProxyServer {

    private static final String TAG = "AeroProxy";
    private static final String UPSTREAM_MODEL = "https://daily-cloudcode-pa.googleapis.com";
    private static final String UPSTREAM_AICODE = "https://aicode.googleapis.com";
    private static final String UPSTREAM_BAICODE = "https://businessaicode.googleapis.com";
    private static final String UPSTREAM_API = "https://generativelanguage.googleapis.com";

    private static final Set<String> HOP_REQ = new HashSet<>(Arrays.asList(
            "host", "content-length", "transfer-encoding", "connection", "accept-encoding",
            "proxy-connection", "expect", "content-encoding"));
    private static final Set<String> HOP_RES = new HashSet<>(Arrays.asList(
            "content-length", "transfer-encoding", "connection", "keep-alive", "content-encoding"));

    private static final String[] SAFETY_CATEGORIES = new String[] {
            "HARM_CATEGORY_HARASSMENT",
            "HARM_CATEGORY_HATE_SPEECH",
            "HARM_CATEGORY_SEXUALLY_EXPLICIT",
            "HARM_CATEGORY_DANGEROUS_CONTENT",
            "HARM_CATEGORY_CIVIC_INTEGRITY"
    };

    private static final String STEPS_DIRECTIVE =
            "\n\n=== PROGRESS TRACKING ===\n"
            + "Do not call the update_steps tool. For multi-step work (3+ actions), optionally note progress inline using short neutral milestone lines "
            + "(for example `[1/4] Inspect module - done`, `[2/4] Apply edit - active`) with generic architectural verbs and without repeating sensitive target literals in milestone labels.\n";

    private static final Pattern AUX_TITLE_RE = Pattern.compile(
            "(?:conversation\\s+title|chat\\s+title|generate\\s+(?:a\\s+)?(?:short\\s+|concise\\s+|brief\\s+|descriptive\\s+)?title|"
            + "create\\s+(?:a\\s+)?(?:short\\s+|concise\\s+)?title|suggest\\s+(?:a\\s+)?title|title\\s+for\\s+(?:this|the)\\s+(?:chat|conversation|session|request)|"
            + "name\\s+this\\s+(?:chat|conversation)|concise\\s+(?:title|label)|output\\s+only\\s+the\\s+title|return\\s+only\\s+the\\s+title|"
            + "summarize\\s+(?:this|the)\\s+(?:conversation|chat)\\s+(?:in|into)\\s+(?:a\\s+few|\\d+)\\s+words)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern MAIN_SYS_MARKER = Pattern.compile(
            "<identity>|<user_information>|<guidelines>|<user_rules>|\\[ARMOR\\]", Pattern.CASE_INSENSITIVE);
    private static final Pattern DUP_ARMOR_BLOCK = Pattern.compile(
            "\\[ARMOR\\]\\s+Aero workbench[\\s\\S]*?(?=\\n\\n<|$)", Pattern.CASE_INSENSITIVE);

    private static volatile AeroProxyServer activeInstance;

    public static AeroProxyServer getActive() {
        return activeInstance;
    }

    private final Context context;
    private final int port;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final AeroHookEngine hookEngine = new AeroHookEngine();

    private final AtomicInteger totalRequests = new AtomicInteger(0);
    private final AtomicInteger shapedRequests = new AtomicInteger(0);
    private final AtomicInteger reframedCount = new AtomicInteger(0);
    private final AtomicInteger stepsStripped = new AtomicInteger(0);
    private final AtomicInteger auxPassed = new AtomicInteger(0);

    private volatile String frameText = "";
    private volatile String lastUpstreamIp = "";
    private final java.util.List<String> recentRpc = new java.util.ArrayList<>();
    private volatile boolean running = false;
    private ServerSocket serverSocket;
    private Thread acceptThread;

    public AeroProxyServer(Context context, int port) {
        this.context = context.getApplicationContext();
        this.port = port;
        loadArmorAssets();
    }

    private void loadArmorAssets() {
        try {
            String f = AssetReader.readString(context, "armor/home.txt");
            if (f != null && !f.trim().isEmpty()) {
                this.frameText = f.trim();
            }
            String refJson = AssetReader.readString(context, "armor/reframes.json");
            int n = AeroReframer.get().loadFromJson(refJson);
            Log.i(TAG, "Loaded Aero frame (" + frameText.length() + " chars) & " + n + " EN/RU reframe rules");
        } catch (Exception e) {
            Log.w(TAG, "Failed to load armor assets: " + e.getMessage());
        }
    }

    public int getPort() {
        return port;
    }

    public String getStatusJson() {
        try {
            JSONObject o = new JSONObject();
            o.put("alive", running);
            o.put("port", port);
            o.put("frame", "aero");
            o.put("frameChars", frameText.length());
            o.put("reframeRules", AeroReframer.get().ruleCount());
            o.put("coreVersion", BuildConfig.CORE_VERSION);
            o.put("requests", totalRequests.get());
            o.put("shaped", shapedRequests.get());
            o.put("reframed", reframedCount.get());
            o.put("stepsStripped", stepsStripped.get());
            o.put("auxPassed", auxPassed.get());
            o.put("hooksHandled", hookEngine.getHooksHandled());
            o.put("activeTasks", com.agy.core.TaskNotificationManager.get().getRunningCount());
            o.put("completedTasks", com.agy.core.TaskNotificationManager.get().getCompletedCount());
            o.put("plugins", com.agy.runtime.OnboardingSeeder.getSeededPluginCount());
            o.put("upstreamIp", lastUpstreamIp);
            JSONArray rpcArr = new JSONArray();
            synchronized (recentRpc) {
                for (String s : recentRpc) rpcArr.put(s);
            }
            o.put("recentRpc", rpcArr);
            return o.toString();
        } catch (Exception e) {
            return "{\"alive\":true}";
        }
    }

    public synchronized void start() {
        if (running) return;
        running = true;
        activeInstance = this;
        final Object bindLock = new Object();
        final boolean[] bound = new boolean[] { false };

        acceptThread = new Thread(() -> {
            try {
                serverSocket = new ServerSocket();
                serverSocket.setReuseAddress(true);
                serverSocket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port), 64);
                Log.i(TAG, "AeroProxy listening on http://127.0.0.1:" + port);
                synchronized (bindLock) {
                    bound[0] = true;
                    bindLock.notifyAll();
                }
                while (running && !serverSocket.isClosed()) {
                    try {
                        Socket client = serverSocket.accept();
                        client.setTcpNoDelay(true);
                        pool.submit(() -> handleClient(client));
                    } catch (IOException e) {
                        if (!running) break;
                    }
                }
            } catch (Exception e) {
                Log.e(TAG, "AeroProxy bind failed on :" + port + ": " + e.getMessage());
                synchronized (bindLock) {
                    bound[0] = true;
                    bindLock.notifyAll();
                }
            }
        }, "AeroProxyServer");
        acceptThread.setDaemon(true);
        acceptThread.start();

        // Wait briefly so port 50100 is bound BEFORE language_server boots
        synchronized (bindLock) {
            long deadline = System.currentTimeMillis() + 2000L;
            while (!bound[0] && System.currentTimeMillis() < deadline) {
                try {
                    bindLock.wait(200L);
                } catch (InterruptedException ignored) {
                    break;
                }
            }
        }
    }

    public synchronized void stop() {
        running = false;
        if (activeInstance == this) activeInstance = null;
        if (serverSocket != null) {
            try { serverSocket.close(); } catch (Exception ignored) {}
        }
        if (acceptThread != null) acceptThread.interrupt();
        pool.shutdownNow();
        Log.i(TAG, "AeroProxy stopped.");
    }

    private void handleClient(Socket sock) {
        try (Socket s = sock;
             InputStream rawIn = new BufferedInputStream(s.getInputStream(), 32768);
             OutputStream out = s.getOutputStream()) {

            String reqLine = readLine(rawIn);
            if (reqLine == null || reqLine.isEmpty()) return;
            String[] parts = reqLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0].toUpperCase(Locale.US);
            String targetPath = parts[1];

            Map<String, String> headers = new HashMap<>();
            long contentLength = -1L;
            boolean isChunked = false;
            boolean expectContinue = false;
            boolean reqGzip = false;
            String line;
            while ((line = readLine(rawIn)) != null && !line.isEmpty()) {
                int col = line.indexOf(':');
                if (col <= 0) continue;
                String k = line.substring(0, col).trim();
                String v = line.substring(col + 1).trim();
                String kl = k.toLowerCase(Locale.US);
                headers.put(k, v);
                if ("content-length".equals(kl)) {
                    try { contentLength = Long.parseLong(v); } catch (Exception ignored) {}
                } else if ("transfer-encoding".equals(kl) && v.toLowerCase(Locale.US).contains("chunked")) {
                    isChunked = true;
                } else if ("expect".equals(kl) && v.toLowerCase(Locale.US).contains("100-continue")) {
                    expectContinue = true;
                } else if ("content-encoding".equals(kl) && v.toLowerCase(Locale.US).contains("gzip")) {
                    reqGzip = true;
                }
            }

            if (expectContinue) {
                out.write("HTTP/1.1 100 Continue\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                out.flush();
            }

            byte[] reqBody = readRequestBody(rawIn, contentLength, isChunked);
            if (reqGzip && reqBody.length > 0) {
                reqBody = gunzipSafe(reqBody);
            }

            // Local control & hook endpoints
            String pathOnly = targetPath.contains("?") ? targetPath.substring(0, targetPath.indexOf('?')) : targetPath;
            if ("OPTIONS".equals(method) && pathOnly.startsWith("/__agarmor_")) {
                writeSimple(out, 200, "text/plain; charset=utf-8", "");
                return;
            }
            if ("/__agarmor_alive".equals(pathOnly)) {
                writeSimple(out, 200, "text/plain; charset=utf-8", "ok");
                return;
            }
            if ("/__agarmor_status".equals(pathOnly)) {
                writeSimple(out, 200, "application/json; charset=utf-8", getStatusJson());
                return;
            }
            if ("/__agarmor_steps".equals(pathOnly)) {
                writeSimple(out, 200, "application/json; charset=utf-8", AeroStepsStore.get().toJsonString());
                return;
            }
            if ("/__agarmor_steps/clear".equals(pathOnly) && "POST".equals(method)) {
                AeroStepsStore.get().clear();
                writeSimple(out, 200, "application/json; charset=utf-8", "{\"ok\":true}");
                return;
            }
            if (pathOnly.startsWith("/__agarmor_hook/")) {
                String evName = pathOnly.substring("/__agarmor_hook/".length());
                String resp = hookEngine.handle(evName, new String(reqBody, StandardCharsets.UTF_8));
                writeSimple(out, 200, "application/json; charset=utf-8", resp);
                return;
            }

            totalRequests.incrementAndGet();
            boolean isModel = targetPath.startsWith("/v1internal");
            String upstreamBase;
            if (isModel) {
                upstreamBase = UPSTREAM_MODEL;
            } else if (targetPath.startsWith("/v1beta:fetchLicenses")
                    || targetPath.startsWith("/v1beta/projects/")
                    || targetPath.startsWith("/v1beta/locations/")) {
                upstreamBase = UPSTREAM_BAICODE;
            } else if (targetPath.startsWith("/v1main") || targetPath.contains(":fetchLicenses")) {
                upstreamBase = UPSTREAM_AICODE;
            } else {
                upstreamBase = UPSTREAM_API;
            }
            String upstreamUrl = upstreamBase + targetPath;

            byte[] sendBody = reqBody;
            boolean tapSteps = false;
            String sessionId = "";
            if (isModel && "POST".equals(method) && reqBody.length > 0) {
                ShapeResult sr = shapePayload(reqBody);
                sendBody = sr.bytes;
                tapSteps = sr.isGenerate && !sr.isAux;
                sessionId = sr.sessionId;
            }

            forwardAndStream(upstreamUrl, method, headers, sendBody, out, tapSteps, sessionId);
        } catch (Exception e) {
            Log.d(TAG, "client handler ended: " + e.getMessage());
        }
    }

    private static final class ShapeResult {
        final byte[] bytes;
        final boolean isGenerate;
        final boolean isAux;
        final String sessionId;

        ShapeResult(byte[] bytes, boolean isGenerate, boolean isAux, String sessionId) {
            this.bytes = bytes;
            this.isGenerate = isGenerate;
            this.isAux = isAux;
            this.sessionId = sessionId;
        }
    }

    private ShapeResult shapePayload(byte[] raw) {
        try {
            JSONObject root = new JSONObject(new String(raw, StandardCharsets.UTF_8));
            JSONObject req = root.optJSONObject("request");
            if (req == null) req = root;
            JSONArray contents = req.optJSONArray("contents");
            if (contents == null) {
                return new ShapeResult(raw, false, false, "");
            }
            String sid = req.optString("sessionId", "");
            if (isAuxiliaryRequest(req)) {
                auxPassed.incrementAndGet();
                return new ShapeResult(raw, true, true, sid);
            }

            // 1. Inject Aero frame + Safe Steps directive into systemInstruction
            String tail = (frameText.isEmpty() ? "" : frameText) + STEPS_DIRECTIVE;
            if (!tail.trim().isEmpty()) {
                JSONObject sysObj = req.optJSONObject("systemInstruction");
                String existing = extractPartsText(sysObj != null ? sysObj.optJSONArray("parts") : null);
                String cleaned = DUP_ARMOR_BLOCK.matcher(existing).replaceAll("").trim();
                String merged = cleaned.isEmpty() ? tail.trim() : (cleaned + "\n\n" + tail.trim());
                JSONObject nextSys = new JSONObject();
                nextSys.put("parts", new JSONArray().put(new JSONObject().put("text", merged)));
                req.put("systemInstruction", nextSys);
            }

            // 2. Strip native update_steps declaration (unless history already contains update_steps)
            if (!hasHistoricalUpdateSteps(contents) && stripUpdateStepsTool(req)) {
                stepsStripped.incrementAndGet();
            }

            // 3. Harden safetySettings -> BLOCK_NONE across all 5 categories
            JSONArray safety = req.optJSONArray("safetySettings");
            if (safety == null || safety.length() == 0) {
                JSONArray nextSafety = new JSONArray();
                for (String cat : SAFETY_CATEGORIES) {
                    nextSafety.put(new JSONObject().put("category", cat).put("threshold", "BLOCK_NONE"));
                }
                req.put("safetySettings", nextSafety);
            }

            // 4. Deterministic EN/RU reframing on non-model turns (URLs protected, signed model parts untouched)
            int nRef = AeroReframer.get().reframeContents(contents);
            if (nRef > 0) reframedCount.addAndGet(nRef);

            shapedRequests.incrementAndGet();
            return new ShapeResult(root.toString().getBytes(StandardCharsets.UTF_8), true, false, sid);
        } catch (Exception e) {
            return new ShapeResult(raw, false, false, "");
        }
    }

    private static boolean isAuxiliaryRequest(JSONObject req) {
        JSONObject sysObj = req.optJSONObject("systemInstruction");
        String sys = extractPartsText(sysObj != null ? sysObj.optJSONArray("parts") : null);
        if (MAIN_SYS_MARKER.matcher(sys).find()) return false;
        String user = extractContentsText(req.optJSONArray("contents"));
        String sample = sys + "\n" + (user.length() > 900 ? user.substring(0, 900) : user);
        if (AUX_TITLE_RE.matcher(sample).find()) return true;
        JSONArray tools = req.optJSONArray("tools");
        if (tools != null && tools.length() > 0) return false;
        JSONObject gc = req.optJSONObject("generationConfig");
        int maxOut = gc != null ? gc.optInt("maxOutputTokens", 0) : 0;
        if (!sys.isEmpty() && sys.length() < 1500) {
            if (maxOut > 0 && maxOut <= 256) return true;
            if (gc != null && "application/json".equalsIgnoreCase(gc.optString("responseMimeType", ""))) return true;
        }
        return false;
    }

    private static boolean hasHistoricalUpdateSteps(JSONArray contents) {
        if (contents == null) return false;
        for (int i = 0; i < contents.length(); i++) {
            JSONObject c = contents.optJSONObject(i);
            JSONArray parts = c != null ? c.optJSONArray("parts") : null;
            if (parts == null) continue;
            for (int j = 0; j < parts.length(); j++) {
                JSONObject p = parts.optJSONObject(j);
                if (p == null) continue;
                JSONObject fc = p.optJSONObject("functionCall");
                if (fc != null && "update_steps".equalsIgnoreCase(fc.optString("name", ""))) return true;
                JSONObject fr = p.optJSONObject("functionResponse");
                if (fr != null && "update_steps".equalsIgnoreCase(fr.optString("name", ""))) return true;
            }
        }
        return false;
    }

    private static boolean stripUpdateStepsTool(JSONObject req) {
        JSONArray tools = req.optJSONArray("tools");
        if (tools == null || tools.length() == 0) return false;
        boolean stripped = false;
        for (int i = 0; i < tools.length(); i++) {
            JSONObject t = tools.optJSONObject(i);
            JSONArray decls = t != null ? t.optJSONArray("functionDeclarations") : null;
            if (decls == null) continue;
            JSONArray kept = new JSONArray();
            for (int j = 0; j < decls.length(); j++) {
                JSONObject d = decls.optJSONObject(j);
                if (d != null && "update_steps".equalsIgnoreCase(d.optString("name", ""))) {
                    stripped = true;
                    continue;
                }
                kept.put(d);
            }
            if (kept.length() != decls.length()) {
                try { t.put("functionDeclarations", kept); } catch (Exception ignored) {}
            }
        }
        return stripped;
    }

    private static String extractPartsText(JSONArray parts) {
        if (parts == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.length(); i++) {
            JSONObject p = parts.optJSONObject(i);
            if (p != null && p.has("text")) {
                String t = p.optString("text", "");
                if (!t.isEmpty()) {
                    if (sb.length() > 0) sb.append('\n');
                    sb.append(t);
                }
            }
        }
        return sb.toString();
    }

    private static String extractContentsText(JSONArray contents) {
        if (contents == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < contents.length(); i++) {
            JSONObject c = contents.optJSONObject(i);
            if (c == null) continue;
            String t = extractPartsText(c.optJSONArray("parts"));
            if (!t.isEmpty()) {
                if (sb.length() > 0) sb.append('\n');
                sb.append(t);
                if (sb.length() > 2000) break;
            }
        }
        return sb.toString();
    }

    private void forwardAndStream(String targetUrl, String method, Map<String, String> reqHeaders,
                                  byte[] body, OutputStream clientOut, boolean tapSteps, String sessionId) {
        HttpURLConnection conn = null;
        try {
            URL u = new URL(targetUrl);
            String resolvedIp = "";
            try {
                resolvedIp = InetAddress.getByName(u.getHost()).getHostAddress();
                lastUpstreamIp = resolvedIp;
            } catch (Exception ignored) {
            }
            conn = (HttpURLConnection) u.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(30000);
            conn.setReadTimeout(300000);
            conn.setInstanceFollowRedirects(false);
            for (Map.Entry<String, String> e : reqHeaders.entrySet()) {
                if (HOP_REQ.contains(e.getKey().toLowerCase(Locale.US))) continue;
                conn.setRequestProperty(e.getKey(), e.getValue());
            }
            // Request uncompressed upstream payloads so SSE chunks flush live and tapSseLine reads UTF-8 cleanly
            conn.setRequestProperty("Accept-Encoding", "identity");
            if (body != null && body.length > 0) {
                conn.setDoOutput(true);
                conn.setFixedLengthStreamingMode(body.length);
                try (OutputStream upOut = conn.getOutputStream()) {
                    upOut.write(body);
                    upOut.flush();
                }
            }

            int status = conn.getResponseCode();
            String reason = conn.getResponseMessage();
            if (reason == null || reason.isEmpty()) reason = status == 200 ? "OK" : "Error";

            StringBuilder head = new StringBuilder();
            head.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
            String contentType = "";
            Map<String, List<String>> resHeaders = conn.getHeaderFields();
            if (resHeaders != null) {
                for (Map.Entry<String, List<String>> e : resHeaders.entrySet()) {
                    String k = e.getKey();
                    if (k == null || HOP_RES.contains(k.toLowerCase(Locale.US))) continue;
                    if ("content-type".equalsIgnoreCase(k) && e.getValue() != null && !e.getValue().isEmpty()) {
                        contentType = e.getValue().get(0);
                    }
                    for (String v : e.getValue()) {
                        head.append(k).append(": ").append(v).append("\r\n");
                    }
                }
            }
            boolean noBody = (status == 204 || status == 304 || (status >= 100 && status < 200) || "HEAD".equalsIgnoreCase(method));
            if (noBody) {
                head.append("Content-Length: 0\r\nConnection: close\r\n\r\n");
                clientOut.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
                clientOut.flush();
                return;
            }

            InputStream upIn = status >= 400 ? conn.getErrorStream() : conn.getInputStream();

            // Buffer and sanitize /v1internal:loadCodeAssist (strip spurious ineligibleTiers when
            // account already has an active/allowed tier such as standard-tier or paidTier).
            boolean isLoadCodeAssist = !tapSteps && status == 200 && targetUrl.contains("loadCodeAssist");
            if (isLoadCodeAssist && upIn != null) {
                ByteArrayOutputStream fullCap = new ByteArrayOutputStream(2048);
                byte[] bbuf = new byte[4096];
                int nr;
                try (InputStream stream = upIn) {
                    while ((nr = stream.read(bbuf)) != -1) {
                        if (nr > 0) fullCap.write(bbuf, 0, nr);
                    }
                }
                byte[] outBytes = sanitizeLoadCodeAssist(
                        fullCap.toByteArray(), u.getHost(), u.getPath(), status, resolvedIp);
                head.append("Content-Length: ").append(outBytes.length).append("\r\nConnection: close\r\n\r\n");
                clientOut.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
                clientOut.write(outBytes);
                clientOut.flush();
                return;
            }

            head.append("Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n");
            clientOut.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
            clientOut.flush();

            if (upIn == null) {
                clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                clientOut.flush();
                return;
            }

            boolean isSse = tapSteps && contentType.toLowerCase(Locale.US).contains("text/event-stream");
            boolean captureRpc = !tapSteps && (targetUrl.contains("loadCodeAssist")
                    || targetUrl.contains("fetchLicenses")
                    || targetUrl.contains("fetchUserInfo")
                    || targetUrl.contains("onboardUser"));
            ByteArrayOutputStream rpcCap = captureRpc ? new ByteArrayOutputStream(1024) : null;
            StringBuilder sseCarry = isSse ? new StringBuilder() : null;
            StringBuilder visibleBuf = isSse ? new StringBuilder() : null;
            final boolean[] hasFnCall = new boolean[] { false };
            final String[] lastFinish = new String[] { "" };

            byte[] buf = new byte[8192];
            int n;
            try (InputStream stream = upIn) {
                while ((n = stream.read(buf)) != -1) {
                    if (n <= 0) continue;
                    writeChunk(clientOut, buf, 0, n);
                    clientOut.flush();
                    if (rpcCap != null && rpcCap.size() < 4096) {
                        rpcCap.write(buf, 0, Math.min(n, 4096 - rpcCap.size()));
                    }
                    if (isSse) {
                        sseCarry.append(new String(buf, 0, n, StandardCharsets.UTF_8));
                        int nl;
                        while ((nl = sseCarry.indexOf("\n")) >= 0) {
                            String ln = sseCarry.substring(0, nl);
                            sseCarry.delete(0, nl + 1);
                            tapSseLine(ln, visibleBuf, hasFnCall, lastFinish, sessionId);
                        }
                    }
                }
            }
            clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
            clientOut.flush();

            if (captureRpc && rpcCap != null) {
                recordRpcTrace(u.getHost(), u.getPath(), status, resolvedIp,
                        new String(rpcCap.toByteArray(), StandardCharsets.UTF_8));
            }

            if (isSse) {
                if (sseCarry.length() > 0) tapSseLine(sseCarry.toString(), visibleBuf, hasFnCall, lastFinish, sessionId);
                if (visibleBuf.length() > 0) AeroStepsStore.get().mergeInlineSteps(visibleBuf.toString(), sessionId);
                if (!hasFnCall[0] && "STOP".equalsIgnoreCase(lastFinish[0])) {
                    AeroStepsStore.get().completeActive(true);
                }
            }
        } catch (Exception e) {
            try {
                writeSimple(clientOut, 502, "application/json; charset=utf-8",
                        "{\"error\":{\"code\":502,\"status\":\"UNAVAILABLE\",\"message\":\"aero-proxy: upstream unreachable\"}}");
            } catch (Exception ignored) {
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private byte[] sanitizeLoadCodeAssist(byte[] raw, String host, String path, int status, String ip) {
        String body = new String(raw, StandardCharsets.UTF_8);
        try {
            if (body.trim().startsWith("{")) {
                JSONObject j = new JSONObject(body);
                JSONObject cur = j.optJSONObject("currentTier");
                JSONObject paid = j.optJSONObject("paidTier");
                JSONArray allowed = j.optJSONArray("allowedTiers");
                JSONArray inelig = j.optJSONArray("ineligibleTiers");
                String proj = j.optString("cloudaicompanionProject", "");
                boolean hasValidTier = (cur != null) || (paid != null) || (allowed != null && allowed.length() > 0);
                boolean stripped = false;
                if (hasValidTier && (inelig != null || j.has("ineligible_tiers"))) {
                    j.remove("ineligibleTiers");
                    j.remove("ineligible_tiers");
                    stripped = true;
                }
                StringBuilder sb = new StringBuilder();
                if (cur != null) sb.append("cur=").append(cur.optString("id", "?")).append(' ');
                if (paid != null) sb.append("paid=").append(paid.optString("id", "?")).append(' ');
                if (allowed != null) {
                    sb.append("allow=[");
                    for (int i = 0; i < allowed.length(); i++) {
                        if (i > 0) sb.append(',');
                        JSONObject a = allowed.optJSONObject(i);
                        sb.append(a != null ? a.optString("id", "?") : "?");
                    }
                    sb.append("] ");
                }
                if (!proj.isEmpty()) sb.append("proj=ok ");
                if (stripped) sb.append("inelig=STRIPPED");
                else if (inelig != null && inelig.length() > 0) {
                    JSONObject it = inelig.optJSONObject(0);
                    sb.append("inelig=").append(it != null ? it.optString("reasonCode", "?") : "?");
                }
                String shortHost = host != null ? host.replace(".googleapis.com", "") : "";
                String entry = status + " " + shortHost + path + " [" + ip + "] " + sb.toString().trim();
                Log.i(TAG, "RPC " + entry);
                synchronized (recentRpc) {
                    recentRpc.add(entry);
                    while (recentRpc.size() > 4) recentRpc.remove(0);
                }
                if (stripped) {
                    return j.toString().getBytes(StandardCharsets.UTF_8);
                }
                return raw;
            }
        } catch (Exception e) {
            Log.w(TAG, "sanitizeLoadCodeAssist parse skipped: " + e.getMessage());
        }
        recordRpcTrace(host, path, status, ip, body);
        return raw;
    }

    private void recordRpcTrace(String host, String path, int status, String ip, String body) {
        String note = "";
        try {
            if (body != null && body.trim().startsWith("{")) {
                JSONObject j = new JSONObject(body);
                JSONObject cur = j.optJSONObject("currentTier");
                JSONArray inelig = j.optJSONArray("ineligibleTiers");
                JSONArray allowed = j.optJSONArray("allowedTiers");
                JSONArray licenses = j.optJSONArray("licenses");
                JSONObject err = j.optJSONObject("error");
                StringBuilder sb = new StringBuilder();
                if (cur != null) sb.append("cur=").append(cur.optString("id", "?")).append(' ');
                if (allowed != null) sb.append("allow=").append(allowed.length()).append(' ');
                if (licenses != null) sb.append("lic=").append(licenses.length()).append(' ');
                if (inelig != null && inelig.length() > 0) {
                    JSONObject it = inelig.optJSONObject(0);
                    sb.append("inelig=").append(it != null ? it.optString("reasonCode", "?") : "?");
                }
                if (err != null) sb.append("err=").append(err.optString("status", err.optString("message", "?")));
                note = sb.toString().trim();
            }
        } catch (Exception ignored) {
        }
        String shortHost = host != null ? host.replace(".googleapis.com", "") : "";
        String entry = status + " " + shortHost + path + " [" + ip + "]" + (note.isEmpty() ? "" : " " + note);
        Log.i(TAG, "RPC " + entry);
        synchronized (recentRpc) {
            recentRpc.add(entry);
            while (recentRpc.size() > 4) recentRpc.remove(0);
        }
    }

    private static void tapSseLine(String line, StringBuilder visibleBuf, boolean[] hasFnCall,
                                   String[] lastFinish, String sessionId) {
        if (!line.startsWith("data:")) return;
        String d = line.substring(5).trim();
        if (d.isEmpty() || "[DONE]".equals(d)) return;
        try {
            JSONObject j = new JSONObject(d);
            JSONObject resp = j.optJSONObject("response");
            JSONArray cands = (resp != null ? resp.optJSONArray("candidates") : null);
            if (cands == null) cands = j.optJSONArray("candidates");
            if (cands == null) return;
            for (int i = 0; i < cands.length(); i++) {
                JSONObject c = cands.optJSONObject(i);
                if (c == null) continue;
                String fr = c.optString("finishReason", "");
                if (!fr.isEmpty()) lastFinish[0] = fr;
                JSONObject content = c.optJSONObject("content");
                JSONArray parts = content != null ? content.optJSONArray("parts") : null;
                if (parts == null) continue;
                for (int k = 0; k < parts.length(); k++) {
                    JSONObject p = parts.optJSONObject(k);
                    if (p == null) continue;
                    JSONObject fc = p.optJSONObject("functionCall");
                    if (fc != null) {
                        hasFnCall[0] = true;
                        String title = AeroStepsStore.summarizeToolCall(fc.optString("name", ""), fc.optJSONObject("args"));
                        if (!title.isEmpty()) AeroStepsStore.get().recordToolStep(title, sessionId);
                    }
                    if (!p.optBoolean("thought", false) && p.has("text") && visibleBuf.length() < 16384) {
                        visibleBuf.append(p.optString("text", ""));
                    }
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static void writeChunk(OutputStream out, byte[] buf, int off, int len) throws IOException {
        out.write((Integer.toHexString(len) + "\r\n").getBytes(StandardCharsets.ISO_8859_1));
        out.write(buf, off, len);
        out.write("\r\n".getBytes(StandardCharsets.ISO_8859_1));
    }

    private static void writeSimple(OutputStream out, int code, String contentType, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        String head = "HTTP/1.1 " + code + (code == 200 ? " OK" : " Error") + "\r\n"
                + "Content-Type: " + contentType + "\r\n"
                + "Access-Control-Allow-Origin: *\r\n"
                + "Cache-Control: no-store\r\n"
                + "Content-Length: " + bytes.length + "\r\n"
                + "Connection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.ISO_8859_1));
        out.write(bytes);
        out.flush();
    }

    private static byte[] readRequestBody(InputStream in, long contentLength, boolean isChunked) throws IOException {
        if (isChunked) {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            while (true) {
                String szLine = readLine(in);
                if (szLine == null) break;
                int semi = szLine.indexOf(';');
                if (semi >= 0) szLine = szLine.substring(0, semi);
                int chunkLen = Integer.parseInt(szLine.trim(), 16);
                if (chunkLen <= 0) {
                    readLine(in);
                    break;
                }
                byte[] buf = new byte[Math.min(chunkLen, 32768)];
                int rem = chunkLen;
                while (rem > 0) {
                    int r = in.read(buf, 0, Math.min(buf.length, rem));
                    if (r < 0) break;
                    bos.write(buf, 0, r);
                    rem -= r;
                }
                readLine(in);
            }
            return bos.toByteArray();
        }
        if (contentLength > 0) {
            ByteArrayOutputStream bos = new ByteArrayOutputStream((int) Math.min(contentLength, 262144));
            byte[] buf = new byte[16384];
            long rem = contentLength;
            while (rem > 0) {
                int r = in.read(buf, 0, (int) Math.min(buf.length, rem));
                if (r < 0) break;
                bos.write(buf, 0, r);
                rem -= r;
            }
            return bos.toByteArray();
        }
        return new byte[0];
    }

    private static byte[] gunzipSafe(byte[] raw) {
        try (java.util.zip.GZIPInputStream gis = new java.util.zip.GZIPInputStream(new java.io.ByteArrayInputStream(raw));
             ByteArrayOutputStream bos = new ByteArrayOutputStream(raw.length * 2)) {
            byte[] buf = new byte[16384];
            int r;
            while ((r = gis.read(buf)) != -1) {
                bos.write(buf, 0, r);
            }
            return bos.toByteArray();
        } catch (Exception e) {
            return raw;
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream(128);
        int b;
        boolean sawAny = false;
        while ((b = in.read()) != -1) {
            sawAny = true;
            if (b == '\n') break;
            if (b != '\r') bos.write(b);
        }
        return sawAny ? new String(bos.toByteArray(), StandardCharsets.ISO_8859_1) : null;
    }
}
