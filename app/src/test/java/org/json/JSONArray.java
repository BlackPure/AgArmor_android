package org.json;

import java.util.ArrayList;
import java.util.List;

/** Minimal Java 8 org.json.JSONArray for standalone JVM unit tests (not packaged in APK). */
public class JSONArray {

    private final List<Object> list = new ArrayList<>();

    public JSONArray() {
    }

    public JSONArray(String source) throws JSONException {
        if (source == null) throw new JSONException("Null JSON source");
        JSONObject.Parser p = new JSONObject.Parser(source);
        Object val = p.parseValue();
        p.skipWs();
        if (!(val instanceof JSONArray) || !p.isEnd()) {
            throw new JSONException("Expected JSON array");
        }
        this.list.addAll(((JSONArray) val).list);
    }

    public JSONArray put(Object value) {
        list.add(value == null ? JSONObject.NULL : value);
        return this;
    }

    public JSONArray put(int index, Object value) throws JSONException {
        if (index < 0) throw new JSONException("Negative index");
        while (list.size() <= index) list.add(JSONObject.NULL);
        list.set(index, value == null ? JSONObject.NULL : value);
        return this;
    }

    public int length() {
        return list.size();
    }

    public Object opt(int index) {
        if (index < 0 || index >= list.size()) return null;
        return list.get(index);
    }

    public String optString(int index) {
        return optString(index, "");
    }

    public String optString(int index, String fallback) {
        Object v = opt(index);
        if (v == null || v == JSONObject.NULL) return fallback;
        return String.valueOf(v);
    }

    public JSONObject optJSONObject(int index) {
        Object v = opt(index);
        return v instanceof JSONObject ? (JSONObject) v : null;
    }

    public JSONArray optJSONArray(int index) {
        Object v = opt(index);
        return v instanceof JSONArray ? (JSONArray) v : null;
    }

    @Override
    public String toString() {
        StringBuilder sb = new StringBuilder();
        sb.append('[');
        for (int i = 0; i < list.size(); i++) {
            if (i > 0) sb.append(',');
            JSONObject.writeValue(sb, list.get(i));
        }
        sb.append(']');
        return sb.toString();
    }
}
