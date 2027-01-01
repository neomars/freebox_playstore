package app.freeboxplaystore;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * L'écran principal : les pages de l'interface (dossier web/, embarqué) dans une WebView, et le pont « FreeboxNative »
 * qui leur donne ce qu'une page ne sait pas faire : interroger la Freebox, lire un film, ouvrir un PDF.
 */
public class MainActivity extends Activity {
    private static final String TAG = "FreeboxPlaystore";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/assets/index.html";
    private static final int REQUEST_PLAY = 1;
    /** Si la page ne répond pas à Retour dans ce délai (page plantée), on quitte quand même. */
    private static final int BACK_TIMEOUT_MS = 1500;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newFixedThreadPool(4);
    private WebViewAssetLoader assets;
    private WebView web;
    private String userAgent;
    private boolean backPending;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        assets = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web = buildWebView();
        setContentView(web);
        web.requestFocus();
        web.loadUrl(START_URL);
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private WebView buildWebView() {
        WebView w = new WebView(this);
        w.setBackgroundColor(Color.parseColor("#101014"));
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        w.setVerticalScrollBarEnabled(false);
        w.setHorizontalScrollBarEnabled(false);
        w.setFocusable(true);
        w.setFocusableInTouchMode(true);

        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);   // partage mémorisé, bibliothèque, reprise de lecture
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);   // la page (960 de large) remplit l'écran, quelle que soit sa définition
        s.setTextZoom(100);
        userAgent = s.getUserAgentString();
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);

        // le pont n'est visible que des pages de l'application : aucune autre ne peut être chargée (voir plus bas)
        w.addJavascriptInterface(new Bridge(), "FreeboxNative");

        w.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());   // sinon : images et fiches, par le réseau
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !HOST.equals(request.getUrl().getHost());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Log.e(TAG, "La vue web a été arrêtée, on relance l'application");
                ui.post(MainActivity.this::recreate);
                return true;
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e(TAG, m.message());
                return true;
            }
        });
        return w;
    }

    private void script(String code) {
        if (web != null) web.evaluateJavascript(code, null);
    }

    /** Réponse à une demande de la page. */
    private void reply(String id, String json) {
        String safe = json.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        ui.post(() -> script("FB.platform.done(" + JSONObject.quote(id) + "," + safe + ")"));
    }

    private final class Bridge {
        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public String screenInfo() {
            return Screen.describe(getWindowManager().getDefaultDisplay()).toString();
        }

        @JavascriptInterface
        public void fetchPage(String id, String url, boolean asText) {
            network.execute(() -> reply(id, Http.fetchPage(url, asText, userAgent).toString()));
        }

        @JavascriptInterface
        public void play(String list) {
            ui.post(() -> startActivityForResult(
                    new Intent(MainActivity.this, PlayerActivity.class).putExtra(PlayerActivity.EXTRA_LIST, list), REQUEST_PLAY));
        }

        @JavascriptInterface
        public void openPdf(String url, String title) {
            ui.post(() -> startActivity(new Intent(MainActivity.this, PdfActivity.class)
                    .putExtra(PdfActivity.EXTRA_URL, url).putExtra(PdfActivity.EXTRA_TITLE, title)));
        }

        @JavascriptInterface
        public void editText(String id, String label, String value) {
            ui.post(() -> showEditor(id, label, value));
        }

        @JavascriptInterface
        public void keepAwake(boolean on) {
            ui.post(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface
        public void quit() {
            ui.post(MainActivity.this::finishAndRemoveTask);
        }
    }

    /** Saisie d'un champ : la boîte de dialogue d'Android ouvre le clavier de la télé de façon fiable. */
    private void showEditor(String id, String label, String value) {
        if (isFinishing()) return;
        EditText field = new EditText(this);
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setImeOptions(EditorInfo.IME_ACTION_DONE);
        field.setText(value);
        field.setSelection(field.length());
        final boolean[] accepted = {false};
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(label)
                .setView(field)
                .setPositiveButton("OK", (d, which) -> {
                    accepted[0] = true;
                    reply(id, JSONObject.quote(field.getText().toString()));
                })
                .setNegativeButton("Annuler", null)
                .create();
        dialog.setOnDismissListener(d -> {
            if (!accepted[0]) reply(id, "null");
        });
        field.setOnEditorActionListener((v, action, event) -> {
            if (action != EditorInfo.IME_ACTION_DONE) return false;
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
            return true;
        });
        if (dialog.getWindow() != null) dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        dialog.show();
        field.requestFocus();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != REQUEST_PLAY || data == null) return;
        String progress = data.getStringExtra(PlayerActivity.EXTRA_PROGRESS);
        if (progress != null) script("window.FB&&FB.onPlayerClosed(" + progress + ")");
    }

    /* ---------- télécommande ---------- */

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        final boolean first = e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0;
        switch (e.getKeyCode()) {
            case KeyEvent.KEYCODE_BACK:
                if (first) onRemoteBack();
                return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                if (first) script("document.dispatchEvent(new KeyboardEvent('keydown',{key:'MediaPlayPause',bubbles:true,cancelable:true}))");
                return true;
            default:
                return super.dispatchKeyEvent(e);   // flèches et OK : la page s'en occupe
        }
    }

    /** Retour : la page remonte d'un écran ; à l'accueil, l'application se ferme. */
    private void onRemoteBack() {
        if (web == null || backPending) return;
        backPending = true;
        final Runnable giveUp = () -> {
            if (!backPending) return;
            backPending = false;
            finishAndRemoveTask();
        };
        ui.postDelayed(giveUp, BACK_TIMEOUT_MS);
        web.evaluateJavascript("(function(){try{return !!(window.FB&&FB.back&&FB.back());}catch(e){return false;}})()", value -> {
            if (!backPending) return;
            backPending = false;
            ui.removeCallbacks(giveUp);
            if (!"true".equals(value)) finishAndRemoveTask();
        });
    }

    /* ---------- vie de l'application ---------- */

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
            web.requestFocus();
        }
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUi();
            if (web != null) web.requestFocus();
        }
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        network.shutdownNow();
        if (web != null) {
            ViewParent parent = web.getParent();
            if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
