package com.agy.util;

/** Builds the core's loopback HTTP URLs (2.42.0 uses --http_server_port with --https_server_port 0). */
public final class CoreUrl {

    private CoreUrl() {
    }

    public static String startUrl(int port) {
        return "http://127.0.0.1:" + port + "/";
    }

    public static String startUrl(int port, String csrfToken) {
        String url = startUrl(port);
        return csrfToken == null ? url : url + "?csrf_token=" + csrfToken;
    }

    public static String baseUrl(int port) {
        return "http://127.0.0.1:" + port;
    }
}
