package app.freeboxplaystore;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.util.Log;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Lecture d'un PDF : il est téléchargé dans le cache puis dessiné page par page (PdfRenderer d'Android).
 * Télécommande : ↑ ↓ font défiler, ← → changent de page, OK bascule entre pleine largeur et page entière.
 */
public class PdfActivity extends Activity {
    static final String EXTRA_URL = "url";
    static final String EXTRA_TITLE = "title";
    private static final String TAG = "FreeboxPlaystore";
    private static final long MAX_BYTES = 300L * 1024 * 1024;
    private static final int MAX_SIDE = 4096;

    /** PdfRenderer ne supporte qu'un fil à la fois : tout passe par celui-ci. */
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private ParcelFileDescriptor descriptor;
    private PdfRenderer renderer;
    private ScrollView scroll;
    private ImageView image;
    private TextView status;
    private int page;
    private int pages;
    private boolean wholePage;
    private volatile boolean closed;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        image = new ImageView(this);
        image.setAdjustViewBounds(true);
        scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.BLACK);
        scroll.setFocusable(false);
        scroll.addView(image, new ScrollView.LayoutParams(
                ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL));
        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(16);
        status.setBackgroundColor(0xcc000000);
        status.setPadding(24, 8, 24, 8);

        FrameLayout root = new FrameLayout(this);
        root.addView(scroll);
        root.addView(status, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.END));
        setContentView(root);

        status.setText("Téléchargement…");
        String url = getIntent().getStringExtra(EXTRA_URL);
        worker.execute(() -> load(url));
    }

    private void load(String url) {
        File file = new File(getCacheDir(), "document.pdf");
        HttpURLConnection c = null;
        try {
            c = Http.open(url, null);
            if (c.getResponseCode() >= 300) throw new IOException("erreur " + c.getResponseCode());
            long total = c.getContentLength();
            long done = 0;
            int shown = -1;
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                byte[] chunk = new byte[65536];
                int n;
                while ((n = in.read(chunk)) > 0) {
                    if (closed) return;
                    done += n;
                    if (done > MAX_BYTES) throw new IOException("document trop volumineux");
                    out.write(chunk, 0, n);
                    int percent = total > 0 ? (int) (done * 100 / total) : -1;
                    if (percent != shown) {
                        shown = percent;
                        say("Téléchargement… " + percent + " %");
                    }
                }
            }
            descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
            renderer = new PdfRenderer(descriptor);
            int count = renderer.getPageCount();
            runOnUiThread(() -> {
                pages = count;
                show(0, false);
            });
        } catch (IOException | RuntimeException e) {
            Log.e(TAG, "PDF illisible", e);
            say("Ce document ne peut pas être affiché (" + e.getMessage() + "). Retour pour fermer.");
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private void say(String text) {
        runOnUiThread(() -> status.setText(text));
    }

    private void show(int number, boolean atBottom) {
        if (number < 0 || number >= pages) return;
        page = number;
        boolean fit = wholePage;
        int screenWidth = getResources().getDisplayMetrics().widthPixels;
        int screenHeight = getResources().getDisplayMetrics().heightPixels;
        worker.execute(() -> {
            if (closed || renderer == null) return;
            try (PdfRenderer.Page p = renderer.openPage(number)) {
                float scale = (float) screenWidth / p.getWidth();
                if (fit) scale = Math.min(scale, (float) screenHeight / p.getHeight());
                scale = Math.min(scale, (float) MAX_SIDE / Math.max(p.getWidth(), p.getHeight()));
                Bitmap bitmap = Bitmap.createBitmap(
                        Math.max(1, Math.round(p.getWidth() * scale)), Math.max(1, Math.round(p.getHeight() * scale)), Bitmap.Config.ARGB_8888);
                bitmap.eraseColor(Color.WHITE);
                p.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                runOnUiThread(() -> {
                    image.setImageBitmap(bitmap);
                    status.setText((number + 1) + " / " + pages);
                    scroll.post(() -> scroll.scrollTo(0, atBottom ? image.getHeight() : 0));
                });
            } catch (RuntimeException | OutOfMemoryError e) {
                Log.e(TAG, "Page illisible", e);
                say("Page " + (number + 1) + " illisible");
            }
        });
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int code = e.getKeyCode();
        boolean handled = code == KeyEvent.KEYCODE_DPAD_UP || code == KeyEvent.KEYCODE_DPAD_DOWN || code == KeyEvent.KEYCODE_DPAD_LEFT
                || code == KeyEvent.KEYCODE_DPAD_RIGHT || code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER
                || code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD || code == KeyEvent.KEYCODE_MEDIA_REWIND;
        if (!handled) return super.dispatchKeyEvent(e);
        if (e.getAction() != KeyEvent.ACTION_DOWN) return true;
        int step = scroll.getHeight() * 3 / 5;
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_DOWN:
                if (scroll.canScrollVertically(1)) scroll.smoothScrollBy(0, step);
                else show(page + 1, false);
                break;
            case KeyEvent.KEYCODE_DPAD_UP:
                if (scroll.canScrollVertically(-1)) scroll.smoothScrollBy(0, -step);
                else show(page - 1, true);
                break;
            case KeyEvent.KEYCODE_DPAD_LEFT:
            case KeyEvent.KEYCODE_MEDIA_REWIND:
                show(page - 1, false);
                break;
            case KeyEvent.KEYCODE_DPAD_RIGHT:
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                show(page + 1, false);
                break;
            default:
                if (e.getRepeatCount() == 0) {
                    wholePage = !wholePage;
                    show(page, false);
                }
        }
        return true;
    }

    @Override
    protected void onDestroy() {
        closed = true;
        worker.execute(() -> {
            try {
                if (renderer != null) renderer.close();
                if (descriptor != null) descriptor.close();
            } catch (IOException | RuntimeException e) {
                Log.w(TAG, "Fermeture du PDF", e);
            }
        });
        worker.shutdown();
        super.onDestroy();
    }
}
