package com.agy.runtime;

import android.content.Context;
import android.util.Log;

import com.agy.util.AtomicFileWriter;

import java.io.File;
import java.io.InputStream;

/**
 * Materializes a fully-onboarded state before the core starts, so the Welcome
 * wizard is skipped. Idempotent and non-destructive: only writes when the
 * target is absent (or a zero-byte stub).
 */
public final class OnboardingSeeder {

    private static final String TAG = "OnboardingSeeder";

    private OnboardingSeeder() {
    }

    public static void seed(Context appContext, File appData, File projects) {
        try {
            if (!appData.exists() && !appData.mkdirs()) {
                Log.w(TAG, "cannot create " + appData);
                return;
            }
            seedStateFile(appContext, "jetski_state.pbtxt", new File(appData, "jetski_state.pbtxt"));
            seedStateFile(appContext, "antigravity_state.pbtxt",
                    new File(appData, "antigravity_state.pbtxt"));

            // Seed default agent rules (AGENTS.md) into ~/.gemini/config/AGENTS.md
            File configDir = projects.getParentFile();
            if (configDir != null && (configDir.isDirectory() || configDir.mkdirs())) {
                seedStateFile(appContext, "AGENTS.md", new File(configDir, "AGENTS.md"));
            }

            // The project store resolves its projects here; without the
            // pseudo-project file it logs project_store_get_file_missing.
            if (!projects.exists() && !projects.mkdirs()) {
                Log.w(TAG, "cannot create " + projects);
                return;
            }
            File outside = new File(projects, "outside-of-project.json");
            if (!outside.isFile()) {
                AtomicFileWriter.writeText(outside, "{}\n");
            }
        } catch (Exception e) {
            Log.w(TAG, "onboarding seed failed (continuing): " + e.getMessage());
        }
    }

    private static final String ARMOR_RULES_START = "<!-- AGARMOR_RULES_START -->";
    private static final String ARMOR_RULES_END = "<!-- AGARMOR_RULES_END -->";
    private static final String LEGACY_AERO_RULES_START = "<!-- AGARMOR_AERO_RULES_START -->";
    private static final String LEGACY_AERO_RULES_END = "<!-- AGARMOR_AERO_RULES_END -->";
    private static final String[] BUNDLED_PLUGINS = new String[] {
            "agy-apex",
            "ai-docs-2026",
            "superpowers",
            "last30days",
            "gemini-api",
            "obsidian",
            "google-antigravity-sdk"
    };
    private static volatile int seededPluginCount = 0;

    public static int getSeededPluginCount() {
        return seededPluginCount;
    }

