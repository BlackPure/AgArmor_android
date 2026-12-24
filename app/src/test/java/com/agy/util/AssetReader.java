package com.agy.util;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.nio.charset.StandardCharsets;

/** Test AssetReader reading directly from the repository root (armor/*). */
public final class AssetReader {
    public static volatile File assetsRoot = new File(".").getAbsoluteFile();

    public static String readString(Context context, String assetPath) {
        File f = new File(assetsRoot, assetPath);
        if (!f.isFile()) return null;
        try (FileInputStream fis = new FileInputStream(f);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = fis.read(buf)) != -1) bos.write(buf, 0, n);
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }
}
