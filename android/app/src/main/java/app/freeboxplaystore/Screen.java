package app.freeboxplaystore;

import android.graphics.Point;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.os.Build;
import android.util.Log;
import android.view.Display;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Locale;

/** Ce que la télé sait afficher et l'appareil décoder : la page choisit la version des films en conséquence. */
final class Screen {
    private static final String[][] CODECS = {{"avc", "video/avc"}, {"hevc", "video/hevc"}, {"av1", "video/av01"}};
    private static final int[][] SIZES = {{3840, 2160}, {1920, 1080}, {1280, 720}};
    /** indices : les constantes de Display.HdrCapabilities */
    private static final String[] HDR = {null, "dv", "hdr10", "hlg", "hdr10+"};

    private static Object decoders;

    private Screen() { }

    static JSONObject describe(Display display) {
        JSONObject out = new JSONObject();
        try {
            int[] size = largest(display);
            out.put("width", size[0]);
            out.put("height", size[1]);
            out.put("hdr", hdr(display));
            out.put("video", decoders());
        } catch (JSONException | RuntimeException e) {
            Log.w("FreeboxPlaystore", "Écran non détecté", e);
        }
        return out;
    }

    /** La plus grande définition de la télé, même quand l'interface est dessinée en 1080p. */
    @SuppressWarnings("deprecation")
    private static int[] largest(Display display) {
        Point size = new Point();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            for (Display.Mode mode : display.getSupportedModes()) {
                if (mode.getPhysicalHeight() > size.y) size.set(mode.getPhysicalWidth(), mode.getPhysicalHeight());
            }
        } else {
            display.getRealSize(size);
            // Fire OS 5 : la définition de la télé est dans une propriété du système, « 3840x2160 »
            String[] parts = systemProperty("sys.display-size").split("x");
            if (parts.length == 2 && parts[0].matches("\\d{3,5}") && parts[1].matches("\\d{3,5}")
                    && Integer.parseInt(parts[1]) > size.y) {
                size.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]));
            }
        }
        return new int[]{size.x, size.y};
    }

    private static String systemProperty(String name) {
        try {
            Object value = Class.forName("android.os.SystemProperties").getMethod("get", String.class).invoke(null, name);
            return value == null ? "" : value.toString();
        } catch (ReflectiveOperationException e) {
            return "";
        }
    }

    @SuppressWarnings("deprecation")
    private static Object hdr(Display display) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return JSONObject.NULL;
        Display.HdrCapabilities capabilities = display.getHdrCapabilities();
        JSONArray out = new JSONArray();
        if (capabilities == null) return out;
        for (int type : capabilities.getSupportedHdrTypes()) {
            if (type > 0 && type < HDR.length) out.put(HDR[type]);
        }
        return out;
    }

    /** La plus grande hauteur décodée par le matériel, format par format (0 : pas décodé). */
    private static synchronized Object decoders() throws JSONException {
        if (decoders != null) return decoders;
        JSONObject out = new JSONObject();
        for (String[] codec : CODECS) out.put(codec[0], 0);
        for (MediaCodecInfo info : new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()) {
            if (info.isEncoder() || !hardware(info)) continue;
            for (String type : info.getSupportedTypes()) {
                for (String[] codec : CODECS) {
                    if (!codec[1].equalsIgnoreCase(type)) continue;
                    MediaCodecInfo.VideoCapabilities video = info.getCapabilitiesForType(type).getVideoCapabilities();
                    for (int[] size : SIZES) {
                        if (video.isSizeSupported(size[0], size[1])) {
                            out.put(codec[0], Math.max(out.getInt(codec[0]), size[1]));
                            break;
                        }
                    }
                }
            }
        }
        // sans même un décodeur H.264, la liste n'est pas fiable (émulateur) : on ne conclut rien
        decoders = out.getInt("avc") == 0 ? JSONObject.NULL : out;
        return decoders;
    }

    private static boolean hardware(MediaCodecInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return info.isHardwareAccelerated();
        String name = info.getName().toLowerCase(Locale.ROOT);
        return !name.startsWith("omx.google.") && !name.startsWith("c2.android.");
    }
}
