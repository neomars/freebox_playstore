package app.freeboxplaystore;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.BitmapDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.Display;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Lecture d'un film, d'une série (épisodes à la suite) ou d'un album, avec le lecteur Media3 (ExoPlayer). */
@OptIn(markerClass = UnstableApi.class)
public class PlayerActivity extends Activity {
    static final String EXTRA_LIST = "list";
    static final String EXTRA_PROGRESS = "progress";
    private static final String TAG = "FreeboxPlaystore";

    /** adresse → { position, durée } en millisecondes */
    private final Map<String, long[]> progress = new LinkedHashMap<>();
    private ExoPlayer player;
    private PlayerView view;
    private TextView title;
    private boolean audio;
    private boolean audioWarned;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        List<MediaItem> items = new ArrayList<>();
        int index;
        long position;
        String art = "";
        try {
            JSONObject list = new JSONObject(getIntent().getStringExtra(EXTRA_LIST));
            audio = list.optBoolean("audio");
            index = list.optInt("index");
            position = list.optLong("position");
            JSONArray array = list.getJSONArray("items");
            for (int i = 0; i < array.length(); i++) items.add(mediaItem(array.getJSONObject(i)));
            art = array.getJSONObject(0).optString("art");
        } catch (JSONException | NullPointerException e) {
            Log.e(TAG, "Liste de lecture illisible", e);
            finish();
            return;
        }

