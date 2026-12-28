package webj2me;

import java.io.ByteArrayOutputStream;
import java.util.zip.CRC32;
import java.util.zip.Deflater;

/**
 * Reusable, low-allocation lossless 24-bit RGB PNG encoder operating directly on int[] pixel buffers.
 */
public final class FastPngEncoder {
    private static final byte[] PNG_SIG = new byte[] {
        (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
    };
    private static final byte[] IHDR_TYPE = new byte[] { 'I', 'H', 'D', 'R' };
    private static final byte[] IDAT_TYPE = new byte[] { 'I', 'D', 'A', 'T' };
    private static final byte[] IEND_TYPE = new byte[] { 'I', 'E', 'N', 'D' };
    private static final byte[] EMPTY_DATA = new byte[0];

    private final Deflater deflater = new Deflater(Deflater.BEST_SPEED);
    private final CRC32 crc = new CRC32();
    private final ByteArrayOutputStream idatBaos = new ByteArrayOutputStream(32768);
    private final ByteArrayOutputStream pngOut = new ByteArrayOutputStream(32768);
    private final byte[] ihdrData = new byte[13];

    private byte[] rawScanlines;
    private byte[] deflateOut = new byte[16384];

    public byte[] encodeRgb(int[] pixels, int width, int height) {
        if (pixels == null || width <= 0 || height <= 0 || pixels.length < width * height) {
            throw new IllegalArgumentException("Invalid pixel buffer or dimensions");
        }

        final int stride = width * 3 + 1;
        final int rawLen = stride * height;
        if (rawScanlines == null || rawScanlines.length != rawLen) {
            rawScanlines = new byte[rawLen];
        }

        int srcIdx = 0;
        int dstIdx = 0;
        for (int y = 0; y < height; y++) {
            rawScanlines[dstIdx++] = 0; // Filter type 0 (None)
            for (int x = 0; x < width; x++) {
                int rgb = pixels[srcIdx++];
                rawScanlines[dstIdx++] = (byte) (rgb >>> 16);
                rawScanlines[dstIdx++] = (byte) (rgb >>> 8);
                rawScanlines[dstIdx++] = (byte) rgb;
            }
        }

        deflater.reset();
        deflater.setInput(rawScanlines, 0, rawLen);
        deflater.finish();

        idatBaos.reset();
        while (!deflater.finished()) {
            int n = deflater.deflate(deflateOut);
            if (n > 0) {
                idatBaos.write(deflateOut, 0, n);
            } else if (deflater.needsInput()) {
                break;
            }
        }

        pngOut.reset();
        pngOut.write(PNG_SIG, 0, PNG_SIG.length);

        writeIntBE(ihdrData, 0, width);
        writeIntBE(ihdrData, 4, height);
        ihdrData[8] = 8;  // Bit depth: 8
        ihdrData[9] = 2;  // Color type: Truecolor RGB
        ihdrData[10] = 0; // Compression: deflate
        ihdrData[11] = 0; // Filter: adaptive
        ihdrData[12] = 0; // Interlace: none
        writeChunk(pngOut, IHDR_TYPE, ihdrData, 0, 13);

        byte[] idatBytes = idatBaos.toByteArray();
        writeChunk(pngOut, IDAT_TYPE, idatBytes, 0, idatBytes.length);
        writeChunk(pngOut, IEND_TYPE, EMPTY_DATA, 0, 0);

        return pngOut.toByteArray();
    }

    private void writeChunk(ByteArrayOutputStream out, byte[] type, byte[] data, int off, int len) {
        writeIntBEStream(out, len);
        out.write(type, 0, 4);
        if (len > 0) {
            out.write(data, off, len);
        }
        crc.reset();
        crc.update(type, 0, 4);
        if (len > 0) {
            crc.update(data, off, len);
        }
        writeIntBEStream(out, (int) crc.getValue());
    }

    private static void writeIntBE(byte[] buf, int pos, int v) {
        buf[pos] = (byte) (v >>> 24);
        buf[pos + 1] = (byte) (v >>> 16);
        buf[pos + 2] = (byte) (v >>> 8);
        buf[pos + 3] = (byte) v;
    }

    private static void writeIntBEStream(ByteArrayOutputStream out, int v) {
        out.write((v >>> 24) & 0xFF);
        out.write((v >>> 16) & 0xFF);
        out.write((v >>> 8) & 0xFF);
        out.write(v & 0xFF);
    }
}
