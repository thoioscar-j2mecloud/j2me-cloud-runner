package javax.microedition.lcdui;

import org.recompile.mobile.PlatformImage;

public class Graphics extends org.recompile.mobile.PlatformGraphics {
    public Graphics(PlatformImage image) {
        super(image);
    }

    @Override
    public void drawImage(Image image, int x, int y, int anchor) {
        if (image == null) {
            return;
        }
        super.drawImage(image, x, y, anchor);
    }

    @Override
    public void drawRegion(Image image, int subx, int suby, int subw, int subh, int transform, int x, int y, int anchor) {
        if (image == null || subw <= 0 || subh <= 0) {
            return;
        }
        int iw = image.getWidth();
        int ih = image.getHeight();
        if (iw <= 0 || ih <= 0) {
            return;
        }
        if (subx < 0) {
            subw += subx;
            subx = 0;
        }
        if (suby < 0) {
            subh += suby;
            suby = 0;
        }
        if (subx >= iw || suby >= ih || subw <= 0 || subh <= 0) {
            return;
        }
        if (subx + subw > iw) {
            subw = iw - subx;
        }
        if (suby + subh > ih) {
            subh = ih - suby;
        }
        if (subw <= 0 || subh <= 0) {
            return;
        }
        super.drawRegion(image, subx, suby, subw, subh, transform, x, y, anchor);
    }
}
