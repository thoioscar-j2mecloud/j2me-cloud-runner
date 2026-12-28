package webj2me;

import java.awt.image.BufferedImage;
import java.io.BufferedReader;
import java.io.DataOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

import javax.microedition.lcdui.Display;
import javax.microedition.lcdui.Displayable;
import javax.microedition.lcdui.LcduiTextHelper;

import org.recompile.mobile.Mobile;
import org.recompile.mobile.MobilePlatform;
import org.recompile.mobile.PlatformImage;

public class WebRunner {
    private static final byte PACKET_FRAME = 1;
    private static final byte PACKET_META = 2;

    private volatile int width = 240;
    private volatile int height = 320;
    private volatile int activeFps = 24;
    private volatile int idleFps = 4;
    private volatile int viewerCount = 0;

    private final AtomicBoolean dirty = new AtomicBoolean(true);
    private final AtomicBoolean snapshotRequested = new AtomicBoolean(true);
    private final AtomicBoolean running = new AtomicBoolean(true);
    private final AtomicLong paintCount = new AtomicLong(0);

    private volatile int realFps = 0;
    private volatile int sentFps = 0;
    private volatile long lastEncodeUs = 0;

    private final Object frameLock = new Object();
    private final Object socketWriteLock = new Object();
    private volatile Socket clientSocket;
    private volatile DataOutputStream clientOut;

