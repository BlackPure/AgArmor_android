package org.json;

import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;

/** Minimal Java 8 org.json.JSONObject for standalone JVM unit tests (not packaged in APK). */
public class JSONObject {

    public static final Object NULL = new Object() {
        @Override
        public boolean equals(Object o) {
            return o == null || o == this;
        }

        @Override
        public String toString() {
            return "null";
        }
    };

    private final LinkedHashMap<String, Object> map = new LinkedHashMap<>();

    public JSONObject() {
    }

    public JSONObject(String source) throws JSONException {
        if (source == null) throw new JSONException("Null JSON source");
        Parser p = new Parser(source);
        Object val = p.parseValue();
        p.skipWs();
        if (!(val instanceof JSONObject) || !p.isEnd()) {
            throw new JSONException("Expected JSON object");
        }
        this.map.putAll(((JSONObject) val).map);
    }

    public JSONObject put(String key, Object value) throws JSONException {
        if (key == null) throw new JSONException("Null key");
        if (value == null) {
            map.remove(key);
        } else {
            map.put(key, value);
        }
        return this;
    }

    public JSONObject put(String key, boolean value) throws JSONException {
        return put(key, Boolean.valueOf(value));
    }

    public JSONObject put(String key, int value) throws JSONException {
        return put(key, Integer.valueOf(value));
    }

    public JSONObject put(String key, long value) throws JSONException {
        return put(key, Long.valueOf(value));
    }

    public JSONObject put(String key, double value) throws JSONException {
        return put(key, Double.valueOf(value));
    }

    public Object remove(String key) {
        return map.remove(key);
    }

    public boolean has(String key) {
        return map.containsKey(key);
    }

    public boolean isNull(String key) {
        Object v = map.get(key);
        return v == null || v == NULL;
    }

    public int length() {
        return map.size();
    }

    public Iterator<String> keys() {
        return map.keySet().iterator();
    }

    public Object opt(String key) {
        return key == null ? null : map.get(key);
    }

    public String optString(String key) {
        return optString(key, "");
    }

    public String optString(String key, String fallback) {
        Object v = opt(key);
        if (v == null || v == NULL) return fallback;
        return String.valueOf(v);
    }

    public boolean optBoolean(String key) {
        return optBoolean(key, false);
    }

    public boolean optBoolean(String key, boolean fallback) {
        Object v = opt(key);
        if (v instanceof Boolean) return ((Boolean) v).booleanValue();
        if (v instanceof String) {
            if ("true".equalsIgnoreCase((String) v)) return true;
            if ("false".equalsIgnoreCase((String) v)) return false;
        }
        return fallback;
    }

    public int optInt(String key) {
        return optInt(key, 0);
    }

    public int optInt(String key, int fallback) {
        Object v = opt(key);
        if (v instanceof Number) return ((Number) v).intValue();
        if (v instanceof String) {
            try { return (int) Double.parseDouble((String) v); } catch (Exception ignored) {}
        }
        return fallback;
    }

    public long optLong(String key) {
        return optLong(key, 0L);
    }

    public long optLong(String key, long fallback) {
        Object v = opt(key);
        if (v instanceof Number) return ((Number) v).longValue();
        if (v instanceof String) {
            try { return Long.parseLong((String) v); } catch (Exception ignored) {}
        }
        return fallback;
    }

    public double optDouble(String key, double fallback) {
        Object v = opt(key);
        if (v instanceof Number) return ((Number) v).doubleValue();
        if (v instanceof String) {
            try { return Double.parseDouble((String) v); } catch (Exception ignored) {}
        }
        return fallback;
    }

    public JSONObject optJSONObject(String key) {
        Object v = opt(key);
        return v instanceof JSONObject ? (JSONObject) v : null;
    }

    public JSONArray optJSONArray(String key) {
        Object v = opt(key);
        return v instanceof JSONArray ? (JSONArray) v : null;
    }

    public static String quote(String s) {
        if (s == null) return "\"\"";
        StringBuilder sb = new StringBuilder(s.length() + 4);
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
        return sb.toString();
    }

    static void writeValue(StringBuilder sb, Object v) {
        if (v == null || v == NULL) {
            sb.append("null");
        } else if (v instanceof JSONObject) {
            sb.append(v.toString());
        } else if (v instanceof JSONArray) {
            sb.append(v.toString());
        } else if (v instanceof Boolean) {
            sb.append(((Boolean) v).booleanValue() ? "true" : "false");
        } else if (v instanceof Number) {
            double d = ((Number) v).doubleValue();
            if (v instanceof Integer || v instanceof Long) {
                sb.append(v.toString());
            } else if (d == Math.rint(d) && !Double.isInfinite(d) && Math.abs(d) < 1e15) {
                sb.append((long) d);
            } else {
                sb.append(v.toString());
            }
        } else {
            sb.append(quote(String.valueOf(v)));
        }
    }

    @Override
    public String toString() {
        StringBuilder sb = new StringBuilder();
        sb.append('{');
        boolean first = true;
        for (Map.Entry<String, Object> e : map.entrySet()) {
            if (!first) sb.append(',');
            first = false;
            sb.append(quote(e.getKey())).append(':');
            writeValue(sb, e.getValue());
        }
        sb.append('}');
        return sb.toString();
    }

