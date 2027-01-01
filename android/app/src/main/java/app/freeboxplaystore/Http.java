package app.freeboxplaystore;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Requêtes vers la Freebox. La page de l'application ne peut pas les faire elle-même (le navigateur les interdit). */
final class Http {
    private static final int MAX_TEXT = 8 * 1024 * 1024;
    private static final Pattern TEXT_TYPE = Pattern.compile("(?i)^(text/|application/(xhtml|xml|json)).*");
    private static final Pattern CHARSET = Pattern.compile("(?i)charset=\"?([\\w.:-]+)");

    private Http() { }

    static HttpURLConnection open(String url, String userAgent) throws IOException {
        URL target = new URL(url);
        if (!"https".equals(target.getProtocol())) throw new IOException("seules les adresses https sont acceptées");
        HttpURLConnection c = (HttpURLConnection) target.openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        if (userAgent != null) c.setRequestProperty("User-Agent", userAgent);
        c.setRequestProperty("Accept", "text/html,application/xhtml+xml,*/*;q=0.8");
        c.setRequestProperty("Accept-Language", "fr-FR,fr;q=0.9");
        return c;
    }

    /** Les en-têtes, et le contenu seulement si c'est du texte (ou asText) : on ne télécharge pas un film pour le lister. */
    static JSONObject fetchPage(String url, boolean asText, String userAgent) {
        JSONObject out = new JSONObject();
        HttpURLConnection c = null;
        try {
            c = open(url, userAgent);
            int status = c.getResponseCode();
            String type = c.getContentType() == null ? "" : c.getContentType();
            String disposition = c.getHeaderField("Content-Disposition");
            out.put("ok", status >= 200 && status < 300);
            out.put("status", status);
            out.put("url", c.getURL().toString());
            out.put("type", type);
            out.put("disposition", disposition == null ? "" : disposition);
            if (status >= 200 && status < 300 && (asText || TEXT_TYPE.matcher(type).matches())) {
                try (InputStream in = c.getInputStream()) {
                    out.put("body", new String(readAll(in), charset(type)));
                }
            }
        } catch (IOException | RuntimeException | JSONException e) {
            try {
                out.put("ok", false);
                out.put("status", 0);
                out.put("error", e.getClass().getSimpleName());
            } catch (JSONException ignored) {
                // impossible avec des clés fixes
            }
        } finally {
            if (c != null) c.disconnect();
        }
        return out;
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[16384];
        int n;
        while ((n = in.read(chunk)) > 0) {
            if (buffer.size() + n > MAX_TEXT) throw new IOException("page trop grande");
            buffer.write(chunk, 0, n);
        }
        return buffer.toByteArray();
    }

    private static Charset charset(String type) {
        Matcher m = CHARSET.matcher(type);
        if (m.find()) {
            try {
                return Charset.forName(m.group(1));
            } catch (IllegalArgumentException ignored) {
                // nom de jeu de caractères inconnu
            }
        }
        return StandardCharsets.UTF_8;
    }
}
