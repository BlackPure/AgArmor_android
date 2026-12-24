package android.content;

import java.io.File;

/** Minimal Context stub for JVM unit tests (not packaged in APK). */
public class Context {
    private final File filesDir;

    public Context(File filesDir) {
        this.filesDir = filesDir;
    }

    public Context getApplicationContext() {
        return this;
    }

    public File getFilesDir() {
        return filesDir;
    }
}
