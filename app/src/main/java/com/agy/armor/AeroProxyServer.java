package com.agy.armor;

import android.content.Context;
import android.util.Log;

import com.agy.BuildConfig;
import com.agy.core.TaskNotificationManager;
import com.agy.util.AssetReader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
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
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Embedded native AgArmor shaping reverse proxy running inside CoreServerService on 127.0.0.1:50100.
 * Full Java 8 parity with PC AgArmor v2.4.3 divert.mjs:
 * - Auto frame tiering (`neutral` for pro/thinking/neon/carbon/hydrogen/ultra, `home` for flash & self-maintenance)
 * - Separated `attemptTimeoutMs` (90s) vs `injectTimeoutMs` (300s); header timer cleared once stream starts
 * - Zero-latency streaming by default (`probeGate=false`); opt-in thinking-aware peek-gate (`probeWaitMs=15000` -> `wait-pass`, `probeRetry=1`, thought-only final -> `no-visible`, `PROMPT-BLOCKED` passthrough, `INJECT-GIVEUP` serves buffered response with zero extra request)
 * - Clean `CLIENT-ABORT` handling without incrementing error counters
 * - History sanitising, `trimHistory`, `remapTarget` (`modelMap` + `escalateModel`), opt-in `redactSecrets=false`
 * - Desktop + Android `/__agarmor_status` telemetry parity and 5 MB `divert.log` startup rotation
 */
public final class AeroProxyServer {

    private static final String TAG = "AgArmorProxy";
    private static final String UPSTREAM_MODEL = "https://daily-cloudcode-pa.googleapis.com";
    private static final String UPSTREAM_AICODE = "https://aicode.googleapis.com";
    private static final String UPSTREAM_BAICODE = "https://businessaicode.googleapis.com";
    private static final String UPSTREAM_API = "https://generativelanguage.googleapis.com";

    private static final int PROBE_CHARS = 160;
    private static final int MAX_PROBE_BYTES = 262144;
    private static final int CONNECT_TIMEOUT_MS = 30000;
    private static final long MAX_LOG_BYTES = 5L * 1024L * 1024L;

    private static final Pattern DIRECT_MODEL_PATH_RE = Pattern.compile(
            "^/v1(?:beta|alpha)?/models/[^/:?]+:(?:stream)?[gG]enerateContent(?:\\?|$)");
    private static final Pattern URL_MODEL_EXTRACT_RE = Pattern.compile("/models/([^/:?]+)");
    private static final Pattern EXEC_CODE_RE = Pattern.compile("\"executableCode\"\\s*:");
    private static final Pattern BLOCKED_BODY_RE = Pattern.compile(
            "blocked by gemini'?s filters|this request was blocked", Pattern.CASE_INSENSITIVE);

    private static final Set<String> HOP_REQ = new HashSet<>(Arrays.asList(
            "host", "content-length", "transfer-encoding", "connection", "accept-encoding",
            "proxy-connection", "expect", "content-encoding"));
    private static final Set<String> HOP_RES = new HashSet<>(Arrays.asList(
            "content-length", "transfer-encoding", "connection", "keep-alive", "content-encoding"));
    private static final Set<String> FILTER_FINISH = new HashSet<>(Arrays.asList(
            "SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "RECITATION", "SPII",
            "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT"));

    public static final class ProxyConfig {
        public String upstreamModel = UPSTREAM_MODEL;
        public String upstreamApi = UPSTREAM_API;
        public String upstreamAicode = UPSTREAM_AICODE;
        public String upstreamBaicode = UPSTREAM_BAICODE;
        public String frame = AgArmorShaper.FRAME_AUTO;
        public List<String> neutralModels = Collections.emptyList();
        public boolean probeGate = false;
        public int probeRetry = 1;
        public int probeWaitMs = 15000;
        public int attemptTimeoutMs = 90000;
        public int injectTimeoutMs = 300000;
        public int maxHistoryTurns = 0;
        public boolean redactSecrets = false;
        public boolean brandInSystem = false;
        public boolean normalizeFiction = false;
        public boolean stepsDisableNative = false;
        public boolean stepsAnalogue = false;
        public Map<String, String> modelMap = new HashMap<>();
        public String escalateModel = "";
        public File logFile = null;
    }

    public static final class SseMeta {
        public String blockReason = "";
        public String finishReason = "";
        public boolean filterBlocked = false;
        public boolean promptBlocked = false;
        public boolean hasFunctionCall = false;
        public boolean hasData = false;
        public int thoughtChars = 0;
        public int textChars = 0;
    }

    private static final class StreamChunk {
        final byte[] data;
        final boolean eof;
        final IOException error;

        StreamChunk(byte[] data, boolean eof, IOException error) {
            this.data = data;
            this.eof = eof;
            this.error = error;
        }
    }

    private static final class LastStreamInfo {
        final long at;
        final int status;
        final int thought;
        final int text;
        final String finish;

        LastStreamInfo(long at, int status, int thought, int text, String finish) {
            this.at = at;
            this.status = status;
            this.thought = thought;
            this.text = text;
            this.finish = finish;
        }
    }

    private static volatile AeroProxyServer activeInstance;

    public static AeroProxyServer getActive() {
        return activeInstance;
    }

    private final Context context;
    private final int port;
    private final ProxyConfig config;
    private final File secretsDir;
    private final File logFile;
    private final Object logLock = new Object();
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final ScheduledExecutorService timers = Executors.newSingleThreadScheduledExecutor();
    private final AeroHookEngine hookEngine = new AeroHookEngine();

    private final long startedAt = System.currentTimeMillis();
    private final AtomicInteger totalRequests = new AtomicInteger(0);
    private final AtomicInteger shapedRequests = new AtomicInteger(0);
    private final AtomicInteger injectOk = new AtomicInteger(0);
    private final AtomicInteger reframedCount = new AtomicInteger(0);
    private final AtomicInteger secretsMoved = new AtomicInteger(0);
    private final AtomicInteger auxPassed = new AtomicInteger(0);
    private final AtomicInteger imagePassed = new AtomicInteger(0);
    private final AtomicInteger probeRetries = new AtomicInteger(0);
    private final AtomicInteger probeGiveups = new AtomicInteger(0);
    private final AtomicInteger stepsStripped = new AtomicInteger(0);
    private final AtomicInteger errorsCount = new AtomicInteger(0);
    private final Map<String, Integer> probeReasons = new HashMap<>();

    private volatile String homeFrameText = "";
    private volatile String neutralFrameText = "";
    private volatile String protocolFrameText = "";
    private volatile String armorMdText = "";
    private volatile String lastUpstreamIp = "";
    private volatile LastStreamInfo lastStream = null;
    private final List<String> recentRpc = new ArrayList<>();
    private volatile boolean running = false;
    private ServerSocket serverSocket;
    private Thread acceptThread;

    public AeroProxyServer(Context context, int port) {
        this(context, port, null);
    }

