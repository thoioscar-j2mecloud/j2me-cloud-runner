package javax.microedition.io;

import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Authenticator;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.PasswordAuthentication;
import java.net.Proxy;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

public final class ProxyConfig {
    private static final String TYPE;
    private static final String HOST;
    private static final int PORT;
    private static final String USER;
    private static final String PASS;
    private static final boolean ENABLED;

    static {
        String rawType = System.getProperty("webj2me.proxy.type", "").trim().toLowerCase();
        if ("https".equals(rawType)) {
            rawType = "http";
        } else if ("socks4a".equals(rawType)) {
            rawType = "socks4";
        }
        String rawHost = System.getProperty("webj2me.proxy.host", "").trim();
        int parsedPort = 0;
        try {
            parsedPort = Integer.parseInt(System.getProperty("webj2me.proxy.port", "0").trim());
        } catch (Exception ignored) {
        }
        String rawUser = System.getProperty("webj2me.proxy.user", "");
        String rawPass = System.getProperty("webj2me.proxy.pass", "");

        boolean validType = "socks5".equals(rawType) || "http".equals(rawType) || "socks4".equals(rawType);
        ENABLED = validType && !rawHost.isEmpty() && parsedPort > 0 && parsedPort <= 65535;
        TYPE = ENABLED ? rawType : "";
        HOST = ENABLED ? rawHost : "";
        PORT = ENABLED ? parsedPort : 0;
        USER = rawUser != null ? rawUser : "";
        PASS = rawPass != null ? rawPass : "";

        if (ENABLED) {
            System.setProperty("jdk.http.auth.tunneling.disabledSchemes", "");
            System.setProperty("jdk.http.auth.proxying.disabledSchemes", "");
            if ("socks4".equals(TYPE)) {
                System.setProperty("socksProxyVersion", "4");
            } else if ("socks5".equals(TYPE)) {
                System.setProperty("socksProxyVersion", "5");
            }
            if (!USER.isEmpty()) {
                System.setProperty("java.net.socks.username", USER);
                System.setProperty("java.net.socks.password", PASS);
                Authenticator.setDefault(new Authenticator() {
                    @Override
                    protected PasswordAuthentication getPasswordAuthentication() {
                        RequestorType rt = getRequestorType();
                        String proto = getRequestingProtocol();
                        String prompt = getRequestingPrompt();
                        boolean isSocks = (proto != null && proto.toUpperCase().startsWith("SOCKS"))
                            || (prompt != null && prompt.toUpperCase().contains("SOCKS"));
                        if (rt == RequestorType.PROXY || isSocks) {
                            return new PasswordAuthentication(USER, PASS.toCharArray());
                        }
                        return null;
                    }
                });
            }
        }
    }

    private ProxyConfig() {
    }

    public static boolean isEnabled() {
        return ENABLED;
    }

    public static String getType() {
        return TYPE;
    }

    public static String describe() {
        if (!ENABLED) {
            return "direct";
        }
        String authTag = USER.isEmpty() ? "" : " (auth)";
        return TYPE + "://" + HOST + ":" + PORT + authTag;
    }

    public static Socket connectTcp(String targetHost, int targetPort, int timeoutMs) throws IOException {
        if (!ENABLED) {
            Socket socket = new Socket();
            try {
                socket.connect(new InetSocketAddress(targetHost, targetPort), timeoutMs);
                socket.setTcpNoDelay(true);
                socket.setKeepAlive(true);
                return socket;
            } catch (IOException e) {
                closeQuiet(socket);
                throw e;
            }
        }

        Socket socket = new Socket();
        try {
            socket.connect(new InetSocketAddress(HOST, PORT), timeoutMs);
            socket.setSoTimeout(timeoutMs);
            if ("socks5".equals(TYPE)) {
                handshakeSocks5(socket, targetHost, targetPort);
            } else if ("http".equals(TYPE)) {
                handshakeHttpConnect(socket, targetHost, targetPort);
            } else if ("socks4".equals(TYPE)) {
                handshakeSocks4(socket, targetHost, targetPort);
            } else {
                throw new IOException("Unsupported proxy type: " + TYPE);
            }
            socket.setSoTimeout(0);
            socket.setTcpNoDelay(true);
            socket.setKeepAlive(true);
            return socket;
        } catch (IOException e) {
            closeQuiet(socket);
            throw e;
        }
    }