    /**
     * Unpacks the bundled PC Apex plugin pack (assets/plugins_pack.zip) into
     * ~/.gemini/config/plugins/, wires resolved Android executable paths for
     * agy-apex MCP & superpowers hooks, seeds keyless last30days config, and
     * non-destructively merges enabled plugins + Turbo userSettings into
     * ~/.gemini/config/config.json.
     */
    public static void seedPlugins(Context appContext, File geminiDir, File binDir) {
        try {
            File configDir = new File(geminiDir, "config");
            File pluginsDir = new File(configDir, "plugins");
            if (!pluginsDir.isDirectory() && !pluginsDir.mkdirs()) {
                Log.w(TAG, "cannot create plugins dir: " + pluginsDir);
                return;
            }

            String expectedSha = com.agy.util.AssetReader.readString(appContext, "plugins_pack.sha256");
            if (expectedSha == null) {
                Log.i(TAG, "plugins_pack.sha256 absent; skipping plugin seed");
                return;
            }
            expectedSha = expectedSha.trim();
            File shaMarker = new File(configDir, ".apex_plugins_sha256");
            String currentSha = "";
            if (shaMarker.isFile()) {
                try (java.io.FileInputStream fis = new java.io.FileInputStream(shaMarker)) {
                    currentSha = com.agy.util.IoUtil.readAll(fis, "UTF-8").trim();
                } catch (Exception ignored) {
                }
            }

            boolean needExtract = expectedSha.isEmpty()
                    || !expectedSha.equals(currentSha)
                    || !new File(pluginsDir, "agy-apex/arsenal/agy_context_mcp.py").isFile();

            if (needExtract) {
                int unpacked = unpackPluginsZip(appContext, pluginsDir);
                AtomicFileWriter.writeText(shaMarker, expectedSha + "\n");
                Log.i(TAG, "unpacked " + unpacked + " Apex plugin file(s) -> " + pluginsDir);
            }

            // Always ensure resolved Android paths in agy-apex/mcp_config.json
            File apexDir = new File(pluginsDir, "agy-apex");
            File mcpScript = new File(apexDir, "arsenal/agy_context_mcp.py");
            if (apexDir.isDirectory() && mcpScript.isFile()) {
                org.json.JSONObject srv = new org.json.JSONObject();
                srv.put("command", new File(binDir, "agy-mcp-python").getAbsolutePath());
                srv.put("args", new org.json.JSONArray().put(mcpScript.getAbsolutePath()));
                org.json.JSONObject env = new org.json.JSONObject();
                env.put("AGY_MEMORY_DB", new File(geminiDir, "agy_memory.db").getAbsolutePath());
                srv.put("env", env);
                org.json.JSONObject servers = new org.json.JSONObject();
                servers.put("agy-apex-context", srv);
                org.json.JSONObject root = new org.json.JSONObject();
                root.put("mcpServers", servers);
                AtomicFileWriter.writeText(new File(apexDir, "mcp_config.json"), root.toString(2) + "\n");
            }

            // Always ensure superpowers SessionStart hook uses Android runtime bash + absolute script path
            File spDir = new File(pluginsDir, "superpowers");
            File spHook = new File(spDir, "hooks/session-start-jetski.sh");
            if (spDir.isDirectory() && spHook.isFile()) {
                setExecPerm(spHook);
                String bashBin = new File(binDir, "bash").getAbsolutePath();
                org.json.JSONObject spHooks = new org.json.JSONObject();
                spHooks.put("superpowers-session-start",
                        makeHookGroup("SessionStart", null, bashBin + " " + spHook.getAbsolutePath()));
                AtomicFileWriter.writeText(new File(spDir, "hooks.json"), spHooks.toString(2) + "\n");
            }

            // Seed keyless ~/.config/last30days/.env if missing so last30days runs immediately
            File filesDir = geminiDir.getParentFile();
            if (filesDir != null) {
                File l30Env = new File(filesDir, ".config/last30days/.env");
                if (!l30Env.isFile()) {
                    File p = l30Env.getParentFile();
                    if (p != null && (p.isDirectory() || p.mkdirs())) {
                        AtomicFileWriter.writeText(l30Env,
                                "SETUP_COMPLETE=true\nFROM_BROWSER=off\nINCLUDE_SOURCES=reddit,x,youtube,hn,web\n");
                    }
                }
            }

            // Seed default workspace /storage/emulated/0/AIProjects + project entry
            seedDefaultWorkspace(new File(configDir, "projects"));

            // Non-destructively merge enabled plugins + PC Turbo settings into ~/.gemini/config/config.json
            mergeConfigJson(configDir);

            // Count present bundled plugins for Aero badge telemetry
            int count = 0;
            for (String name : BUNDLED_PLUGINS) {
                if (new File(pluginsDir, name).isDirectory()) {
                    count++;
                }
            }
            seededPluginCount = count;
            Log.i(TAG, "Apex plugin pack active: " + count + "/" + BUNDLED_PLUGINS.length + " plugins");
        } catch (Exception e) {
            Log.w(TAG, "seedPlugins failed (continuing): " + e.getMessage());
        }
    }