    public String toString(int indentSpaces) {
        return toString();
    }

    static final class Parser {
        private final String src;
        private final int len;
        private int pos;

        Parser(String src) {
            this.src = src;
            this.len = src.length();
            this.pos = 0;
            if (len > 0 && src.charAt(0) == '\uFEFF') {
                this.pos = 1;
            }
        }

        boolean isEnd() {
            skipWs();
            return pos >= len;
        }

        void skipWs() {
            while (pos < len) {
                char c = src.charAt(pos);
                if (c == ' ' || c == '\t' || c == '\r' || c == '\n') pos++;
                else break;
            }
        }

        Object parseValue() throws JSONException {
            skipWs();
            if (pos >= len) throw new JSONException("Unexpected end of JSON");
            char c = src.charAt(pos);
            if (c == '{') return parseObject();
            if (c == '[') return parseArray();
            if (c == '"') return parseString();
            if (c == 't') return parseLiteral("true", Boolean.TRUE);
            if (c == 'f') return parseLiteral("false", Boolean.FALSE);
            if (c == 'n') return parseLiteral("null", NULL);
            if (c == '-' || (c >= '0' && c <= '9')) return parseNumber();
            throw new JSONException("Unexpected char '" + c + "' at " + pos);
        }

        private JSONObject parseObject() throws JSONException {
            JSONObject obj = new JSONObject();
            pos++; // '{'
            skipWs();
            if (pos < len && src.charAt(pos) == '}') {
                pos++;
                return obj;
            }
            while (true) {
                skipWs();
                if (pos >= len || src.charAt(pos) != '"') {
                    throw new JSONException("Expected key string at " + pos);
                }
                String key = parseString();
                skipWs();
                if (pos >= len || src.charAt(pos) != ':') {
                    throw new JSONException("Expected ':' at " + pos);
                }
                pos++;
                Object val = parseValue();
                obj.map.put(key, val);
                skipWs();
                if (pos >= len) throw new JSONException("Unterminated object");
                char sep = src.charAt(pos++);
                if (sep == '}') break;
                if (sep != ',') throw new JSONException("Expected ',' or '}' at " + (pos - 1));
            }
            return obj;
        }

        JSONArray parseArray() throws JSONException {
            JSONArray arr = new JSONArray();
            pos++; // '['
            skipWs();
            if (pos < len && src.charAt(pos) == ']') {
                pos++;
                return arr;
            }
            while (true) {
                arr.put(parseValue());
                skipWs();
                if (pos >= len) throw new JSONException("Unterminated array");
                char sep = src.charAt(pos++);
                if (sep == ']') break;
                if (sep != ',') throw new JSONException("Expected ',' or ']' at " + (pos - 1));
            }
            return arr;
        }

        private String parseString() throws JSONException {
            pos++; // '"'
            StringBuilder sb = new StringBuilder();
            while (pos < len) {
                char c = src.charAt(pos++);
                if (c == '"') return sb.toString();
                if (c == '\\') {
                    if (pos >= len) throw new JSONException("Unterminated escape");
                    char e = src.charAt(pos++);
                    switch (e) {
                        case '"': sb.append('"'); break;
                        case '\\': sb.append('\\'); break;
                        case '/': sb.append('/'); break;
                        case 'b': sb.append('\b'); break;
                        case 'f': sb.append('\f'); break;
                        case 'n': sb.append('\n'); break;
                        case 'r': sb.append('\r'); break;
                        case 't': sb.append('\t'); break;
                        case 'u':
                            if (pos + 4 > len) throw new JSONException("Short unicode escape");
                            String hex = src.substring(pos, pos + 4);
                            pos += 4;
                            sb.append((char) Integer.parseInt(hex, 16));
                            break;
                        default:
                            sb.append(e);
                    }
                } else {
                    sb.append(c);
                }
            }
            throw new JSONException("Unterminated string");
        }

        private Object parseLiteral(String lit, Object val) throws JSONException {
            if (src.startsWith(lit, pos)) {
                pos += lit.length();
                return val;
            }
            throw new JSONException("Invalid literal at " + pos);
        }

        private Number parseNumber() throws JSONException {
            int start = pos;
            if (src.charAt(pos) == '-') pos++;
            boolean isFloat = false;
            while (pos < len && src.charAt(pos) >= '0' && src.charAt(pos) <= '9') pos++;
            if (pos < len && src.charAt(pos) == '.') {
                isFloat = true;
                pos++;
                while (pos < len && src.charAt(pos) >= '0' && src.charAt(pos) <= '9') pos++;
            }
            if (pos < len && (src.charAt(pos) == 'e' || src.charAt(pos) == 'E')) {
                isFloat = true;
                pos++;
                if (pos < len && (src.charAt(pos) == '+' || src.charAt(pos) == '-')) pos++;
                while (pos < len && src.charAt(pos) >= '0' && src.charAt(pos) <= '9') pos++;
            }
            String num = src.substring(start, pos);
            try {
                if (isFloat) return Double.valueOf(Double.parseDouble(num));
                long l = Long.parseLong(num);
                if (l >= Integer.MIN_VALUE && l <= Integer.MAX_VALUE) return Integer.valueOf((int) l);
                return Long.valueOf(l);
            } catch (Exception e) {
                throw new JSONException("Invalid number: " + num);
            }
        }
    }
}
