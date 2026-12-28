package javax.microedition.io;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.recompile.mobile.Mobile;

public class HttpConnectionImpl implements HttpConnection, com.nttdocomo.io.HttpConnection {
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 20000;

    private final String rawUrl;
    private URL parsedUrl;
    private String requestMethod = GET;
    private boolean methodExplicitlySet = false;
    private final Map<String, String> requestProperties = new LinkedHashMap<String, String>();

    private ByteArrayOutputStream requestBodyBuffer;
    private HttpURLConnection connection;
    private boolean connected = false;
    private boolean closed = false;
    private int cachedResponseCode = -1;
    private String cachedResponseMessage = "";
    private InputStream activeInputStream;

    public HttpConnectionImpl(String url) {
        this.rawUrl = url != null ? url : "";
        if (!this.rawUrl.startsWith("dojanetstub://")) {
            try {
                this.parsedUrl = new URL(this.rawUrl);
            } catch (Exception ignored) {
                this.parsedUrl = null;
            }
        }
    }

    private boolean isStubMode() {
        return Mobile.isDoJa || rawUrl.startsWith("dojanetstub://") || parsedUrl == null;
    }

    private synchronized void ensureConnected() throws IOException {
        if (connected || closed) {
            return;
        }
        if (isStubMode()) {
            connected = true;
            cachedResponseCode = HTTP_OK;
            cachedResponseMessage = "OK";
            return;
        }

        HttpURLConnection conn = (HttpURLConnection) parsedUrl.openConnection();
        conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
        conn.setReadTimeout(READ_TIMEOUT_MS);
        conn.setInstanceFollowRedirects(true);

        String method = requestMethod;
        if (!methodExplicitlySet && requestBodyBuffer != null && requestBodyBuffer.size() > 0) {
            method = POST;
        }
        conn.setRequestMethod(method);

        for (Map.Entry<String, String> entry : requestProperties.entrySet()) {
            if (entry.getKey() != null && entry.getValue() != null) {
                conn.setRequestProperty(entry.getKey(), entry.getValue());
            }
        }

        if (requestBodyBuffer != null && (POST.equalsIgnoreCase(method) || "PUT".equalsIgnoreCase(method))) {
            byte[] payload = requestBodyBuffer.toByteArray();
            conn.setDoOutput(true);
            OutputStream os = conn.getOutputStream();
            os.write(payload);
            os.flush();
            os.close();
        } else {
            conn.connect();
        }

        this.connection = conn;
        this.connected = true;
        try {
            this.cachedResponseCode = conn.getResponseCode();
            this.cachedResponseMessage = conn.getResponseMessage();
            System.out.println("[WebJ2ME-Net] HTTP " + method + " " + rawUrl + " -> " + cachedResponseCode);
        } catch (IOException e) {
            this.cachedResponseCode = -1;
            throw e;
        }
    }

    private void ensureConnectedQuiet() {
        if (!connected && !closed) {
            try {
                ensureConnected();
            } catch (IOException e) {
                System.err.println("[WebJ2ME-Net] HTTP failed (" + rawUrl + "): " + e.getMessage());
            }
        }
    }

    @Override
    public String getURL() {
        return rawUrl;
    }

    @Override
    public String getProtocol() {
        if (parsedUrl != null) {
            return parsedUrl.getProtocol();
        }
        int idx = rawUrl.indexOf(':');
        return idx > 0 ? rawUrl.substring(0, idx) : "http";
    }

    @Override
    public String getHost() {
        return parsedUrl != null ? parsedUrl.getHost() : "";
    }

    @Override
    public String getFile() {
        return parsedUrl != null ? parsedUrl.getFile() : "";
    }

    @Override
    public String getRef() {
        return parsedUrl != null ? parsedUrl.getRef() : null;
    }

    @Override
    public String getQuery() {
        return parsedUrl != null ? parsedUrl.getQuery() : null;
    }

    @Override
    public int getPort() {
        if (parsedUrl == null) {
            return 80;
        }
        int p = parsedUrl.getPort();
        if (p > 0) {
            return p;
        }
        return "https".equalsIgnoreCase(parsedUrl.getProtocol()) ? 443 : 80;
    }

    @Override
    public String getRequestMethod() {
        return requestMethod;
    }

    @Override
    public void setRequestMethod(String method) {
        if (method != null && !method.isEmpty()) {
            this.requestMethod = method;
            this.methodExplicitlySet = true;
        }
    }

    @Override
    public String getRequestProperty(String key) {
        return requestProperties.get(key);
    }

