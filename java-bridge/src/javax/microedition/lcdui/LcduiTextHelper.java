package javax.microedition.lcdui;

public final class LcduiTextHelper {
    private LcduiTextHelper() {
    }

    private static TextField findActiveTextField(Form form) {
        if (form == null || form.items == null || form.items.isEmpty()) {
            return null;
        }
        int idx = form.focusedItem;
        if (idx >= 0 && idx < form.items.size()) {
            Item focused = form.items.get(idx);
            if (focused instanceof TextField) {
                return (TextField) focused;
            }
        }
        for (int i = 0; i < form.items.size(); i++) {
            Item item = form.items.get(i);
            if (item instanceof TextField) {
                return (TextField) item;
            }
        }
        return null;
    }

    public static String getDisplayInfoJson(Displayable d) {
        if (d == null) {
            return "{\"displayType\":\"None\",\"title\":\"\",\"isTextInput\":false,\"text\":\"\",\"label\":\"\",\"commands\":[]}";
        }

        String displayType = d.getClass().getSimpleName();
        if (displayType == null || displayType.isEmpty()) {
            displayType = (d instanceof Canvas) ? "Canvas" : "Screen";
        }

        String title = d.getTitle() != null ? d.getTitle() : "";
        boolean isTextInput = false;
        String text = "";
        String label = "";

        if (d instanceof TextBox) {
            TextBox tb = (TextBox) d;
            isTextInput = true;
            text = tb.getString() != null ? tb.getString() : "";
            label = title;
        } else if (d instanceof Form) {
            TextField tf = findActiveTextField((Form) d);
            if (tf != null) {
                isTextInput = true;
                text = tf.getString() != null ? tf.getString() : "";
                label = tf.getLabel() != null ? tf.getLabel() : "";
            }
        }

        StringBuilder cmds = new StringBuilder("[");
        if (d.commands != null) {
            synchronized (d.commands) {
                for (int i = 0; i < d.commands.size(); i++) {
                    Command c = d.commands.get(i);
                    if (i > 0) {
                        cmds.append(',');
                    }
                    String clabel = (c != null && c.getLabel() != null) ? c.getLabel() : "";
                    cmds.append('"').append(escapeJson(clabel)).append('"');
                }
            }
        }
        cmds.append(']');

        return "{\"displayType\":\"" + escapeJson(displayType) + "\""
            + ",\"title\":\"" + escapeJson(title) + "\""
            + ",\"isTextInput\":" + isTextInput
            + ",\"text\":\"" + escapeJson(text) + "\""
            + ",\"label\":\"" + escapeJson(label) + "\""
            + ",\"commands\":" + cmds.toString()
            + "}";
    }

    public static boolean setActiveText(Displayable d, String value, boolean submit) {
        if (d == null) {
            return false;
        }
        String safeVal = value != null ? value : "";

        if (d instanceof TextBox) {
            TextBox tb = (TextBox) d;
            int max = tb.getMaxSize();
            if (max > 0 && safeVal.length() > max) {
                safeVal = safeVal.substring(0, max);
            }
            tb.setString(safeVal);
            tb._invalidate();
            if (submit) {
                tb.doLeftCommand();
            }
            return true;
        }

        if (d instanceof Form) {
            Form form = (Form) d;
            TextField tf = findActiveTextField(form);
            if (tf == null) {
                return false;
            }
            int max = tf.getMaxSize();
            if (max > 0 && safeVal.length() > max) {
                safeVal = safeVal.substring(0, max);
            }
            tf.setString(safeVal);
            if (form.listener != null) {
                form.listener.itemStateChanged(tf);
            }
            form._invalidate();
            if (submit) {
                form.doLeftCommand();
            }
            return true;
        }

        return false;
    }

    public static void triggerCommand(Displayable d, boolean left) {
        if (d == null) {
            return;
        }
        if (left) {
            d.doLeftCommand();
        } else {
            d.doRightCommand();
        }
    }

    public static void syncSize(Displayable d, int w, int h) {
        if (d != null) {
            d.width = w;
            d.height = h;
        }
    }

    public static String escapeJson(String s) {
        if (s == null || s.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder(s.length() + 8);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':
                    sb.append("\\\"");
                    break;
                case '\\':
                    sb.append("\\\\");
                    break;
                case '\b':
                    sb.append("\\b");
                    break;
                case '\f':
                    sb.append("\\f");
                    break;
                case '\n':
                    sb.append("\\n");
                    break;
                case '\r':
                    sb.append("\\r");
                    break;
                case '\t':
                    sb.append("\\t");
                    break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                    break;
            }
        }
        return sb.toString();
    }
}