        player = new ExoPlayer.Builder(this, new DefaultRenderersFactory(this).setEnableDecoderFallback(true))
                .setSeekBackIncrementMs(10_000)
                .setSeekForwardIncrementMs(30_000)
                .build();
        player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(audio ? C.AUDIO_CONTENT_TYPE_MUSIC : C.AUDIO_CONTENT_TYPE_MOVIE)
                .build(), true);
        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setPreferredAudioLanguage("fr").build());

        view = new PlayerView(this);
        view.setBackgroundColor(Color.BLACK);
        view.setShowSubtitleButton(true);
        view.setPlayer(player);
        if (audio) {
            view.setControllerShowTimeoutMs(0);
            view.setControllerHideOnTouch(false);
            loadCover(art);
        }

        title = new TextView(this);
        title.setTextColor(Color.WHITE);
        title.setTextSize(20);
        title.setShadowLayer(6, 0, 2, Color.BLACK);
        title.setPadding(64, 40, 64, 0);
        view.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) title::setVisibility);

        FrameLayout root = new FrameLayout(this);
        root.addView(view);
        root.addView(title, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP));
        setContentView(root);

        player.addListener(new Player.Listener() {
            @Override
            public void onMediaItemTransition(MediaItem item, int reason) {
                showTitle(item);
            }

            @Override
            public void onPositionDiscontinuity(Player.PositionInfo from, Player.PositionInfo to, int reason) {
                // passage automatique à l'épisode suivant : le précédent est vu en entier
                if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION && from.mediaItem != null) {
                    progress.put(from.mediaItem.mediaId, new long[]{from.positionMs, from.positionMs});
                }
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_ENDED) finish();
            }

            @Override
            public void onTracksChanged(Tracks tracks) {
                if (!audioWarned && tracks.containsType(C.TRACK_TYPE_AUDIO) && !tracks.isTypeSupported(C.TRACK_TYPE_AUDIO)) {
                    audioWarned = true;
                    Toast.makeText(PlayerActivity.this, "Cette télé ne sait pas décoder le son de ce fichier.", Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public void onVideoSizeChanged(VideoSize size) {
                matchResolution(size.width, size.height);
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                showError(error);
            }
        });
        player.setMediaItems(items, Math.max(0, Math.min(index, items.size() - 1)), position);
        player.prepare();
        player.play();
        showTitle(player.getCurrentMediaItem());
        view.requestFocus();
    }

    private static MediaItem mediaItem(JSONObject item) throws JSONException {
        String url = item.getString("url");
        List<MediaItem.SubtitleConfiguration> subtitles = new ArrayList<>();
        JSONArray subs = item.optJSONArray("subs");
        for (int i = 0; subs != null && i < subs.length(); i++) {
            JSONObject sub = subs.getJSONObject(i);
            String name = sub.optString("name").toLowerCase();
            String mime = name.endsWith(".vtt") ? MimeTypes.TEXT_VTT
                    : name.endsWith(".ass") || name.endsWith(".ssa") ? MimeTypes.TEXT_SSA : MimeTypes.APPLICATION_SUBRIP;
            MediaItem.SubtitleConfiguration.Builder b = new MediaItem.SubtitleConfiguration.Builder(Uri.parse(sub.getString("url")))
                    .setMimeType(mime)
                    .setLabel(sub.optString("name"));
            if (!sub.optString("lang").isEmpty()) b.setLanguage(sub.optString("lang"));
            subtitles.add(b.build());
        }
        return new MediaItem.Builder()
                .setUri(url)
                .setMediaId(url)
                .setMediaMetadata(new MediaMetadata.Builder().setTitle(item.optString("title")).build())
                .setSubtitleConfigurations(subtitles)
                .build();
    }

    private void showTitle(MediaItem item) {
        if (item != null && item.mediaMetadata.title != null) title.setText(item.mediaMetadata.title);
    }

    /**
     * Une Fire TV dessine souvent tout en 1080p : pour un film plus grand (4K), on demande à la télé le mode qui lui
     * correspond, à la même fréquence. Le système revient au mode habituel à la fermeture du lecteur.
     */
    @SuppressWarnings("deprecation")
    private void matchResolution(int width, int height) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || width <= 0 || height <= 0) return;
        Display display = getWindowManager().getDefaultDisplay();
        Display.Mode current = display.getMode();
        // 5 % de marge : 1088 lignes ne valent pas un changement de mode
        if (width <= current.getPhysicalWidth() * 1.05 && height <= current.getPhysicalHeight() * 1.05) return;
        Display.Mode best = current;
        for (Display.Mode mode : display.getSupportedModes()) {
            if (Math.abs(mode.getRefreshRate() - current.getRefreshRate()) > 0.1f) continue;
            boolean bestFits = best.getPhysicalWidth() * 1.05 >= width;
            boolean fits = mode.getPhysicalWidth() * 1.05 >= width;
            // le plus petit mode assez grand ; à défaut, le plus grand
            if (fits ? !bestFits || mode.getPhysicalWidth() < best.getPhysicalWidth()
                    : !bestFits && mode.getPhysicalWidth() > best.getPhysicalWidth()) best = mode;
        }
        if (best.getModeId() == current.getModeId()) return;
        WindowManager.LayoutParams params = getWindow().getAttributes();
        params.preferredDisplayModeId = best.getModeId();
        getWindow().setAttributes(params);
    }

    /** pochette de l'album, affichée derrière les commandes */
    private void loadCover(String url) {
        if (url.isEmpty()) return;
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = Http.open(url, null);
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inSampleSize = 2;
                try (InputStream in = c.getInputStream()) {
                    Bitmap cover = BitmapFactory.decodeStream(in, null, options);
                    if (cover != null) runOnUiThread(() -> view.setDefaultArtwork(new BitmapDrawable(getResources(), cover)));
                }
            } catch (Exception | OutOfMemoryError e) {
                Log.w(TAG, "Pochette indisponible");
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    private void showError(PlaybackException error) {
        if (isFinishing()) return;
        MediaItem item = player.getCurrentMediaItem();
        new AlertDialog.Builder(this)
                .setTitle("Lecture impossible")
                .setMessage("Ce fichier n'a pas pu être lu (" + error.getErrorCodeName() + ").")
                .setPositiveButton("Ouvrir avec une autre application", (d, which) -> {
                    if (item != null) openElsewhere(Uri.parse(item.mediaId));
                    finish();
                })
                .setNegativeButton("Fermer", (d, which) -> finish())
                .setOnCancelListener(d -> finish())
                .show();
    }

    /** par exemple VLC, qui lit des formats que la télé ne décode pas */
    private void openElsewhere(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, audio ? "audio/*" : "video/*"));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Aucune autre application de lecture n'est installée (VLC, par exemple).", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (view == null) return super.dispatchKeyEvent(e);
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (e.getAction() == KeyEvent.ACTION_UP) {
                if (!audio && view.isControllerFullyVisible()) view.hideController();
                else finish();
            }
            return true;
        }
        return view.dispatchKeyEvent(e) || super.dispatchKeyEvent(e);
    }

    @Override
    public void finish() {
        if (player != null) {
            MediaItem item = player.getCurrentMediaItem();
            long duration = player.getDuration() == C.TIME_UNSET ? 0 : player.getDuration();
            long position = player.getPlaybackState() == Player.STATE_ENDED ? duration : player.getCurrentPosition();
            if (item != null && position > 0) progress.put(item.mediaId, new long[]{position, duration});
        }
        JSONArray out = new JSONArray();
        try {
            for (Map.Entry<String, long[]> e : progress.entrySet()) {
                out.put(new JSONObject().put("url", e.getKey()).put("position", e.getValue()[0]).put("duration", e.getValue()[1]));
            }
        } catch (JSONException e) {
            Log.w(TAG, "Progression non enregistrée", e);
        }
        setResult(RESULT_OK, new Intent().putExtra(EXTRA_PROGRESS, out.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")));
        super.finish();
    }

    @Override
    protected void onStop() {
        if (player != null) player.pause();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        if (view != null) view.setPlayer(null);
        if (player != null) {
            player.release();
            player = null;
        }
        super.onDestroy();
    }
}
