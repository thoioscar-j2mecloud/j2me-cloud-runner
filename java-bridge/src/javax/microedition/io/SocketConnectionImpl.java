package javax.microedition.io;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.net.SocketException;

public class SocketConnectionImpl implements SocketConnection {
    private static final int CONNECT_TIMEOUT_MS = 15000;

    private final String host;
    private final int port;
    private final Socket socket;
    private final InputStream in;
    private final OutputStream out;

    public SocketConnectionImpl(String url) throws IOException {
        if (url == null || !url.startsWith("socket://")) {
            throw new IllegalArgumentException("Invalid socket URL: " + url);
        }

        String target = url.substring("socket://".length());
        int semiIdx = target.indexOf(';');
        if (semiIdx >= 0) {
            target = target.substring(0, semiIdx);
        }
        int slashIdx = target.indexOf('/');
        if (slashIdx >= 0) {
            target = target.substring(0, slashIdx);
        }
        target = target.trim();

        String parsedHost;
        String portStr;
        if (target.startsWith("[")) {
            int closeBracket = target.indexOf(']');
            if (closeBracket < 0 || closeBracket + 2 > target.length() || target.charAt(closeBracket + 1) != ':') {
                throw new IllegalArgumentException("Invalid IPv6 socket URL: " + url);
            }
            parsedHost = target.substring(1, closeBracket).trim();
            portStr = target.substring(closeBracket + 2).trim();
        } else {
            int colonIdx = target.lastIndexOf(':');
            if (colonIdx <= 0 || colonIdx == target.length() - 1) {
                throw new IllegalArgumentException("Missing host or port in socket URL: " + url);
            }
            parsedHost = target.substring(0, colonIdx).trim();
            portStr = target.substring(colonIdx + 1).trim();
        }

        int parsedPort;
        try {
            parsedPort = Integer.parseInt(portStr);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Invalid port in socket URL: " + url, e);
        }
        if (parsedPort <= 0 || parsedPort > 65535) {
            throw new IllegalArgumentException("Port out of range in socket URL: " + url);
        }

        this.host = parsedHost;
        this.port = parsedPort;
        Socket connectedSocket = null;
        try {
            connectedSocket = ProxyConfig.connectTcp(this.host, this.port, CONNECT_TIMEOUT_MS);
            this.socket = connectedSocket;
            this.in = this.socket.getInputStream();
            this.out = this.socket.getOutputStream();
            String via = ProxyConfig.isEnabled() ? (" via " + ProxyConfig.describe()) : "";
            System.out.println("[WebJ2ME-Net] Socket connected: " + this.host + ":" + this.port + via);
        } catch (IOException e) {
            if (connectedSocket != null) {
                try {
                    connectedSocket.close();
                } catch (IOException ignored) {
                }
            }
            System.err.println("[WebJ2ME-Net] Socket connect failed (" + this.host + ":" + this.port + "): " + e.getMessage());
            throw e;
        }
    }

    @Override
    public InputStream openInputStream() {
        return in;
    }

    @Override
    public DataInputStream openDataInputStream() {
        return new DataInputStream(in);
    }

    @Override
    public OutputStream openOutputStream() {
        return out;
    }

    @Override
    public DataOutputStream openDataOutputStream() {
        return new DataOutputStream(out);
    }

    @Override
    public void close() {
        try {
            in.close();
        } catch (Exception ignored) {
        }
        try {
            out.close();
        } catch (Exception ignored) {
        }
        try {
            socket.close();
        } catch (Exception ignored) {
        }
    }

    @Override
    public String getAddress() {
        try {
            if (socket.getInetAddress() != null) {
                return socket.getInetAddress().getHostAddress();
            }
        } catch (Exception ignored) {
        }
        return host;
    }

    @Override
    public String getLocalAddress() {
        try {
            if (socket.getLocalAddress() != null) {
                return socket.getLocalAddress().getHostAddress();
            }
        } catch (Exception ignored) {
        }
        return "127.0.0.1";
    }

    @Override
    public int getLocalPort() {
        try {
            return socket.getLocalPort();
        } catch (Exception e) {
            return -1;
        }
    }

    @Override
    public int getPort() {
        try {
            int p = socket.getPort();
            return p > 0 ? p : port;
        } catch (Exception e) {
            return port;
        }
    }

    @Override
    public int getSocketOption(byte option) {
        try {
            switch (option) {
                case DELAY:
                    return socket.getTcpNoDelay() ? 1 : 0;
                case KEEPALIVE:
                    return socket.getKeepAlive() ? 1 : 0;
                case LINGER:
                    return Math.max(0, socket.getSoLinger());
                case RCVBUF:
                    return socket.getReceiveBufferSize();
                case SNDBUF:
                    return socket.getSendBufferSize();
                default:
                    return 0;
            }
        } catch (SocketException e) {
            return 0;
        }
    }

    @Override
    public void setSocketOption(byte option, int value) {
        try {
            switch (option) {
                case DELAY:
                    socket.setTcpNoDelay(value != 0);
                    break;
                case KEEPALIVE:
                    socket.setKeepAlive(value != 0);
                    break;
                case LINGER:
                    socket.setSoLinger(value > 0, Math.max(0, value));
                    break;
                case RCVBUF:
                    if (value > 0) {
                        socket.setReceiveBufferSize(value);
                    }
                    break;
                case SNDBUF:
                    if (value > 0) {
                        socket.setSendBufferSize(value);
                    }
                    break;
                default:
                    break;
            }
        } catch (SocketException ignored) {
        }
    }
}