    private final ExecutorService inputPool = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "WebJ2ME-Input");
        t.setDaemon(true);
        return t;
    });

    public static void main(String[] args) throws Exception {
        String jarPath = null;
        int width = 240;
        int height = 320;
        int fps = 20;
        int idleFps = 6;

        for (int i = 0; i < args.length; i++) {
            String arg = args[i];
            if ("--jar".equals(arg) && i + 1 < args.length) {
                jarPath = args[++i];
            } else if ("--width".equals(arg) && i + 1 < args.length) {
                width = parseIntSafe(args[++i], 240);
            } else if ("--height".equals(arg) && i + 1 < args.length) {
                height = parseIntSafe(args[++i], 320);
            } else if ("--fps".equals(arg) && i + 1 < args.length) {
                fps = parseIntSafe(args[++i], 20);
            } else if ("--idle-fps".equals(arg) && i + 1 < args.length) {
                idleFps = parseIntSafe(args[++i], 6);
            }
        }

        if (jarPath == null || jarPath.trim().isEmpty()) {
            System.err.println("Usage: WebRunner --jar <path> [--width 240] [--height 320] [--fps 20] [--idle-fps 6]");
            System.exit(1);
            return;
        }

        File jarFile = new File(jarPath);
        if (!jarFile.isFile()) {
            System.err.println("JAR file not found: " + jarFile.getAbsolutePath());
            System.exit(1);
            return;
        }

        WebRunner runner = new WebRunner();
        runner.width = Math.max(96, Math.min(1080, width));
        runner.height = Math.max(96, Math.min(1920, height));
        runner.activeFps = Math.max(1, Math.min(60, fps));
        runner.idleFps = Math.max(1, Math.min(60, idleFps));

        runner.boot(jarFile);
    }

    private static int parseIntSafe(String val, int fallback) {
        try {
            return Integer.parseInt(val.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    private void boot(File jarFile) throws Exception {
        System.setProperty("java.awt.headless", "true");
        if (javax.microedition.io.ProxyConfig.isEnabled()) {
            System.out.println("[WebJ2ME-Net] Proxy enabled: " + javax.microedition.io.ProxyConfig.describe());
        }
        // Set before constructing MobilePlatform so checkFileEncoding() never calls System.exit(0)
        MobilePlatform.isLibretro = true;
        Mobile.sound = false;
        Mobile.numExclusiveSynths = 1;
        Mobile.minLogLevel = Mobile.LOG_INFO;

        Mobile.setPlatform(new MobilePlatform(width, height), new Runnable() {
            @Override
            public void run() {
            }
        });

        applyConfigSettings(idleFps);
        Mobile.compatOverridePlatformChecks = false;

        String jarUri = jarFile.toURI().toString();
        if (!Mobile.getPlatform().load(jarUri)) {
            System.err.println("[WebJ2ME] Failed to load JAR: " + jarUri);
            System.exit(2);
            return;
        }

        // Re-apply after load() because load() invokes Mobile.config.init(suitename)
        applyConfigSettings(idleFps);
        Mobile.updateSettings();
        Mobile.compatOverridePlatformChecks = false;
        Mobile.sound = false;
        Mobile.numExclusiveSynths = 1;
        Mobile.getPlatform().resizeLCD(width, height);

        Mobile.getPlatform().setPainter(new Runnable() {
            @Override
            public void run() {
                paintCount.incrementAndGet();
                markDirty();
            }
        });

        final ServerSocket serverSocket = new ServerSocket(0, 2, InetAddress.getLoopbackAddress());
        int port = serverSocket.getLocalPort();

        Thread acceptThread = new Thread(() -> acceptLoop(serverSocket), "WebJ2ME-IPC-Accept");
        acceptThread.setDaemon(true);
        acceptThread.start();

        Thread frameThread = new Thread(this::frameLoop, "WebJ2ME-FrameEncoder");
        frameThread.setDaemon(true);
        frameThread.start();

        System.out.println("@@WEBJ2ME_READY port=" + port + "@@");
        System.out.flush();

        Thread midletThread = new Thread(() -> {
            try {
                Mobile.getPlatform().runJar();
            } catch (Throwable t) {
                System.err.println("[WebJ2ME] MIDlet thread error: " + t.getMessage());
                t.printStackTrace(System.err);
            }
        }, "MIDlet-Main");
        midletThread.start();

        // Keep JVM alive until quit command or explicit exit
        while (running.get()) {
            try {
                Thread.sleep(500);
            } catch (InterruptedException e) {
                break;
            }
        }
    }

    private void applyConfigSettings(int targetFps) {
        if (Mobile.config == null) {
            return;
        }
        Mobile.config.settings.put("scrwidth", String.valueOf(width));
        Mobile.config.settings.put("scrheight", String.valueOf(height));
        Mobile.config.settings.put("phone", "Standard");
        Mobile.config.settings.put("fps", String.valueOf(targetFps));
        Mobile.config.settings.put("compatoverrideplatchecks", "off");
        if (Mobile.config.sysSettings != null) {
            Mobile.config.sysSettings.put("sound", "off");
        }
    }

    private void applyTargetFps() {
        int targetFps = viewerCount > 0 ? activeFps : idleFps;
        if (Mobile.config != null) {
            Mobile.config.settings.put("fps", String.valueOf(targetFps));
            try {
                Mobile.updateSettings();
            } catch (Throwable ignored) {
            }
        }
        Mobile.sound = false;
        Mobile.numExclusiveSynths = 1;
    }

    private void acceptLoop(ServerSocket serverSocket) {
        while (running.get()) {
            try {
                Socket sock = serverSocket.accept();
                sock.setTcpNoDelay(true);
                setClientSocket(sock);
                markDirty();
                requestSnapshot();
                readCommands(sock);
            } catch (IOException e) {
                if (running.get()) {
                    try {
                        Thread.sleep(200);
                    } catch (InterruptedException ignored) {
                        break;
                    }
                }
            }
        }
        try {
            serverSocket.close();
        } catch (IOException ignored) {
        }
    }

    private void setClientSocket(Socket sock) {
        synchronized (socketWriteLock) {
            if (clientSocket != null && clientSocket != sock) {
                try {
                    clientSocket.close();
                } catch (IOException ignored) {
                }
            }
            clientSocket = sock;
            try {
                clientOut = new DataOutputStream(sock.getOutputStream());
            } catch (IOException e) {
                clientOut = null;
            }
        }
    }

    private void readCommands(Socket sock) {
        try (BufferedReader reader = new BufferedReader(
            new InputStreamReader(sock.getInputStream(), StandardCharsets.UTF_8)
        )) {
            String line;
            while (running.get() && (line = reader.readLine()) != null) {
                String trimmed = line.trim();
                if (!trimmed.isEmpty()) {
                    handleCommand(trimmed);
                }
            }
        } catch (IOException ignored) {
        } finally {
            synchronized (socketWriteLock) {
                if (clientSocket == sock) {
                    clientSocket = null;
                    clientOut = null;
                }
            }
        }
    }

    private void markDirty() {
        dirty.set(true);
        synchronized (frameLock) {
            frameLock.notifyAll();
        }
    }

    private void requestSnapshot() {
        snapshotRequested.set(true);
        synchronized (frameLock) {
            frameLock.notifyAll();
        }
    }

    private void frameLoop() {
        final FastPngEncoder pngEncoder = new FastPngEncoder();
        int[] workPixels = null;
        int[] prevPixels = null;
        int lastEncodedW = 0;
        int lastEncodedH = 0;

        String lastMetaJson = "";
        long lastMetaSentAt = 0L;
        long lastFrameSentAt = 0L;
        long windowStartMs = System.currentTimeMillis();
        long lastPaintCount = paintCount.get();
        long sentInWindow = 0L;

        while (running.get()) {
            try {
                boolean hasClient = clientOut != null;
                if (!hasClient) {
                    synchronized (frameLock) {
                        frameLock.wait(100);
                    }
                    continue;
                }

                long now = System.currentTimeMillis();
                long windowElapsed = now - windowStartMs;
                if (windowElapsed >= 1000L) {
                    long curPaints = paintCount.get();
                    realFps = (int) Math.round(((curPaints - lastPaintCount) * 1000.0) / windowElapsed);
                    sentFps = (int) Math.round((sentInWindow * 1000.0) / windowElapsed);
                    lastPaintCount = curPaints;
                    sentInWindow = 0L;
                    windowStartMs = now;
                }

                boolean hasViewers = viewerCount > 0;
                boolean needSnapshot = snapshotRequested.getAndSet(false);
                long minGapMs = Math.max(16L, 1000L / Math.max(1, activeFps));
                long sinceLastFrame = now - lastFrameSentAt;
                boolean isDirty = dirty.getAndSet(false);

                if (hasViewers && isDirty && sinceLastFrame < minGapMs && !needSnapshot) {
                    dirty.set(true);
                    isDirty = false;
                }

                if ((hasViewers && isDirty) || needSnapshot) {
                    MobilePlatform platform = Mobile.getPlatform();
                    PlatformImage front = platform != null ? platform.getLcdFrontbuffer() : null;
                    int cw = 0;
                    int ch = 0;
                    boolean copied = false;

                    if (front != null) {
                        synchronized (front) {
                            BufferedImage srcCanvas = front.getCanvas();
                            if (srcCanvas != null) {
                                cw = srcCanvas.getWidth();
                                ch = srcCanvas.getHeight();
                                int pixelCount = cw * ch;
                                if (workPixels == null || workPixels.length != pixelCount) {
                                    workPixels = new int[pixelCount];
                                }
                                int[] rawBuf = front.getDataBuffer();
                                if (rawBuf != null && rawBuf.length >= pixelCount) {
                                    System.arraycopy(rawBuf, 0, workPixels, 0, pixelCount);
                                } else {
                                    srcCanvas.getRGB(0, 0, cw, ch, workPixels, 0, cw);
                                }
                                copied = true;
                            }
                        }
                    }

                    if (copied && cw > 0 && ch > 0) {
                        int pixelCount = cw * ch;
                        boolean changed = needSnapshot
                            || prevPixels == null
                            || prevPixels.length != pixelCount
                            || lastEncodedW != cw
                            || lastEncodedH != ch
                            || !Arrays.equals(prevPixels, workPixels);

                        if (changed) {
                            if (prevPixels == null || prevPixels.length != pixelCount) {
                                prevPixels = new int[pixelCount];
                            }
                            System.arraycopy(workPixels, 0, prevPixels, 0, pixelCount);
                            lastEncodedW = cw;
                            lastEncodedH = ch;

                            long t0 = System.nanoTime();
                            byte[] pngBytes = pngEncoder.encodeRgb(workPixels, cw, ch);
                            lastEncodeUs = (System.nanoTime() - t0) / 1000L;

                            sendPacket(PACKET_FRAME, pngBytes);
                            lastFrameSentAt = System.currentTimeMillis();
                            sentInWindow++;
                        }
                    }
                }

                now = System.currentTimeMillis();
                if (now - lastMetaSentAt >= 1000L) {
                    String metaJson = buildMetaJson();
                    if (!metaJson.equals(lastMetaJson) || now - lastMetaSentAt >= 2000L) {
                        lastMetaJson = metaJson;
                        lastMetaSentAt = now;
                        sendPacket(PACKET_META, metaJson.getBytes(StandardCharsets.UTF_8));
                    }
                }

                long waitMs = hasViewers ? minGapMs : 250L;
                if (hasViewers && dirty.get()) {
                    long rem = minGapMs - (System.currentTimeMillis() - lastFrameSentAt);
                    waitMs = Math.max(4L, Math.min(waitMs, rem));
                }
                synchronized (frameLock) {
                    if (!snapshotRequested.get() && (!hasViewers || !dirty.get())) {
                        frameLock.wait(waitMs);
                    } else if (hasViewers && dirty.get()) {
                        frameLock.wait(waitMs);
                    }
                }
            } catch (InterruptedException e) {
                break;
            } catch (Throwable t) {
                try {
                    Thread.sleep(100);
                } catch (InterruptedException ignored) {
                    break;
                }
            }
        }
    }

    private String buildMetaJson() {
        Display disp = Mobile.getDisplay();
        Displayable current = disp != null ? disp.getCurrent() : null;
        String displayInfo = LcduiTextHelper.getDisplayInfoJson(current);
        int currentFps = viewerCount > 0 ? activeFps : idleFps;
        Runtime rt = Runtime.getRuntime();
        long heapUsedMb = Math.round((rt.totalMemory() - rt.freeMemory()) / (1024.0 * 1024.0));
        long heapMaxMb = Math.round(rt.maxMemory() / (1024.0 * 1024.0));
        // Inject runtime stats into JSON object produced by LcduiTextHelper
        if (displayInfo.endsWith("}")) {
            displayInfo = displayInfo.substring(0, displayInfo.length() - 1)
                + ",\"w\":" + width
                + ",\"h\":" + height
                + ",\"fps\":" + currentFps
                + ",\"realFps\":" + realFps
                + ",\"sentFps\":" + sentFps
                + ",\"heapUsedMb\":" + heapUsedMb
                + ",\"heapMaxMb\":" + heapMaxMb
                + ",\"encodeUs\":" + lastEncodeUs
                + ",\"paused\":" + Mobile.isPaused
                + ",\"terminated\":" + MobilePlatform.appTerminated
                + ",\"viewerCount\":" + viewerCount
                + "}";
        }
        return displayInfo;
    }

    private void sendPacket(byte type, byte[] payload) {
        synchronized (socketWriteLock) {
            if (clientOut == null) {
                return;
            }
            try {
                clientOut.writeByte(type);
                clientOut.writeInt(payload.length);
                clientOut.write(payload);
                clientOut.flush();
            } catch (IOException e) {
                clientOut = null;
                if (clientSocket != null) {
                    try {
                        clientSocket.close();
                    } catch (IOException ignored) {
                    }
                    clientSocket = null;
                }
            }
        }
    }

    private void emitMetaNow() {
        String metaJson = buildMetaJson();
        sendPacket(PACKET_META, metaJson.getBytes(StandardCharsets.UTF_8));
    }

    private void handleCommand(String jsonLine) {
        Map<String, Object> cmd = parseMiniJson(jsonLine);
        Object typeObj = cmd.get("t");
        if (!(typeObj instanceof String)) {
            return;
        }
        String t = (String) typeObj;

        if ("key".equals(t)) {
            int code = getInt(cmd, "code", 0);
            boolean down = getBool(cmd, "down", true);
            if (code != 0) {
                if (down) {
                    MobilePlatform.keyPressed(code);
                } else {
                    MobilePlatform.keyReleased(code);
                }
                markDirty();
            }
        } else if ("keyTap".equals(t)) {
            final int code = getInt(cmd, "code", 0);
            if (code != 0) {
                inputPool.submit(() -> {
                    MobilePlatform.keyPressed(code);
                    sleepQuiet(35);
                    MobilePlatform.keyReleased(code);
                    markDirty();
                });
            }
        } else if ("ptr".equals(t)) {
            String act = getStr(cmd, "act", "");
            int x = getInt(cmd, "x", 0);
            int y = getInt(cmd, "y", 0);
            if ("down".equals(act)) {
                MobilePlatform.pointerPressed(x, y);
            } else if ("move".equals(act)) {
                MobilePlatform.pointerDragged(x, y);
            } else if ("up".equals(act)) {
                MobilePlatform.pointerReleased(x, y);
            }
            markDirty();
        } else if ("text".equals(t)) {
            final String value = getStr(cmd, "value", "");
            final boolean submit = getBool(cmd, "submit", false);
            final String mode = getStr(cmd, "mode", "auto");
            handleTextInput(value, submit, mode);
        } else if ("cmd".equals(t)) {
            String side = getStr(cmd, "side", "left");
            final int keyCode = "right".equals(side) ? -7 : -6;
            inputPool.submit(() -> {
                MobilePlatform.keyPressed(keyCode);
                sleepQuiet(35);
                MobilePlatform.keyReleased(keyCode);
                markDirty();
                emitMetaNow();
            });
        } else if ("viewers".equals(t)) {
            int count = Math.max(0, getInt(cmd, "count", 0));
            this.viewerCount = count;
            applyTargetFps();
            if (count > 0) {
                markDirty();
                requestSnapshot();
            }
            emitMetaNow();
        } else if ("snapshot".equals(t)) {
            requestSnapshot();
        } else if ("fps".equals(t)) {
            if (cmd.containsKey("active")) {
                this.activeFps = Math.max(1, Math.min(60, getInt(cmd, "active", activeFps)));
            }
            if (cmd.containsKey("idle")) {
                this.idleFps = Math.max(1, Math.min(60, getInt(cmd, "idle", idleFps)));
            }
            applyTargetFps();
            emitMetaNow();
        } else if ("pause".equals(t)) {
            boolean wantPaused = getBool(cmd, "paused", !Mobile.isPaused);
            if (wantPaused != Mobile.isPaused) {
                MobilePlatform.pauseResumeApp();
                markDirty();
                requestSnapshot();
                emitMetaNow();
            }
        } else if ("resize".equals(t)) {
            final int nw = Math.max(96, Math.min(1080, getInt(cmd, "w", width)));
            final int nh = Math.max(96, Math.min(1920, getInt(cmd, "h", height)));
            if (nw != width || nh != height) {
                width = nw;
                height = nh;
                applyConfigSettings(viewerCount > 0 ? activeFps : idleFps);
                Display disp = Mobile.getDisplay();
                if (disp != null) {
                    final Displayable cur = disp.getCurrent();
                    final AtomicBoolean done = new AtomicBoolean(false);
                    disp.postInputEvent(() -> {
                        try {
                            LcduiTextHelper.syncSize(cur, nw, nh);
                            Mobile.getPlatform().resizeLCD(nw, nh);
                            LcduiTextHelper.syncSize(disp.getCurrent(), nw, nh);
                        } finally {
                            done.set(true);
                        }
                    });
                    long deadline = System.currentTimeMillis() + 500;
                    while (!done.get() && System.currentTimeMillis() < deadline) {
                        sleepQuiet(10);
                    }
                } else {
                    Mobile.getPlatform().resizeLCD(nw, nh);
                }
                markDirty();
                requestSnapshot();
                emitMetaNow();
            }
        } else if ("quit".equals(t)) {
            running.set(false);
            synchronized (frameLock) {
                frameLock.notifyAll();
            }
            System.exit(0);
        }
    }

    private void handleTextInput(final String value, final boolean submit, final String mode) {
        Display disp = Mobile.getDisplay();
        if (!"keys".equals(mode) && disp != null && disp.getCurrent() != null) {
            final Displayable cur = disp.getCurrent();
            final AtomicBoolean done = new AtomicBoolean(false);
            final AtomicBoolean handled = new AtomicBoolean(false);
            disp.postInputEvent(() -> {
                try {
                    boolean ok = LcduiTextHelper.setActiveText(cur, value, submit);
                    handled.set(ok);
                } finally {
                    done.set(true);
                }
            });

            long deadline = System.currentTimeMillis() + 300;
            while (!done.get() && System.currentTimeMillis() < deadline) {
                sleepQuiet(10);
            }

            if (handled.get()) {
                markDirty();
                requestSnapshot();
                emitMetaNow();
                return;
            }
            if ("lcdui".equals(mode)) {
                return;
            }
        }

        // Fallback or explicit "keys" mode: type character-by-character directly into Canvas
        inputPool.submit(() -> {
            for (int i = 0; i < value.length(); i++) {
                int ch = value.charAt(i);
                MobilePlatform.keyPressed(ch);
                sleepQuiet(18);
                MobilePlatform.keyReleased(ch);
                sleepQuiet(12);
            }
            if (submit) {
                sleepQuiet(50);
                MobilePlatform.keyPressed(-5);
                sleepQuiet(35);
                MobilePlatform.keyReleased(-5);
            }
            markDirty();
        });
    }

    private static void sleepQuiet(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }

    private static String getStr(Map<String, Object> m, String k, String def) {
        Object v = m.get(k);
        return v instanceof String ? (String) v : def;
    }

    private static int getInt(Map<String, Object> m, String k, int def) {
        Object v = m.get(k);
        if (v instanceof Number) {
            return ((Number) v).intValue();
        }
        if (v instanceof String) {
            try {
                return Integer.parseInt((String) v);
            } catch (Exception ignored) {
            }
        }
        return def;
    }

    private static boolean getBool(Map<String, Object> m, String k, boolean def) {
        Object v = m.get(k);
        if (v instanceof Boolean) {
            return (Boolean) v;
        }
        return def;
    }

    /**
     * Minimal dependency-free flat JSON object parser supporting strings (with standard & unicode escapes),
     * integers, and booleans.
     */
    private static Map<String, Object> parseMiniJson(String json) {
        Map<String, Object> map = new HashMap<String, Object>();
        if (json == null) {
            return map;
        }
        int len = json.length();
        int i = 0;
        while (i < len && Character.isWhitespace(json.charAt(i))) i++;
        if (i >= len || json.charAt(i) != '{') {
            return map;
        }
        i++;

        while (i < len) {
            while (i < len && (Character.isWhitespace(json.charAt(i)) || json.charAt(i) == ',')) i++;
            if (i >= len || json.charAt(i) == '}') {
                break;
            }
            if (json.charAt(i) != '"') {
                break;
            }
            int[] nextPos = new int[1];
            String key = parseJsonString(json, i, nextPos);
            i = nextPos[0];

            while (i < len && Character.isWhitespace(json.charAt(i))) i++;
            if (i >= len || json.charAt(i) != ':') {
                break;
            }
            i++;
            while (i < len && Character.isWhitespace(json.charAt(i))) i++;
            if (i >= len) {
                break;
            }

            char c = json.charAt(i);
            Object val = null;
            if (c == '"') {
                val = parseJsonString(json, i, nextPos);
                i = nextPos[0];
            } else if (c == 't' && json.startsWith("true", i)) {
                val = Boolean.TRUE;
                i += 4;
            } else if (c == 'f' && json.startsWith("false", i)) {
                val = Boolean.FALSE;
                i += 5;
            } else if (c == 'n' && json.startsWith("null", i)) {
                val = null;
                i += 4;
            } else {
                int start = i;
                while (i < len) {
                    char nc = json.charAt(i);
                    if ((nc >= '0' && nc <= '9') || nc == '-' || nc == '+' || nc == '.') {
                        i++;
                    } else {
                        break;
                    }
                }
                if (i > start) {
                    String numStr = json.substring(start, i);
                    try {
                        val = Long.parseLong(numStr);
                    } catch (NumberFormatException ignored) {
                    }
                } else {
                    break;
                }
            }
            map.put(key, val);
        }
        return map;
    }

    private static String parseJsonString(String s, int quoteStart, int[] outNextIndex) {
        StringBuilder sb = new StringBuilder();
        int i = quoteStart + 1;
        int len = s.length();
        while (i < len) {
            char c = s.charAt(i++);
            if (c == '"') {
                outNextIndex[0] = i;
                return sb.toString();
            }
            if (c == '\\' && i < len) {
                char esc = s.charAt(i++);
                switch (esc) {
                    case '"': sb.append('"'); break;
                    case '\\': sb.append('\\'); break;
                    case '/': sb.append('/'); break;
                    case 'b': sb.append('\b'); break;
                    case 'f': sb.append('\f'); break;
                    case 'n': sb.append('\n'); break;
                    case 'r': sb.append('\r'); break;
                    case 't': sb.append('\t'); break;
                    case 'u':
                        if (i + 4 <= len) {
                            try {
                                sb.append((char) Integer.parseInt(s.substring(i, i + 4), 16));
                                i += 4;
                            } catch (NumberFormatException ignored) {
                            }
                        }
                        break;
                    default:
                        sb.append(esc);
                        break;
                }
            } else {
                sb.append(c);
            }
        }
        outNextIndex[0] = len;
        return sb.toString();
    }
}