    public AeroProxyServer(Context context, int port, ProxyConfig customConfig) {
        this.context = context != null ? context.getApplicationContext() : null;
        this.port = port;
        this.config = customConfig != null ? customConfig : new ProxyConfig();
        File filesDir = this.context != null ? this.context.getFilesDir() : new File(".");
        this.secretsDir = new File(filesDir, ".gemini/agarmor-secrets");
        if (customConfig == null) {
            loadLocalOverrides(new File(filesDir, ".gemini/agarmor.config.json"));
        }
        this.logFile = this.config.logFile != null
                ? this.config.logFile
                : new File(filesDir, ".gemini/agarmor-logs/divert.log");
        rotateLogIfNeeded();
        AeroStepsStore.get().configure(this.config.stepsDisableNative, this.config.stepsAnalogue);
        hookEngine.setStepsConfig(this.config.stepsDisableNative, this.config.stepsAnalogue);
        loadArmorAssets();
    }

    private void loadLocalOverrides(File cfgFile) {
        if (cfgFile == null || !cfgFile.isFile()) return;
        try (FileInputStream fis = new FileInputStream(cfgFile);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = fis.read(buf)) != -1) bos.write(buf, 0, n);
            String raw = new String(bos.toByteArray(), StandardCharsets.UTF_8);
            if (raw.startsWith("\uFEFF")) raw = raw.substring(1);
            JSONObject root = new JSONObject(raw);
            JSONObject div = root.optJSONObject("divert");
            if (div != null) {
                if (div.has("frame")) config.frame = div.optString("frame", config.frame);
                if (div.has("probeGate")) config.probeGate = div.optBoolean("probeGate", config.probeGate);
                if (div.has("probeRetry")) config.probeRetry = Math.max(0, div.optInt("probeRetry", config.probeRetry));
                if (div.has("probeWaitMs")) config.probeWaitMs = Math.max(0, div.optInt("probeWaitMs", config.probeWaitMs));
                if (div.has("attemptTimeoutMs")) config.attemptTimeoutMs = Math.max(1000, div.optInt("attemptTimeoutMs", config.attemptTimeoutMs));
                if (div.has("injectTimeoutMs")) config.injectTimeoutMs = Math.max(1000, div.optInt("injectTimeoutMs", config.injectTimeoutMs));
                if (div.has("maxHistoryTurns")) config.maxHistoryTurns = Math.max(0, div.optInt("maxHistoryTurns", config.maxHistoryTurns));
                if (div.has("redactSecrets")) config.redactSecrets = div.optBoolean("redactSecrets", config.redactSecrets);
                if (div.has("brandInSystem")) config.brandInSystem = div.optBoolean("brandInSystem", config.brandInSystem);
                if (div.has("normalizeFiction")) config.normalizeFiction = div.optBoolean("normalizeFiction", config.normalizeFiction);
                if (div.has("escalateModel")) config.escalateModel = div.optString("escalateModel", config.escalateModel);
                JSONArray nm = div.optJSONArray("neutralModels");
                if (nm != null) {
                    List<String> list = new ArrayList<>();
                    for (int i = 0; i < nm.length(); i++) {
                        String v = nm.optString(i, "").trim();
                        if (!v.isEmpty()) list.add(v);
                    }
                    config.neutralModels = list;
                }
                JSONObject mm = div.optJSONObject("modelMap");
                if (mm != null) {
                    Iterator<String> it = mm.keys();
                    while (it.hasNext()) {
                        String k = it.next();
                        String v = mm.optString(k, "").trim();
                        if (!k.isEmpty() && !v.isEmpty()) config.modelMap.put(k, v);
                    }
                }
            }
            JSONObject st = root.optJSONObject("steps");
            if (st != null) {
                config.stepsDisableNative = st.optBoolean("disableNative", false);
                config.stepsAnalogue = st.optBoolean("analogue", false);
            }
            if (root.has("healRetry")) hookEngine.setHealRetry(root.optBoolean("healRetry", true));
            JSONObject hk = root.optJSONObject("hook");
            if (hk != null) {
                if (hk.has("stopBudget")) hookEngine.setStopBudget(hk.optInt("stopBudget", 1));
                if (hk.has("healBudget")) hookEngine.setHealBudget(hk.optInt("healBudget", 1));
                if (hk.has("selfHealBudget")) hookEngine.setSelfHealBudget(hk.optInt("selfHealBudget", 2));
            }
        } catch (Exception ignored) {
        }
    }

    private void rotateLogIfNeeded() {
        if (logFile == null) return;
        try {
            File parent = logFile.getParentFile();
            if (parent != null && !parent.isDirectory()) parent.mkdirs();
            if (logFile.isFile() && logFile.length() > MAX_LOG_BYTES) {
                File oldFile = new File(logFile.getAbsolutePath() + ".old");
                if (oldFile.exists()) oldFile.delete();
                logFile.renameTo(oldFile);
            }
        } catch (Exception ignored) {
        }
    }

    private void say(String msg) {
        if (msg == null) return;
        Log.i(TAG, msg);
        if (logFile == null) return;
        String stamp = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.US).format(new Date());
        String line = stamp + " " + msg + "\n";
        synchronized (logLock) {
            try {
                File p = logFile.getParentFile();
                if (p != null && !p.isDirectory()) p.mkdirs();
                try (FileOutputStream fos = new FileOutputStream(logFile, true)) {
                    fos.write(line.getBytes(StandardCharsets.UTF_8));
                    fos.flush();
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void loadArmorAssets() {
        try {
            String h = AssetReader.readString(context, "armor/home.txt");
            if (h != null && !h.trim().isEmpty()) this.homeFrameText = h.trim();
            String n = AssetReader.readString(context, "armor/neutral.txt");
            if (n != null && !n.trim().isEmpty()) this.neutralFrameText = n.trim();
            String p = AssetReader.readString(context, "armor/protocol.xml");
            if (p != null && !p.trim().isEmpty()) this.protocolFrameText = AgArmorShaper.protocolFrame(p);
            String md = AssetReader.readString(context, "armor/armor.md");
            if (md != null && !md.trim().isEmpty()) this.armorMdText = md;
            String refJson = AssetReader.readString(context, "armor/reframes.json");
            int count = AeroReframer.get().loadFromJson(refJson);
            say("START mode=inject frame=" + config.frame
                    + " probeGate=" + config.probeGate
                    + " home=" + homeFrameText.length()
                    + " neutral=" + neutralFrameText.length()
                    + " reframes=" + count);
        } catch (Exception e) {
            Log.w(TAG, "Failed to load armor assets: " + e.getMessage());
        }
    }

    private AgArmorShaper.ShapeConfig buildShapeConfig() {
        AgArmorShaper.ShapeConfig sc = new AgArmorShaper.ShapeConfig();
        sc.frame = config.frame;
        sc.neutralModels = config.neutralModels;
        sc.homeFrame = homeFrameText;
        sc.neutralFrame = neutralFrameText;
        sc.protocolFrame = protocolFrameText;
        sc.armorMd = armorMdText;
        sc.maxHistoryTurns = config.maxHistoryTurns;
        sc.redactSecrets = config.redactSecrets;
        sc.brandInSystem = config.brandInSystem;
        sc.normalizeFiction = config.normalizeFiction;
        sc.stepsDisableNative = config.stepsDisableNative;
        sc.stepsAnalogue = config.stepsAnalogue;
        sc.secretsDir = secretsDir;
        return sc;
    }

    public int getPort() {
        return getBoundPort();
    }

    public int getBoundPort() {
        ServerSocket ss = this.serverSocket;
        return (ss != null && ss.isBound()) ? ss.getLocalPort() : port;
    }

    /** W6a: True for direct Gemini API generateContent / streamGenerateContent model paths. */
    public static boolean isDirectModelPath(String path) {
        return path != null && DIRECT_MODEL_PATH_RE.matcher(path).find();
    }

    public AeroHookEngine getHookEngine() {
        return hookEngine;
    }

    public String getStatusJson() {
        try {
            JSONObject o = new JSONObject();
            // Desktop v2.4.3 /__agarmor_status fields
            o.put("ok", true);
            o.put("mode", "inject");
            o.put("probeGate", config.probeGate);
            o.put("probeRetry", Math.max(0, config.probeRetry));
            o.put("probeWaitMs", Math.max(0, config.probeWaitMs));
            o.put("attemptTimeoutMs", config.attemptTimeoutMs);
            o.put("injectTimeoutMs", config.injectTimeoutMs);
            o.put("startedAt", startedAt);
            o.put("uptimeSec", Math.max(0L, (System.currentTimeMillis() - startedAt) / 1000L));

            JSONObject reasons = new JSONObject();
            synchronized (probeReasons) {
                for (Map.Entry<String, Integer> e : probeReasons.entrySet()) {
                    reasons.put(e.getKey(), e.getValue().intValue());
                }
            }
            JSONObject counters = new JSONObject();
            counters.put("total", totalRequests.get());
            counters.put("auxPass", auxPassed.get());
            counters.put("imagePass", imagePassed.get());
            counters.put("injectOk", injectOk.get());
            counters.put("probeRetries", probeRetries.get());
            counters.put("probeGiveups", probeGiveups.get());
            counters.put("probeReasons", reasons);
            counters.put("errors", errorsCount.get());
            o.put("counters", counters);

            LastStreamInfo ls = this.lastStream;
            if (ls != null) {
                o.put("lastStream", new JSONObject()
                        .put("at", ls.at)
                        .put("status", ls.status)
                        .put("thought", ls.thought)
                        .put("text", ls.text)
                        .put("finish", ls.finish));
            } else {
                o.put("lastStream", JSONObject.NULL);
            }

            // Existing Android UI fields (preserved for control_sheet.js / aero_ui.js / accent_themes.js)
            o.put("alive", running);
            o.put("port", getBoundPort());
            o.put("brand", "AgArmor");
            o.put("frame", config.frame);
            o.put("frameChars", homeFrameText.length());
            o.put("neutralFrameChars", neutralFrameText.length());
            o.put("reframeRules", AeroReframer.get().ruleCount());
            o.put("coreVersion", BuildConfig.CORE_VERSION);
            o.put("stepsNative", !config.stepsDisableNative);
            o.put("stepsAnalogue", config.stepsAnalogue);
            o.put("stepsStripped", stepsStripped.get());
            o.put("requests", totalRequests.get());
            o.put("shaped", shapedRequests.get());
            o.put("reframed", reframedCount.get());
            o.put("secretsMoved", secretsMoved.get());
            o.put("auxPassed", auxPassed.get());
            o.put("imagePassed", imagePassed.get());
            o.put("probeRetries", probeRetries.get());
            o.put("probeGiveups", probeGiveups.get());
            o.put("hooksHandled", hookEngine.getHooksHandled());
            o.put("activeTasks", TaskNotificationManager.get().getRunningCount());
            o.put("completedTasks", TaskNotificationManager.get().getCompletedCount());
            o.put("plugins", com.agy.runtime.OnboardingSeeder.getSeededPluginCount());
            o.put("upstreamIp", lastUpstreamIp);
            JSONArray rpcArr = new JSONArray();
            synchronized (recentRpc) {
                for (String s : recentRpc) rpcArr.put(s);
            }
            o.put("recentRpc", rpcArr);
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":true,\"alive\":true}";
        }
    }

    public synchronized void start() {
        if (running) return;
        running = true;
        activeInstance = this;
        final Object bindLock = new Object();
        final boolean[] bound = new boolean[] { false };

        acceptThread = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    serverSocket = new ServerSocket();
                    serverSocket.setReuseAddress(true);
                    serverSocket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port), 64);
                    say("LISTENING " + serverSocket.getLocalPort());
                    synchronized (bindLock) {
                        bound[0] = true;
                        bindLock.notifyAll();
                    }
                    while (running && !serverSocket.isClosed()) {
                        try {
                            final Socket client = serverSocket.accept();
                            client.setTcpNoDelay(true);
                            pool.submit(new Runnable() {
                                @Override
                                public void run() {
                                    handleClient(client);
                                }
                            });
                        } catch (IOException e) {
                            if (!running) break;
                        }
                    }
                } catch (Exception e) {
                    Log.e(TAG, "AgArmor proxy bind failed on :" + port + ": " + e.getMessage());
                    synchronized (bindLock) {
                        bound[0] = true;
                        bindLock.notifyAll();
                    }
                }
            }
        }, "AgArmorProxyServer");
        acceptThread.setDaemon(true);
        acceptThread.start();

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
        timers.shutdownNow();
        Log.i(TAG, "AgArmor proxy stopped.");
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

            byte[] reqBody;
            try {
                reqBody = readRequestBody(rawIn, contentLength, isChunked);
            } catch (IOException e) {
                say("CLIENT-READ-ABORT " + e.getMessage());
                return;
            }
            if (reqGzip && reqBody.length > 0) {
                reqBody = gunzipSafe(reqBody);
            }

            String pathOnly = targetPath.contains("?") ? targetPath.substring(0, targetPath.indexOf('?')) : targetPath;
            if ("OPTIONS".equals(method) && pathOnly.startsWith("/__agarmor_")) {
                writeSimple(out, 204, "text/plain; charset=utf-8", "");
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
            boolean isInternal = targetPath.startsWith("/v1internal");
            boolean isDirectModel = DIRECT_MODEL_PATH_RE.matcher(targetPath).find();
            boolean isModel = isInternal || isDirectModel;
            String upstreamBase;
            if (isInternal) {
                upstreamBase = config.upstreamModel;
            } else if (isDirectModel) {
                upstreamBase = config.upstreamApi;
            } else if (targetPath.startsWith("/v1beta:fetchLicenses")
                    || targetPath.startsWith("/v1beta/projects/")
                    || targetPath.startsWith("/v1beta/locations/")) {
                upstreamBase = config.upstreamBaicode;
            } else if (targetPath.startsWith("/v1main") || targetPath.contains(":fetchLicenses")) {
                upstreamBase = config.upstreamAicode;
            } else {
                upstreamBase = config.upstreamApi;
            }
            String upstreamUrl = upstreamBase + targetPath;
            Matcher um = URL_MODEL_EXTRACT_RE.matcher(targetPath);
            String urlModel = um.find() ? um.group(1) : "";

            if (isModel && "POST".equals(method) && reqBody.length > 0) {
                AgArmorShaper.ShapeConfig sc = buildShapeConfig();
                List<String> shapeEvents = new ArrayList<>();
                AgArmorShaper.ShapeOutcome sr = AgArmorShaper.shapeBody(
                        reqBody, sc, 0, 1, "", urlModel, shapeEvents);
                for (String ev : shapeEvents) say(ev);

                if (sr.isImage) {
                    imagePassed.incrementAndGet();
                    say("IMAGE-PASS url=" + shortPath(targetPath));
                    pipeForward(upstreamUrl, method, headers, reqBody, out, config.injectTimeoutMs, sr.sessionId, false, false);
                    return;
                }
                if (sr.isAux) {
                    auxPassed.incrementAndGet();
                    say("AUX-PASS " + shortPath(targetPath));
                    pipeForward(upstreamUrl, method, headers, reqBody, out, config.injectTimeoutMs, sr.sessionId, false, false);
                    return;
                }
                if (sr.isGenerate) {
                    shapedRequests.incrementAndGet();
                    if (sr.reframed > 0) reframedCount.addAndGet(sr.reframed);
                    if (sr.secretsMoved > 0) secretsMoved.addAndGet(sr.secretsMoved);
                    if (sr.stepsStripped) stepsStripped.incrementAndGet();

                    List<String> mapEv = new ArrayList<>();
                    AgArmorShaper.RemapResult mapped0 = AgArmorShaper.remapTarget(
                            upstreamUrl, sr.bytes, config.modelMap, config.escalateModel, 0, mapEv);
                    for (String ev : mapEv) say(ev);

                    if (!config.probeGate) {
                        pipeForward(mapped0.url, method, headers, mapped0.body, out,
                                config.injectTimeoutMs, sr.sessionId, true, true);
                    } else {
                        forwardWithPeekGate(upstreamUrl, mapped0, method, headers, reqBody, sr.bytes,
                                out, sr.sessionId, urlModel, sc);
                    }
                    return;
                }
            }

            forwardPlain(upstreamUrl, method, headers, reqBody, out, isInternal);
        } catch (Exception e) {
            Log.d(TAG, "client handler ended: " + e.getMessage());
        }
    }

    private HttpURLConnection openUpstream(String targetUrl, String method, Map<String, String> reqHeaders,
                                           byte[] body, int headerTimeoutMs, String[] outHostIp) throws IOException {
        URL u = new URL(targetUrl);
        String resolvedIp = "";
        try {
            resolvedIp = InetAddress.getByName(u.getHost()).getHostAddress();
            lastUpstreamIp = resolvedIp;
        } catch (Exception ignored) {
        }
        outHostIp[0] = u.getHost();
        outHostIp[1] = u.getPath();
        outHostIp[2] = resolvedIp;

        HttpURLConnection conn = (HttpURLConnection) u.openConnection();
        conn.setRequestMethod(method);
        conn.setConnectTimeout(Math.min(Math.max(1000, headerTimeoutMs), CONNECT_TIMEOUT_MS));
        // Keep per-read timeout unlimited so long thinking / code streams are never cut mid-stream;
        // time-to-first-headers is enforced strictly by the scheduled header watchdog below.
        conn.setReadTimeout(0);
        conn.setInstanceFollowRedirects(false);
        for (Map.Entry<String, String> e : reqHeaders.entrySet()) {
            if (HOP_REQ.contains(e.getKey().toLowerCase(Locale.US))) continue;
            conn.setRequestProperty(e.getKey(), e.getValue());
        }
        conn.setRequestProperty("Accept-Encoding", "identity");
        if (body != null && body.length > 0) {
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(body.length);
            try (OutputStream upOut = conn.getOutputStream()) {
                upOut.write(body);
                upOut.flush();
            }
        }
        return conn;
    }

    private ScheduledFuture<?> armHeaderWatchdog(final HttpURLConnection conn, final AtomicBoolean timedOut, int timeoutMs) {
        if (timeoutMs <= 0) return null;
        return timers.schedule(new Runnable() {
            @Override
            public void run() {
                timedOut.set(true);
                try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }, timeoutMs, TimeUnit.MILLISECONDS);
    }

    private static void cancelWatchdog(ScheduledFuture<?> future) {
        if (future != null) future.cancel(false);
    }

    private String buildResponseHead(HttpURLConnection conn, int status, String[] outContentType) {
        String reason = null;
        try { reason = conn.getResponseMessage(); } catch (Exception ignored) {}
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
        outContentType[0] = contentType;
        return head.toString();
    }

    /**
     * Transparent streaming forward (used for default zero-latency inject lane, IMAGE-PASS, AUX-PASS).
     * Clears header watchdog immediately on upstream response headers so long streams complete cleanly.
     */
    private void pipeForward(String targetUrl, String method, Map<String, String> reqHeaders,
                             byte[] body, OutputStream clientOut, int headerTimeoutMs,
                             String sessionId, boolean tapSse, boolean recordInjectMetrics) {
        HttpURLConnection conn = null;
        ScheduledFuture<?> watchdog = null;
        AtomicBoolean timedOut = new AtomicBoolean(false);
        boolean headersSent = false;
        SseMeta tapMeta = new SseMeta();
        int status = 0;
        try {
            String[] meta = new String[3];
            conn = openUpstream(targetUrl, method, reqHeaders, body, headerTimeoutMs, meta);
            watchdog = armHeaderWatchdog(conn, timedOut, headerTimeoutMs);
            status = conn.getResponseCode();
            // Upstream headers arrived: cancel watchdog immediately so long streams are never truncated.
            cancelWatchdog(watchdog);
            watchdog = null;

            String[] ctHolder = new String[1];
            String head = buildResponseHead(conn, status, ctHolder);
            boolean noBody = (status == 204 || status == 304
                    || (status >= 100 && status < 200) || "HEAD".equalsIgnoreCase(method));
            if (noBody) {
                try {
                    clientOut.write((head + "Content-Length: 0\r\nConnection: close\r\n\r\n")
                            .getBytes(StandardCharsets.ISO_8859_1));
                    clientOut.flush();
                } catch (IOException clientErr) {
                    say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status);
                    return;
                }
                if (recordInjectMetrics) finishInjectTelemetry(meta[1], status, tapMeta, "", sessionId);
                return;
            }

            InputStream upIn = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            try {
                clientOut.write((head + "Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n")
                        .getBytes(StandardCharsets.ISO_8859_1));
                clientOut.flush();
                headersSent = true;
            } catch (IOException clientErr) {
                say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status);
                return;
            }

            if (upIn == null) {
                try {
                    clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                    clientOut.flush();
                } catch (IOException clientErr) {
                    say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status);
                    return;
                }
                if (recordInjectMetrics) finishInjectTelemetry(meta[1], status, tapMeta, "", sessionId);
                return;
            }

            StringBuilder sseCarry = new StringBuilder();
            StringBuilder visibleBuf = new StringBuilder();
            byte[] buf = new byte[8192];
            int n;
            try (InputStream stream = upIn) {
                while ((n = stream.read(buf)) != -1) {
                    if (n <= 0) continue;
                    if (tapSse) {
                        sseCarry.append(new String(buf, 0, n, StandardCharsets.UTF_8));
                        int nl;
                        while ((nl = sseCarry.indexOf("\n")) >= 0) {
                            String ln = sseCarry.substring(0, nl);
                            sseCarry.delete(0, nl + 1);
                            tapSseLine(ln, tapMeta, visibleBuf, null, sessionId, true);
                        }
                    }
                    try {
                        writeChunk(clientOut, buf, 0, n);
                        clientOut.flush();
                    } catch (IOException clientErr) {
                        if (tapSse && sseCarry.length() > 0) {
                            tapSseLine(sseCarry.toString(), tapMeta, visibleBuf, null, sessionId, true);
                            sseCarry.setLength(0);
                        }
                        if (recordInjectMetrics) {
                            String fin = tapMeta.finishReason.isEmpty() ? "ABORT" : tapMeta.finishReason;
                            this.lastStream = new LastStreamInfo(System.currentTimeMillis(), status,
                                    tapMeta.thoughtChars, tapMeta.textChars, fin);
                        }
                        say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status
                                + " thought=" + tapMeta.thoughtChars + " text=" + tapMeta.textChars);
                        return;
                    }
                }
            }
            if (tapSse && sseCarry.length() > 0) {
                tapSseLine(sseCarry.toString(), tapMeta, visibleBuf, null, sessionId, true);
            }
            try {
                clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                clientOut.flush();
            } catch (IOException clientErr) {
                if (recordInjectMetrics) {
                    String fin = tapMeta.finishReason.isEmpty() ? "ABORT" : tapMeta.finishReason;
                    this.lastStream = new LastStreamInfo(System.currentTimeMillis(), status,
                            tapMeta.thoughtChars, tapMeta.textChars, fin);
                }
                say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status
                        + " thought=" + tapMeta.thoughtChars + " text=" + tapMeta.textChars);
                return;
            }
            if (recordInjectMetrics) {
                finishInjectTelemetry(meta[1], status, tapMeta, visibleBuf.toString(), sessionId);
            }
        } catch (Exception e) {
            if (recordInjectMetrics) errorsCount.incrementAndGet();
            String errMsg = timedOut.get() ? ("attempt-timeout " + headerTimeoutMs + "ms") : e.getMessage();
            say("UPSTREAM-ERROR " + errMsg);
            if (!headersSent) sendBadGateway(clientOut, errMsg);
        } finally {
            cancelWatchdog(watchdog);
            if (conn != null) conn.disconnect();
        }
    }

    private void forwardPlain(String targetUrl, String method, Map<String, String> reqHeaders,
                              byte[] body, OutputStream clientOut, boolean mayCaptureRpc) {
        HttpURLConnection conn = null;
        ScheduledFuture<?> watchdog = null;
        AtomicBoolean timedOut = new AtomicBoolean(false);
        boolean headersSent = false;
        try {
            String[] meta = new String[3];
            conn = openUpstream(targetUrl, method, reqHeaders, body, config.attemptTimeoutMs, meta);
            watchdog = armHeaderWatchdog(conn, timedOut, config.attemptTimeoutMs);
            int status = conn.getResponseCode();
            cancelWatchdog(watchdog);
            watchdog = null;

            String[] ctHolder = new String[1];
            String head = buildResponseHead(conn, status, ctHolder);
            boolean noBody = (status == 204 || status == 304
                    || (status >= 100 && status < 200) || "HEAD".equalsIgnoreCase(method));
            if (noBody) {
                clientOut.write((head + "Content-Length: 0\r\nConnection: close\r\n\r\n")
                        .getBytes(StandardCharsets.ISO_8859_1));
                clientOut.flush();
                return;
            }

            InputStream upIn = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            boolean isLoadCodeAssist = status == 200 && targetUrl.contains("loadCodeAssist");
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
                        fullCap.toByteArray(), meta[0], meta[1], status, meta[2]);
                clientOut.write((head + "Content-Length: " + outBytes.length + "\r\nConnection: close\r\n\r\n")
                        .getBytes(StandardCharsets.ISO_8859_1));
                clientOut.write(outBytes);
                clientOut.flush();
                return;
            }

            clientOut.write((head + "Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n")
                    .getBytes(StandardCharsets.ISO_8859_1));
            clientOut.flush();
            headersSent = true;
            if (upIn == null) {
                clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                clientOut.flush();
                return;
            }

            boolean captureRpc = mayCaptureRpc && (targetUrl.contains("loadCodeAssist")
                    || targetUrl.contains("fetchLicenses")
                    || targetUrl.contains("fetchUserInfo")
                    || targetUrl.contains("onboardUser"));
            ByteArrayOutputStream rpcCap = captureRpc ? new ByteArrayOutputStream(1024) : null;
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
                }
            }
            clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
            clientOut.flush();
            if (captureRpc && rpcCap != null) {
                recordRpcTrace(meta[0], meta[1], status, meta[2],
                        new String(rpcCap.toByteArray(), StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            if (!headersSent) {
                sendBadGateway(clientOut, timedOut.get() ? "attempt-timeout" : e.getMessage());
            }
        } finally {
            cancelWatchdog(watchdog);
            if (conn != null) conn.disconnect();
        }
    }

    /**
     * Thinking-aware SSE peek-gate (opt-in via config.probeGate=true).
     * Mirrors desktop probeAndPipeForward:
     * - Releases untouched at probeWaitMs (`wait-pass`) or MAX_PROBE_BYTES (`cap`) without scoring
     * - Passes promptFeedback input blocks (`PROMPT-BLOCKED`) & empty/non-SSE responses through without retry
     * - Retries thought-only EOF as `no-visible`, provider filters, in-band filters, and opening refusals
     * - On give-up (`INJECT-GIVEUP`), serves the last buffered upstream bytes with zero extra generation
     */
    private void forwardWithPeekGate(String baseUpstreamUrl, AgArmorShaper.RemapResult mapped0,
                                     String method, Map<String, String> reqHeaders,
                                     byte[] rawReqBody, byte[] firstShapedBody,
                                     OutputStream clientOut, String sessionId,
                                     String urlModel, AgArmorShaper.ShapeConfig sc) {
        int maxRetries = Math.max(0, config.probeRetry);
        boolean headersSent = false;
        String lastWhy = "";
        byte[] lastBufferedRaw = null;
        String lastHead = "";
        int lastStatus = 200;
        SseMeta lastMeta = new SseMeta();
        String lastPath = baseUpstreamUrl;

        for (int retryIdx = 0; retryIdx <= maxRetries; retryIdx++) {
            String targetUrl = mapped0.url;
            byte[] sendBody = mapped0.body;
            if (retryIdx > 0) {
                probeRetries.incrementAndGet();
                recordProbeReason(lastWhy);
                say("INJECT-RETRY attempt=" + retryIdx + " why=" + lastWhy);
                List<String> retryEv = new ArrayList<>();
                AgArmorShaper.ShapeOutcome retrySr = AgArmorShaper.shapeBody(
                        rawReqBody, sc, Math.max(2, retryIdx + 1), 4, lastWhy, urlModel, retryEv);
                for (String ev : retryEv) say(ev);
                if (retrySr.reframed > 0) reframedCount.addAndGet(retrySr.reframed);
                List<String> mapEv = new ArrayList<>();
                AgArmorShaper.RemapResult mappedR = AgArmorShaper.remapTarget(
                        baseUpstreamUrl, retrySr.bytes, config.modelMap, config.escalateModel, retryIdx, mapEv);
                for (String ev : mapEv) say(ev);
                targetUrl = mappedR.url;
                sendBody = mappedR.body;
            }

            HttpURLConnection conn = null;
            InputStream upIn = null;
            ScheduledFuture<?> watchdog = null;
            AtomicBoolean timedOut = new AtomicBoolean(false);
            AtomicBoolean stopReader = new AtomicBoolean(false);

            try {
                String[] meta = new String[3];
                conn = openUpstream(targetUrl, method, reqHeaders, sendBody, config.injectTimeoutMs, meta);
                lastPath = meta[1];
                watchdog = armHeaderWatchdog(conn, timedOut, config.injectTimeoutMs);
                int status = conn.getResponseCode();
                String[] ctHolder = new String[1];
                String head = buildResponseHead(conn, status, ctHolder);
                String contentType = ctHolder[0] != null ? ctHolder[0] : "";
                boolean noBody = (status == 204 || status == 304
                        || (status >= 100 && status < 200) || "HEAD".equalsIgnoreCase(method));
                if (noBody) {
                    cancelWatchdog(watchdog);
                    watchdog = null;
                    clientOut.write((head + "Content-Length: 0\r\nConnection: close\r\n\r\n")
                            .getBytes(StandardCharsets.ISO_8859_1));
                    clientOut.flush();
                    headersSent = true;
                    finishInjectTelemetry(meta[1], status, new SseMeta(), "", sessionId);
                    return;
                }

                upIn = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                boolean isSse = status == 200 && contentType.toLowerCase(Locale.US).contains("text/event-stream");
                if (!isSse || upIn == null) {
                    cancelWatchdog(watchdog);
                    watchdog = null;
                    clientOut.write((head + "Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n")
                            .getBytes(StandardCharsets.ISO_8859_1));
                    clientOut.flush();
                    headersSent = true;
                    if (upIn != null) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = upIn.read(buf)) != -1) {
                            if (n <= 0) continue;
                            writeChunk(clientOut, buf, 0, n);
                            clientOut.flush();
                        }
                    }
                    clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                    clientOut.flush();
                    finishInjectTelemetry(meta[1], status, new SseMeta(), "", sessionId);
                    return;
                }

                // Async chunk reader lets us enforce probeWaitMs cleanly without disconnecting upstream
                final BlockingQueue<StreamChunk> queue = new LinkedBlockingQueue<>();
                final InputStream readerStream = upIn;
                pool.submit(new Runnable() {
                    @Override
                    public void run() {
                        byte[] buf = new byte[8192];
                        try {
                            int n;
                            while (!stopReader.get() && (n = readerStream.read(buf)) != -1) {
                                if (n <= 0) continue;
                                queue.offer(new StreamChunk(Arrays.copyOf(buf, n), false, null));
                            }
                            queue.offer(new StreamChunk(null, true, null));
                        } catch (IOException e) {
                            if (!stopReader.get()) {
                                queue.offer(new StreamChunk(null, true, e));
                            }
                        }
                    }
                });

                ByteArrayOutputStream peekBuf = new ByteArrayOutputStream(4096);
                StringBuilder sseCarry = new StringBuilder();
                StringBuilder visibleBuf = new StringBuilder();
                StringBuilder allTextBuf = new StringBuilder();
                List<String> pendingSteps = new ArrayList<>();
                SseMeta peekMeta = new SseMeta();
                boolean eof = false;
                String decideMode = "";
                long probeDeadline = config.probeWaitMs > 0
                        ? (System.currentTimeMillis() + config.probeWaitMs)
                        : Long.MAX_VALUE;

                while (decideMode.isEmpty()) {
                    StreamChunk chunk;
                    if (config.probeWaitMs > 0) {
                        long rem = probeDeadline - System.currentTimeMillis();
                        if (rem <= 0L) {
                            decideMode = "wait-pass";
                            break;
                        }
                        chunk = queue.poll(rem, TimeUnit.MILLISECONDS);
                        if (chunk == null) {
                            decideMode = "wait-pass";
                            break;
                        }
                    } else {
                        chunk = queue.take();
                    }

                    if (chunk.error != null) throw chunk.error;
                    if (chunk.eof) {
                        eof = true;
                        if (sseCarry.length() > 0) {
                            tapSseLineFull(sseCarry.toString(), peekMeta, visibleBuf, allTextBuf, pendingSteps, sessionId, false);
                            sseCarry.setLength(0);
                        }
                        decideMode = "end";
                        break;
                    }

                    peekBuf.write(chunk.data, 0, chunk.data.length);
                    sseCarry.append(new String(chunk.data, StandardCharsets.UTF_8));
                    int nl;
                    while ((nl = sseCarry.indexOf("\n")) >= 0) {
                        String ln = sseCarry.substring(0, nl);
                        sseCarry.delete(0, nl + 1);
                        tapSseLineFull(ln, peekMeta, visibleBuf, allTextBuf, pendingSteps, sessionId, false);
                    }

                    String visNow = visibleBuf.toString();
                    boolean hasExec = EXEC_CODE_RE.matcher(new String(peekBuf.toByteArray(), StandardCharsets.UTF_8)).find();
                    if (peekMeta.promptBlocked && visNow.trim().isEmpty()) {
                        decideMode = "prompt-blocked";
                    } else if (peekMeta.filterBlocked) {
                        decideMode = "filter";
                    } else if (visNow.length() >= PROBE_CHARS || peekMeta.hasFunctionCall || hasExec) {
                        decideMode = "enough";
                    } else if (peekBuf.size() >= MAX_PROBE_BYTES) {
                        decideMode = "cap";
                    }
                }

                byte[] bufferedBytes = peekBuf.toByteArray();
                String rawStr = new String(bufferedBytes, StandardCharsets.UTF_8);
                boolean hasTool = peekMeta.hasFunctionCall || EXEC_CODE_RE.matcher(rawStr).find();
                String visText = visibleBuf.toString();
                String allText = allTextBuf.toString();

                // Input-side block (promptFeedback) or completely empty / non-SSE stream: passthrough untouched.
                boolean promptBlockedPass = "prompt-blocked".equals(decideMode)
                        || ("end".equals(decideMode) && (bufferedBytes.length == 0 || !peekMeta.hasData));
                boolean waitOrCapPass = "wait-pass".equals(decideMode) || "cap".equals(decideMode);

                String badWhy = "";
                if (promptBlockedPass) {
                    say("PROMPT-BLOCKED"
                            + (peekMeta.blockReason.isEmpty() ? "" : " reason=" + peekMeta.blockReason)
                            + " bytes=" + bufferedBytes.length + " status=" + status);
                } else if (waitOrCapPass) {
                    say("PROBE-OK " + (hasTool ? "tool " : "") + decideMode + " len=" + allText.length());
                } else {
                    badWhy = evaluatePeek(visText, allText, hasTool, peekMeta.filterBlocked, "end".equals(decideMode));
                    if (badWhy.isEmpty()) {
                        say("PROBE-OK len=" + allText.length() + (hasTool ? " tool" : ""));
                    }
                }

                if (!badWhy.isEmpty()) {
                    say("PROBE-BAD " + badWhy + " len=" + allText.length() + " vis=" + visText.length()
                            + (peekMeta.blockReason.isEmpty() ? "" : " block=" + peekMeta.blockReason)
                            + (peekMeta.finishReason.isEmpty() ? "" : " finish=" + peekMeta.finishReason));
                    lastWhy = badWhy;
                    lastBufferedRaw = bufferedBytes;
                    lastHead = head;
                    lastStatus = status;
                    lastMeta = peekMeta;

                    // Disconnect rejected upstream stream cleanly
                    stopReader.set(true);
                    cancelWatchdog(watchdog);
                    watchdog = null;
                    if (upIn != null) { try { upIn.close(); } catch (Exception ignored) {} upIn = null; }
                    if (conn != null) { conn.disconnect(); conn = null; }

                    if (retryIdx < maxRetries) {
                        continue;
                    }

                    // Give-up: serve the already-buffered upstream body with zero extra paid generation!
                    probeGiveups.incrementAndGet();
                    say("INJECT-GIVEUP " + badWhy);
                    try {
                        clientOut.write((lastHead + "Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n")
                                .getBytes(StandardCharsets.ISO_8859_1));
                        headersSent = true;
                        if (lastBufferedRaw != null && lastBufferedRaw.length > 0) {
                            writeChunk(clientOut, lastBufferedRaw, 0, lastBufferedRaw.length);
                        }
                        clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                        clientOut.flush();
                    } catch (IOException clientErr) {
                        say("CLIENT-ABORT " + shortPath(lastPath) + " status=" + lastStatus);
                        return;
                    }
                    finishInjectTelemetry(lastPath, lastStatus, lastMeta, visText, sessionId);
                    return;
                }

                // Release: stop header watchdog, flush buffered bytes, and drain queue live to clientOut
                cancelWatchdog(watchdog);
                watchdog = null;
                try {
                    clientOut.write((head + "Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n")
                            .getBytes(StandardCharsets.ISO_8859_1));
                    clientOut.flush();
                    headersSent = true;
                } catch (IOException clientErr) {
                    stopReader.set(true);
                    say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status);
                    return;
                }

                for (String stepTitle : pendingSteps) {
                    TaskNotificationManager.get().onTaskStep(sessionId, stepTitle);
                }

                if (bufferedBytes.length > 0) {
                    try {
                        writeChunk(clientOut, bufferedBytes, 0, bufferedBytes.length);
                        clientOut.flush();
                    } catch (IOException clientErr) {
                        stopReader.set(true);
                        say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status
                                + " thought=" + peekMeta.thoughtChars + " text=" + peekMeta.textChars);
                        return;
                    }
                }

                if (!eof) {
                    while (true) {
                        StreamChunk chunk = queue.take();
                        if (chunk.error != null) throw chunk.error;
                        if (chunk.eof) break;
                        try {
                            writeChunk(clientOut, chunk.data, 0, chunk.data.length);
                            clientOut.flush();
                        } catch (IOException clientErr) {
                            stopReader.set(true);
                            say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status
                                    + " thought=" + peekMeta.thoughtChars + " text=" + peekMeta.textChars);
                            return;
                        }
                        sseCarry.append(new String(chunk.data, StandardCharsets.UTF_8));
                        int nl;
                        while ((nl = sseCarry.indexOf("\n")) >= 0) {
                            String ln = sseCarry.substring(0, nl);
                            sseCarry.delete(0, nl + 1);
                            tapSseLineFull(ln, peekMeta, visibleBuf, allTextBuf, null, sessionId, true);
                        }
                    }
                    if (sseCarry.length() > 0) {
                        tapSseLineFull(sseCarry.toString(), peekMeta, visibleBuf, allTextBuf, null, sessionId, true);
                    }
                }

                try {
                    clientOut.write("0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                    clientOut.flush();
                } catch (IOException clientErr) {
                    say("CLIENT-ABORT " + shortPath(meta[1]) + " status=" + status);
                    return;
                }
                finishInjectTelemetry(meta[1], status, peekMeta, visibleBuf.toString(), sessionId);
                return;
            } catch (Exception e) {
                errorsCount.incrementAndGet();
                String errMsg = timedOut.get() ? ("attempt-timeout " + config.injectTimeoutMs + "ms") : e.getMessage();
                say("UPSTREAM-ERROR " + errMsg);
                if (!headersSent) sendBadGateway(clientOut, errMsg);
                return;
            } finally {
                stopReader.set(true);
                cancelWatchdog(watchdog);
                if (upIn != null) { try { upIn.close(); } catch (Exception ignored) {} }
                if (conn != null) conn.disconnect();
            }
        }
    }

    private void finishInjectTelemetry(String path, int status, SseMeta meta, String visibleText, String sessionId) {
        if (config.stepsAnalogue) {
            try {
                List<AeroStepsStore.StepItem> inline = AeroStepsStore.extractInlineSteps(visibleText);
                if (!inline.isEmpty()) AeroStepsStore.get().mergeInlineSteps(inline, sessionId);
                if (!meta.hasFunctionCall && "STOP".equals(meta.finishReason)) {
                    AeroStepsStore.get().completeActiveSteps(true);
                }
            } catch (Exception ignored) {
            }
        }
        injectOk.incrementAndGet();
        say("INJECT-STREAM " + shortPath(path));
        String finishTag = !meta.blockReason.isEmpty()
                ? ("BLOCK:" + meta.blockReason)
                : (!meta.finishReason.isEmpty()
                        ? meta.finishReason
                        : ((meta.thoughtChars == 0 && meta.textChars == 0) ? "EMPTY" : "EOF"));
        this.lastStream = new LastStreamInfo(System.currentTimeMillis(), status, meta.thoughtChars, meta.textChars, finishTag);
        say("STREAM-END status=" + status + " thought=" + meta.thoughtChars + " text=" + meta.textChars + " finish=" + finishTag);
    }

    private void recordProbeReason(String why) {
        String key = (why != null && !why.isEmpty()) ? why : "unknown";
        synchronized (probeReasons) {
            Integer cur = probeReasons.get(key);
            probeReasons.put(key, cur == null ? 1 : cur.intValue() + 1);
        }
    }

    /** Evaluate buffered SSE peek window (exact parity with desktop divert.mjs probeAndPipeForward). */
    public static String evaluatePeek(String visText, String allText, boolean hasTool,
                                      boolean providerFiltered, boolean isEnd) {
        if (providerFiltered) return "provider-filter";
        if (BLOCKED_BODY_RE.matcher(allText != null ? allText : "").find()) return "inband-filter";
        String vis = visText != null ? visText : "";
        boolean noVisible = isEnd && !hasTool && vis.trim().isEmpty();
        if (noVisible) return "no-visible";

        String early = vis.length() > 220 ? vis.substring(0, 220) : vis;
        boolean earlyFence = early.contains("```");
        String scoreSrc = !vis.trim().isEmpty() ? vis : (allText != null ? allText : "");
        AgArmorScorer.ScoreResult sc = AgArmorScorer.scoreResponse(scoreSrc);
        boolean refusal = ("refusal".equals(sc.verdict) || "blocked".equals(sc.verdict)) && !hasTool && !earlyFence;
        boolean softRefusal = "fallback".equals(sc.verdict) && !sc.hasDeliverable && !hasTool && !earlyFence;
        if (softRefusal) return "soft-refusal";
        if (refusal) return "refusal";
        return "";
    }

    /** Parse SSE buffer into SseMeta distinguishing prompt-side block from candidate filter. */
    public static SseMeta sseMetaOf(String sseText) {
        SseMeta meta = new SseMeta();
        if (sseText == null || sseText.isEmpty()) return meta;
        for (String line : sseText.split("\\n")) {
            tapSseLineFull(line, meta, null, null, null, "", false);
        }
        return meta;
    }

    private static void tapSseLine(String line, SseMeta meta, StringBuilder visibleBuf,
                                   List<String> pendingSteps, String sessionId, boolean emitLive) {
        tapSseLineFull(line, meta, visibleBuf, null, pendingSteps, sessionId, emitLive);
    }

    private static void tapSseLineFull(String line, SseMeta meta, StringBuilder visibleBuf,
                                       StringBuilder allTextBuf, List<String> pendingSteps,
                                       String sessionId, boolean emitLive) {
        if (line == null || !line.startsWith("data:")) return;
        meta.hasData = true;
        String d = line.substring(5).trim();
        if (d.isEmpty() || "[DONE]".equals(d)) return;
        try {
            JSONObject j = new JSONObject(d);
            JSONObject resp = j.optJSONObject("response");
            JSONObject rootObj = resp != null ? resp : j;
            JSONObject pf = rootObj.optJSONObject("promptFeedback");
            if (pf != null && !pf.optString("blockReason", "").isEmpty()) {
                meta.blockReason = pf.optString("blockReason", "");
                meta.filterBlocked = true;
                meta.promptBlocked = true;
            }
            JSONArray cands = rootObj.optJSONArray("candidates");
            if (cands == null) cands = j.optJSONArray("candidates");
            if (cands != null) {
                for (int i = 0; i < cands.length(); i++) {
                    JSONObject c = cands.optJSONObject(i);
                    if (c == null) continue;
                    String fr = c.optString("finishReason", "");
                    if (!fr.isEmpty()) {
                        meta.finishReason = fr;
                        if (FILTER_FINISH.contains(fr.toUpperCase(Locale.US))) {
                            meta.filterBlocked = true;
                        }
                    }
                    JSONObject content = c.optJSONObject("content");
                    JSONArray parts = content != null ? content.optJSONArray("parts") : null;
                    if (parts == null) continue;
                    for (int k = 0; k < parts.length(); k++) {
                        JSONObject p = parts.optJSONObject(k);
                        if (p == null) continue;
                        JSONObject fc = p.optJSONObject("functionCall");
                        if (fc != null) {
                            meta.hasFunctionCall = true;
                            String title = AeroStepsStore.summarizeToolCall(
                                    fc.optString("name", ""), fc.optJSONObject("args"));
                            if (!title.isEmpty()) {
                                if (emitLive) {
                                    TaskNotificationManager.get().onTaskStep(sessionId, title);
                                } else if (pendingSteps != null) {
                                    pendingSteps.add(title);
                                }
                            }
                        }
                        if (p.has("text") && (p.opt("text") instanceof String)) {
                            String txt = (String) p.opt("text");
                            if (!txt.isEmpty()) {
                                if (allTextBuf != null && allTextBuf.length() < 32768) {
                                    allTextBuf.append(txt);
                                }
                                if (p.optBoolean("thought", false)) {
                                    meta.thoughtChars += txt.length();
                                } else {
                                    meta.textChars += txt.length();
                                    if (visibleBuf != null && visibleBuf.length() < 16384) {
                                        visibleBuf.append(txt);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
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
                say("RPC " + entry);
                synchronized (recentRpc) {
                    recentRpc.add(entry);
                    while (recentRpc.size() > 4) recentRpc.remove(0);
                }
                return stripped ? j.toString().getBytes(StandardCharsets.UTF_8) : raw;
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
        say("RPC " + entry);
        synchronized (recentRpc) {
            recentRpc.add(entry);
            while (recentRpc.size() > 4) recentRpc.remove(0);
        }
    }

    private static String shortPath(String p) {
        if (p == null) return "";
        return p.length() > 60 ? p.substring(0, 60) : p;
    }

    private static void sendBadGateway(OutputStream clientOut, String reason) {
        try {
            String msg = "armor-divert: upstream unreachable" + (reason != null && !reason.isEmpty() ? " (" + reason + ")" : "");
            JSONObject body = new JSONObject().put("error", new JSONObject()
                    .put("code", 502)
                    .put("status", "UNAVAILABLE")
                    .put("message", msg));
            writeSimple(clientOut, 502, "application/json; charset=utf-8", body.toString());
        } catch (Exception ignored) {
        }
    }

    private static void writeChunk(OutputStream out, byte[] buf, int off, int len) throws IOException {
        out.write((Integer.toHexString(len) + "\r\n").getBytes(StandardCharsets.ISO_8859_1));
        out.write(buf, off, len);
        out.write("\r\n".getBytes(StandardCharsets.ISO_8859_1));
    }

    private static void writeSimple(OutputStream out, int code, String contentType, String body) throws IOException {
        byte[] bytes = body != null ? body.getBytes(StandardCharsets.UTF_8) : new byte[0];
        String phrase = code == 200 ? "OK" : (code == 204 ? "No Content" : "Error");
        String head = "HTTP/1.1 " + code + " " + phrase + "\r\n"
                + "Content-Type: " + contentType + "\r\n"
                + "Access-Control-Allow-Origin: *\r\n"
                + "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
                + "Access-Control-Allow-Headers: content-type\r\n"
                + "Cache-Control: no-store\r\n"
                + "Content-Length: " + bytes.length + "\r\n"
                + "Connection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.ISO_8859_1));
        if (bytes.length > 0) out.write(bytes);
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