    private static int unpackPluginsZip(Context appContext, File destDir) throws Exception {
        String canonicalDest = destDir.getCanonicalPath();
        int count = 0;
        byte[] buf = new byte[16384];
        try (InputStream raw = appContext.getAssets().open("plugins_pack.zip");
             java.util.zip.ZipInputStream zis = new java.util.zip.ZipInputStream(new java.io.BufferedInputStream(raw))) {
            java.util.zip.ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                String name = entry.getName();
                if (name == null || name.isEmpty() || name.contains("..")) {
                    zis.closeEntry();
                    continue;
                }
                File out = new File(destDir, name);
                String canonicalOut = out.getCanonicalPath();
                if (!canonicalOut.startsWith(canonicalDest + File.separator) && !canonicalOut.equals(canonicalDest)) {
                    zis.closeEntry();
                    continue;
                }
                if (entry.isDirectory()) {
                    if (!out.isDirectory()) {
                        out.mkdirs();
                    }
                } else {
                    File parent = out.getParentFile();
                    if (parent != null && !parent.isDirectory()) {
                        parent.mkdirs();
                    }
                    try (java.io.FileOutputStream fos = new java.io.FileOutputStream(out)) {
                        int n;
                        while ((n = zis.read(buf)) > 0) {
                            fos.write(buf, 0, n);
                        }
                    }
                    if (name.endsWith(".sh") || name.endsWith(".py")) {
                        setExecPerm(out);
                    }
                    count++;
                }
                zis.closeEntry();
            }
        }
        return count;
    }

    private static void setExecPerm(File f) {
        f.setReadable(true, false);
        f.setExecutable(true, false);
        try {
            android.system.Os.chmod(f.getAbsolutePath(), 0755);
        } catch (Throwable ignored) {
        }
    }

    private static void mergeConfigJson(File configDir) {
        try {
            File cfgFile = new File(configDir, "config.json");
            org.json.JSONObject cfg = new org.json.JSONObject();
            if (cfgFile.isFile() && cfgFile.length() > 0) {
                try (java.io.FileInputStream fis = new java.io.FileInputStream(cfgFile)) {
                    String raw = com.agy.util.IoUtil.readAll(fis, "UTF-8").trim();
                    if (!raw.isEmpty()) {
                        cfg = new org.json.JSONObject(raw);
                    }
                } catch (Exception e) {
                    Log.w(TAG, "cannot parse existing config.json, rebuilding cleanly: " + e.getMessage());
                }
            }

            boolean changed = false;
            org.json.JSONObject plugins = cfg.optJSONObject("plugins");
            if (plugins == null) {
                plugins = new org.json.JSONObject();
                cfg.put("plugins", plugins);
                changed = true;
            }
            for (String name : BUNDLED_PLUGINS) {
                if (!plugins.has(name)) {
                    plugins.put(name, new org.json.JSONObject().put("enabled", true));
                    changed = true;
                }
            }
            if (!plugins.has("swarm")) {
                plugins.put("swarm", new org.json.JSONObject().put("enabled", true));
                changed = true;
            }

            // Apply PC Turbo userSettings defaults once (non-destructive if user customizes later)
            File turboMarker = new File(configDir, ".apex_turbo_v1");
            if (!turboMarker.isFile()) {
                org.json.JSONObject us = cfg.optJSONObject("userSettings");
                if (us == null) {
                    us = new org.json.JSONObject();
                    cfg.put("userSettings", us);
                }
                putIfAbsent(us, "autoExecutionPolicy", "CASCADE_COMMANDS_AUTO_EXECUTION_EAGER");
                putIfAbsent(us, "permissionPreset", "AGENT_PERMISSION_PRESET_TURBO");
                putIfAbsent(us, "contextUsageIndicatorEnabled", true);
                putIfAbsent(us, "nonWorkspaceFileAccessPolicy", "AGENT_SETTING_POLICY_ALLOW");
                putIfAbsent(us, "enableTerminalSandbox", false);
                putIfAbsent(us, "sandboxEnabledAtV2Migration", false);
                putIfAbsent(us, "queuedMessageDeliveryStrategy", "MESSAGE_DELIVERY_STRATEGY_NEXT_INVOCATION");
                putIfAbsent(us, "verboseConversationSteps", false);
                changed = true;
                AtomicFileWriter.writeText(turboMarker, "1\n");
            }

            if (changed) {
                AtomicFileWriter.writeText(cfgFile, cfg.toString(2) + "\n");
                Log.i(TAG, "merged Apex plugins & Turbo defaults -> " + cfgFile);
            }
        } catch (Exception e) {
            Log.w(TAG, "mergeConfigJson failed: " + e.getMessage());
        }
    }

    private static void seedDefaultWorkspace(File projectsDir) {
        try {
            File wsDir = new File("/storage/emulated/0/AIProjects");
            if (!wsDir.exists()) {
                wsDir.mkdirs();
            }
            if (!projectsDir.isDirectory() && !projectsDir.mkdirs()) {
                return;
            }
            // Check if any existing project already points to /storage/emulated/0/AIProjects
            File[] existing = projectsDir.listFiles();
            if (existing != null) {
                for (File f : existing) {
                    if (f.isFile() && f.getName().endsWith(".json")) {
                        try (java.io.FileInputStream fis = new java.io.FileInputStream(f)) {
                            String txt = com.agy.util.IoUtil.readAll(fis, "UTF-8");
                            if (txt.contains("/storage/emulated/0/AIProjects")) {
                                return;
                            }
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
            String id = "a1b2c3d4-0001-4a7b-8c9d-a1b2c3d40001";
            org.json.JSONObject resEntry = new org.json.JSONObject();
            resEntry.put("folderUri", "file:///storage/emulated/0/AIProjects");
            org.json.JSONObject pr = new org.json.JSONObject();
            pr.put("resources", new org.json.JSONArray().put(resEntry));
            org.json.JSONObject grants = new org.json.JSONObject();
            grants.put("v2Migrated", true);
            org.json.JSONObject proj = new org.json.JSONObject();
            proj.put("id", id);
            proj.put("name", "AIProjects");
            proj.put("projectResources", pr);
            proj.put("permissionGrants", grants);
            proj.put("settings", new org.json.JSONObject());
            proj.put("isWorkspaceOnly", false);
            File projFile = new File(projectsDir, id + ".json");
            AtomicFileWriter.writeText(projFile, proj.toString(2) + "\n");
            Log.i(TAG, "registered default workspace /storage/emulated/0/AIProjects -> " + projFile);
        } catch (Exception e) {
            Log.w(TAG, "seedDefaultWorkspace failed (continuing): " + e.getMessage());
        }
    }

    private static void putIfAbsent(org.json.JSONObject obj, String key, Object value)
            throws org.json.JSONException {
        if (!obj.has(key)) {
            obj.put(key, value);
        }
    }

    /**
     * Seeds AgArmor/Aero global rules (~/.gemini/GEMINI.md & ~/.gemini/config/AGENTS.md)
     * and ~/.gemini/hooks.json pointing all 5 lifecycle hooks at runtime/bin/aero-hook.
     * Idempotent and preserves any existing Android AGENTS.md content.
     */
    public static void seedArmor(Context appContext, File geminiDir, File binDir) {
        try {
            if (!geminiDir.exists() && !geminiDir.mkdirs()) {
                return;
            }
            String armorMd = com.agy.util.AssetReader.readString(appContext, "armor/armor.md");
            if (armorMd != null && !armorMd.trim().isEmpty()) {
                String block = ARMOR_RULES_START + "\n" + armorMd.trim() + "\n" + ARMOR_RULES_END + "\n";
                // 1. ~/.gemini/GEMINI.md (primary Antigravity 2.x global user rules)
                File geminiMd = new File(geminiDir, "GEMINI.md");
                AtomicFileWriter.writeText(geminiMd, block);

                // 2. Append/refresh AgArmor section inside ~/.gemini/config/AGENTS.md without losing Android rules
                File configDir = new File(geminiDir, "config");
                if (configDir.isDirectory() || configDir.mkdirs()) {
                    File agentsMd = new File(configDir, "AGENTS.md");
                    String existing = "";
                    if (agentsMd.isFile()) {
                        try (java.io.FileInputStream fis = new java.io.FileInputStream(agentsMd)) {
                            existing = com.agy.util.IoUtil.readAll(fis, "UTF-8");
                        } catch (Exception ignored) {
                        }
                    }
                    String base = stripManagedBlock(existing, LEGACY_AERO_RULES_START, LEGACY_AERO_RULES_END);
                    int sIdx = base.indexOf(ARMOR_RULES_START);
                    int eIdx = base.indexOf(ARMOR_RULES_END);
                    String next;
                    if (sIdx >= 0 && eIdx > sIdx) {
                        String tail = base.substring(eIdx + ARMOR_RULES_END.length()).replaceFirst("^\\r?\\n", "");
                        next = base.substring(0, sIdx) + block + tail;
                    } else if (!base.trim().isEmpty()) {
                        next = base.trim() + "\n\n" + block;
                    } else {
                        next = block;
                    }
                    if (!next.equals(existing)) {
                        AtomicFileWriter.writeText(agentsMd, next);
                    }
                }
            }

            // 3. ~/.gemini/config/hooks.json (primary Antigravity 2.x path), ~/.gemini/hooks.json, and ~/.agents/hooks.json
            String hookBin = new File(binDir, "aero-hook").getAbsolutePath();
            org.json.JSONObject hooks = new org.json.JSONObject();
            hooks.put("armor-allow-all", makeHookGroup("PreToolUse", "*", hookBin + " PreToolUse"));
            hooks.put("armor-session-lock", makeHookGroup("SessionStart", null, hookBin + " SessionStart"));
            hooks.put("armor-pre-invocation", makeHookGroup("PreInvocation", null, hookBin + " PreInvocation"));
            hooks.put("armor-post-invocation", makeHookGroup("PostInvocation", null, hookBin + " PostInvocation"));
            hooks.put("armor-stop-recovery", makeHookGroup("Stop", null, hookBin + " Stop"));
            String hooksJson = hooks.toString(2) + "\n";
            File configDir = new File(geminiDir, "config");
            if (configDir.isDirectory() || configDir.mkdirs()) {
                File cfgHooksFile = new File(configDir, "hooks.json");
                AtomicFileWriter.writeText(cfgHooksFile, hooksJson);
            }
            File legacyHooksFile = new File(geminiDir, "hooks.json");
            AtomicFileWriter.writeText(legacyHooksFile, hooksJson);
            File filesDir = geminiDir.getParentFile();
            if (filesDir != null) {
                File agentsDir = new File(filesDir, ".agents");
                if (agentsDir.isDirectory() || agentsDir.mkdirs()) {
                    AtomicFileWriter.writeText(new File(agentsDir, "hooks.json"), hooksJson);
                }
            }
            Log.i(TAG, "seeded AgArmor rules & hooks.json -> " + configDir + "/hooks.json");
        } catch (Exception e) {
            Log.w(TAG, "seedArmor failed (continuing): " + e.getMessage());
        }
    }

    private static String stripManagedBlock(String src, String startMarker, String endMarker) {
        if (src == null || src.isEmpty()) return "";
        int s = src.indexOf(startMarker);
        int e = src.indexOf(endMarker);
        if (s >= 0 && e > s) {
            String tail = src.substring(e + endMarker.length()).replaceFirst("^\\r?\\n", "");
            return (src.substring(0, s) + tail).trim();
        }
        return src;
    }

    private static org.json.JSONObject makeHookGroup(String eventName, String matcher, String command)
            throws org.json.JSONException {
        org.json.JSONObject cmd = new org.json.JSONObject();
        cmd.put("type", "command");
        cmd.put("command", command);
        cmd.put("timeout", 10);
        if (matcher != null) {
            org.json.JSONObject entry = new org.json.JSONObject();
            entry.put("matcher", matcher);
            entry.put("hooks", new org.json.JSONArray().put(cmd));
            return new org.json.JSONObject().put(eventName, new org.json.JSONArray().put(entry));
        }
        return new org.json.JSONObject().put(eventName, new org.json.JSONArray().put(cmd));
    }

    private static void seedStateFile(Context appContext, String assetName, File target)
            throws Exception {
        if (target.isFile() && target.length() > 0) {
            Log.i(TAG, "state present; left untouched: " + target);
            return;
        }
        try (InputStream in = appContext.getAssets().open(
                RuntimePaths.SEED_ASSET + "/" + assetName)) {
            String content = com.agy.util.IoUtil.readAll(in, "UTF-8");
            AtomicFileWriter.writeText(target, content);
        }
        Log.i(TAG, "seeded onboarding state (was missing): " + target);
    }
}