    @Override
    public void setRequestProperty(String key, String value) {
        if (key != null) {
            requestProperties.put(key, value);
        }
    }

    @Override
    public void connect() throws IOException {
        ensureConnected();
    }

    @Override
    public int getResponseCode() {
        ensureConnectedQuiet();
        return cachedResponseCode > 0 ? cachedResponseCode : HTTP_OK;
    }

    @Override
    public String getResponseMessage() {
        ensureConnectedQuiet();
        return cachedResponseMessage != null ? cachedResponseMessage : "";
    }

    @Override
    public long getExpiration() {
        ensureConnectedQuiet();
        return connection != null ? connection.getExpiration() : 0L;
    }

    @Override
    public long getDate() {
        ensureConnectedQuiet();
        return connection != null ? connection.getDate() : 0L;
    }

    @Override
    public long getLastModified() {
        ensureConnectedQuiet();
        return connection != null ? connection.getLastModified() : 0L;
    }

    @Override
    public String getHeaderField(String name) {
        ensureConnectedQuiet();
        return connection != null ? connection.getHeaderField(name) : null;
    }

    @Override
    public int getHeaderFieldInt(String name, int def) {
        ensureConnectedQuiet();
        return connection != null ? connection.getHeaderFieldInt(name, def) : def;
    }

    @Override
    public long getHeaderFieldDate(String name, long def) {
        ensureConnectedQuiet();
        return connection != null ? connection.getHeaderFieldDate(name, def) : def;
    }

    @Override
    public String getHeaderField(int n) {
        ensureConnectedQuiet();
        return connection != null ? connection.getHeaderField(n) : null;
    }

    @Override
    public String getHeaderFieldKey(int n) {
        ensureConnectedQuiet();
        return connection != null ? connection.getHeaderFieldKey(n) : null;
    }

    @Override
    public String getType() {
        ensureConnectedQuiet();
        return connection != null ? connection.getContentType() : null;
    }

    @Override
    public String getEncoding() {
        ensureConnectedQuiet();
        return connection != null ? connection.getContentEncoding() : null;
    }

    @Override
    public long getLength() {
        ensureConnectedQuiet();
        if (connection == null) {
            return 0L;
        }
        long len = connection.getContentLengthLong();
        if (len >= 0) {
            return len;
        }
        Map<String, List<String>> headers = connection.getHeaderFields();
        if (headers != null && headers.containsKey("Content-Length")) {
            try {
                return Long.parseLong(headers.get("Content-Length").get(0));
            } catch (Exception ignored) {
            }
        }
        return -1L;
    }

    @Override
    public synchronized InputStream openInputStream() throws UnsupportedEncodingException {
        if (activeInputStream != null) {
            return activeInputStream;
        }
        if (isStubMode()) {
            activeInputStream = new ByteArrayInputStream(new byte[0]);
            return activeInputStream;
        }
        ensureConnectedQuiet();
        if (connection == null) {
            activeInputStream = new ByteArrayInputStream(new byte[0]);
            return activeInputStream;
        }
        try {
            if (cachedResponseCode >= 400 && connection.getErrorStream() != null) {
                activeInputStream = connection.getErrorStream();
            } else {
                activeInputStream = connection.getInputStream();
            }
        } catch (IOException e) {
            InputStream err = connection.getErrorStream();
            if (err != null) {
                activeInputStream = err;
            } else {
                System.err.println("[WebJ2ME-Net] HTTP openInputStream error (" + rawUrl + "): " + e.getMessage());
                activeInputStream = new ByteArrayInputStream(new byte[0]);
            }
        }
        return activeInputStream;
    }

    @Override
    public DataInputStream openDataInputStream() throws UnsupportedEncodingException {
        return new DataInputStream(openInputStream());
    }

    @Override
    public synchronized OutputStream openOutputStream() {
        if (requestBodyBuffer == null) {
            requestBodyBuffer = new ByteArrayOutputStream();
        }
        return requestBodyBuffer;
    }

    @Override
    public DataOutputStream openDataOutputStream() {
        return new DataOutputStream(openOutputStream());
    }

    @Override
    public synchronized void close() {
        closed = true;
        if (activeInputStream != null) {
            try {
                activeInputStream.close();
            } catch (Exception ignored) {
            }
            activeInputStream = null;
        }
        if (requestBodyBuffer != null) {
            try {
                requestBodyBuffer.close();
            } catch (Exception ignored) {
            }
            requestBodyBuffer = null;
        }
        if (connection != null) {
            try {
                connection.disconnect();
            } catch (Exception ignored) {
            }
            connection = null;
        }
    }
}
