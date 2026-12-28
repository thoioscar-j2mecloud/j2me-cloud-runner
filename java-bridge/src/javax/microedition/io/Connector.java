package javax.microedition.io;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

import javax.microedition.io.file.FileConnectionImpl;
import javax.wireless.messaging.MessageConnectionImpl;

import org.recompile.mobile.Mobile;

public class Connector {
    public static final int READ = 1;
    public static final int WRITE = 2;
    public static final int READ_WRITE = 3;

    public static Connection open(String name) throws IOException {
        return open(name, READ_WRITE, false);
    }

    public static Connection open(String name, int mode) throws IOException {
        return open(name, mode, false);
    }

    public static Connection open(String name, int mode, boolean timeouts) throws IOException {
        if (name == null) {
            throw new IllegalArgumentException("Connection URL cannot be null");
        }

        if (name.startsWith("scratchpad:")) {
            return new com.nttdocomo.util.ScratchPadConnection(name);
        }

        if (name.startsWith("resource:")) {
            return new InputConnectionImpl(name, mode, timeouts);
        }

        if (name.startsWith("socket://")) {
            return new SocketConnectionImpl(name);
        }

        if (name.startsWith("http://") || name.startsWith("https://")) {
            return new HttpConnectionImpl(name);
        }

        if (name.startsWith("file://")) {
            return new FileConnectionImpl(name, mode);
        }

        if (name.startsWith("dojanetstub://")) {
            return new HttpConnectionImpl(name);
        }

        if (Mobile.usingMessagingAPI || name.startsWith("sms://")) {
            return new MessageConnectionImpl(name);
        }

        throw new ConnectionNotFoundException("Unsupported protocol: " + name);
    }

    public static InputStream openInputStream(String name) throws IOException {
        if (name == null) {
            throw new IllegalArgumentException("Connection URL cannot be null");
        }
        if (name.startsWith("scratchpad:")) {
            return new com.nttdocomo.util.ScratchPadConnection(name).openInputStream();
        }
        Connection conn = open(name, READ, false);
        if (conn instanceof InputConnection) {
            return ((InputConnection) conn).openInputStream();
        }
        throw new IOException("Connection does not support InputStream: " + name);
    }

    public static DataInputStream openDataInputStream(String name) throws IOException {
        if (name == null) {
            throw new IllegalArgumentException("Connection URL cannot be null");
        }
        if (name.startsWith("scratchpad:")) {
            return new com.nttdocomo.util.ScratchPadConnection(name).openDataInputStream();
        }
        Connection conn = open(name, READ, false);
        if (conn instanceof InputConnection) {
            return ((InputConnection) conn).openDataInputStream();
        }
        throw new IOException("Connection does not support DataInputStream: " + name);
    }

    public static OutputStream openOutputStream(String name) throws IOException {
        if (name == null) {
            throw new IllegalArgumentException("Connection URL cannot be null");
        }
        if (name.startsWith("scratchpad:")) {
            return new com.nttdocomo.util.ScratchPadConnection(name).openOutputStream();
        }
        Connection conn = open(name, WRITE, false);
        if (conn instanceof OutputConnection) {
            return ((OutputConnection) conn).openOutputStream();
        }
        throw new IOException("Connection does not support OutputStream: " + name);
    }

    public static DataOutputStream openDataOutputStream(String name) throws IOException {
        if (name == null) {
            throw new IllegalArgumentException("Connection URL cannot be null");
        }
        if (name.startsWith("scratchpad:")) {
            return new com.nttdocomo.util.ScratchPadConnection(name).openDataOutputStream();
        }
        Connection conn = open(name, WRITE, false);
        if (conn instanceof OutputConnection) {
            return ((OutputConnection) conn).openDataOutputStream();
        }
        throw new IOException("Connection does not support DataOutputStream: " + name);
    }
}