    public static HttpURLConnection openHttpConnection(URL url) throws IOException {
        if (!ENABLED) {
            return (HttpURLConnection) url.openConnection();
        }
        Proxy.Type javaProxyType = "http".equals(TYPE) ? Proxy.Type.HTTP : Proxy.Type.SOCKS;
        Proxy proxy = new Proxy(javaProxyType, InetSocketAddress.createUnresolved(HOST, PORT));
        HttpURLConnection conn = (HttpURLConnection) url.openConnection(proxy);
        if ("http".equals(TYPE) && !USER.isEmpty()) {
            conn.setRequestProperty("Proxy-Authorization", buildBasicAuthValue());
        }
        return conn;
    }

    private static String buildBasicAuthValue() {
        String raw = USER + ":" + PASS;
        return "Basic " + Base64.getEncoder().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    private static void handshakeSocks5(Socket socket, String targetHost, int targetPort) throws IOException {
        InputStream in = socket.getInputStream();
        OutputStream out = socket.getOutputStream();

        boolean hasUser = !USER.isEmpty();
        if (hasUser) {
            out.write(new byte[] { 0x05, 0x02, 0x00, 0x02 });
        } else {
            out.write(new byte[] { 0x05, 0x01, 0x00 });
        }
        out.flush();

        byte[] sel = readFully(in, 2);
        if ((sel[0] & 0xFF) != 0x05) {
            throw new IOException("Invalid SOCKS5 version from proxy: " + (sel[0] & 0xFF));
        }
        int method = sel[1] & 0xFF;
        if (method == 0x02) {
            byte[] uBytes = USER.getBytes(StandardCharsets.UTF_8);
            byte[] pBytes = PASS.getBytes(StandardCharsets.UTF_8);
            if (uBytes.length > 255 || pBytes.length > 255) {
                throw new IOException("SOCKS5 username/password exceeds 255 bytes");
            }
            ByteArrayOutputStream authBuf = new ByteArrayOutputStream(3 + uBytes.length + pBytes.length);
            authBuf.write(0x01);
            authBuf.write(uBytes.length);
            authBuf.write(uBytes);
            authBuf.write(pBytes.length);
            authBuf.write(pBytes);
            out.write(authBuf.toByteArray());
            out.flush();

            byte[] authReply = readFully(in, 2);
            if ((authReply[1] & 0xFF) != 0x00) {
                throw new IOException("SOCKS5 authentication failed (status=" + (authReply[1] & 0xFF) + ")");
            }
        } else if (method != 0x00) {
            throw new IOException("SOCKS5 proxy rejected auth method (method=" + method + ")");
        }

        ByteArrayOutputStream req = new ByteArrayOutputStream(264);
        req.write(0x05); // VER
        req.write(0x01); // CMD = CONNECT
        req.write(0x00); // RSV
        byte[] ipv4 = parseIPv4(targetHost);
        if (ipv4 != null) {
            req.write(0x01);
            req.write(ipv4);
        } else {
            byte[] hostBytes = targetHost.getBytes(StandardCharsets.UTF_8);
            if (hostBytes.length > 255) {
                throw new IOException("Target hostname too long for SOCKS5");
            }
            req.write(0x03);
            req.write(hostBytes.length);
            req.write(hostBytes);
        }
        req.write((targetPort >>> 8) & 0xFF);
        req.write(targetPort & 0xFF);
        out.write(req.toByteArray());
        out.flush();

        byte[] hdr = readFully(in, 4);
        if ((hdr[0] & 0xFF) != 0x05) {
            throw new IOException("Invalid SOCKS5 reply version");
        }
        int rep = hdr[1] & 0xFF;
        if (rep != 0x00) {
            throw new IOException("SOCKS5 CONNECT failed (replyCode=" + rep + ")");
        }

        int atyp = hdr[3] & 0xFF;
        if (atyp == 0x01) {
            readFully(in, 4 + 2);
        } else if (atyp == 0x03) {
            int len = readByte(in);
            readFully(in, len + 2);
        } else if (atyp == 0x04) {
            readFully(in, 16 + 2);
        } else {
            throw new IOException("Unsupported SOCKS5 reply ATYP: " + atyp);
        }
    }

    private static void handshakeHttpConnect(Socket socket, String targetHost, int targetPort) throws IOException {
        InputStream in = socket.getInputStream();
        OutputStream out = socket.getOutputStream();

        StringBuilder req = new StringBuilder();
        String authority = targetHost.indexOf(':') >= 0 && !targetHost.startsWith("[")
            ? "[" + targetHost + "]:" + targetPort
            : targetHost + ":" + targetPort;
        req.append("CONNECT ").append(authority).append(" HTTP/1.1\r\n");
        req.append("Host: ").append(authority).append("\r\n");
        req.append("Proxy-Connection: Keep-Alive\r\n");
        if (!USER.isEmpty()) {
            req.append("Proxy-Authorization: ").append(buildBasicAuthValue()).append("\r\n");
        }
        req.append("\r\n");
        out.write(req.toString().getBytes(StandardCharsets.US_ASCII));
        out.flush();

        ByteArrayOutputStream headerBuf = new ByteArrayOutputStream(512);
        int state = 0;
        while (headerBuf.size() < 16384) {
            int b = in.read();
            if (b < 0) {
                throw new EOFException("HTTP proxy closed connection during CONNECT handshake");
            }
            headerBuf.write(b);
            if (state == 0 && b == '\r') state = 1;
            else if (state == 1 && b == '\n') state = 2;
            else if (state == 2 && b == '\r') state = 3;
            else if (state == 3 && b == '\n') break;
            else state = (b == '\r') ? 1 : 0;
        }

        String headers = headerBuf.toString(StandardCharsets.US_ASCII);
        int lineEnd = headers.indexOf("\r\n");
        String statusLine = lineEnd > 0 ? headers.substring(0, lineEnd) : headers.trim();
        String upper = statusLine.toUpperCase();
        if (!upper.startsWith("HTTP/1.") || !upper.contains(" 200")) {
            throw new IOException("HTTP proxy CONNECT rejected (" + statusLine + ")");
        }
    }

    private static void handshakeSocks4(Socket socket, String targetHost, int targetPort) throws IOException {
        InputStream in = socket.getInputStream();
        OutputStream out = socket.getOutputStream();

        byte[] userBytes = USER.getBytes(StandardCharsets.UTF_8);
        byte[] ipv4 = parseIPv4(targetHost);
        ByteArrayOutputStream req = new ByteArrayOutputStream(32 + userBytes.length);
        req.write(0x04); // VN = 4
        req.write(0x01); // CD = CONNECT
        req.write((targetPort >>> 8) & 0xFF);
        req.write(targetPort & 0xFF);
        if (ipv4 != null) {
            req.write(ipv4);
            req.write(userBytes);
            req.write(0x00);
        } else {
            // SOCKS4a: 0.0.0.1 + userid + 0 + domain + 0
            req.write(new byte[] { 0x00, 0x00, 0x00, 0x01 });
            req.write(userBytes);
            req.write(0x00);
            req.write(targetHost.getBytes(StandardCharsets.UTF_8));
            req.write(0x00);
        }
        out.write(req.toByteArray());
        out.flush();

        byte[] reply = readFully(in, 8);
        int cd = reply[1] & 0xFF;
        if (cd != 0x5A) {
            throw new IOException("SOCKS4 CONNECT failed (code=" + cd + ")");
        }
    }

    private static byte[] parseIPv4(String host) {
        if (host == null || host.isEmpty()) {
            return null;
        }
        String[] parts = host.split("\\.", -1);
        if (parts.length != 4) {
            return null;
        }
        byte[] out = new byte[4];
        for (int i = 0; i < 4; i++) {
            try {
                int v = Integer.parseInt(parts[i]);
                if (v < 0 || v > 255) {
                    return null;
                }
                out[i] = (byte) v;
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return out;
    }

    private static int readByte(InputStream in) throws IOException {
        int b = in.read();
        if (b < 0) {
            throw new EOFException("Unexpected EOF from proxy");
        }
        return b;
    }

    private static byte[] readFully(InputStream in, int len) throws IOException {
        byte[] buf = new byte[len];
        int off = 0;
        while (off < len) {
            int n = in.read(buf, off, len - off);
            if (n < 0) {
                throw new EOFException("Unexpected EOF from proxy (" + off + "/" + len + " bytes)");
            }
            off += n;
        }
        return buf;
    }

    private static void closeQuiet(Socket s) {
        if (s != null) {
            try {
                s.close();
            } catch (IOException ignored) {
            }
        }
    }
}
