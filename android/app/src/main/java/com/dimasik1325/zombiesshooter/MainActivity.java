package com.dimasik1325.zombiesshooter;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {

    private static final String HOST = "game.local";
    private WebView webView;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window win = getWindow();
        win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = win.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            win.setAttributes(lp);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);

        webView.addJavascriptInterface(new NativeBridge(), "androidNative");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && HOST.equalsIgnoreCase(uri.getHost())) {
                    return serveAsset(request);
                }
                return super.shouldInterceptRequest(view, request);
            }
        });

        setContentView(webView);
        applyImmersive();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    this::handleBack
            );
        }

        webView.loadUrl("https://" + HOST + "/src/index.html");
    }

    private WebResourceResponse serveAsset(WebResourceRequest request) {
        String rawPath = request.getUrl().getPath();
        if (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath)) {
            rawPath = "/src/index.html";
        }
        String assetPath = rawPath.replaceFirst("^/+", "");
        if (assetPath.contains("..")) {
            return notFound();
        }

        String mime = mimeFor(assetPath);
        String encoding = isTextMime(mime) ? "UTF-8" : null;
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "no-cache");

        String rangeHeader = null;
        Map<String, String> reqHeaders = request.getRequestHeaders();
        if (reqHeaders != null) {
            for (Map.Entry<String, String> e : reqHeaders.entrySet()) {
                if ("range".equalsIgnoreCase(e.getKey())) {
                    rangeHeader = e.getValue();
                    break;
                }
            }
        }

        try {
            if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
                try {
                    AssetFileDescriptor afd = getAssets().openFd(assetPath);
                    long total = afd.getLength();
                    if (total > 0) {
                        String spec = rangeHeader.substring(6).trim();
                        int dash = spec.indexOf('-');
                        long start = 0;
                        long end = total - 1;
                        if (dash >= 0) {
                            String sPart = spec.substring(0, dash).trim();
                            String ePart = spec.substring(dash + 1).trim();
                            if (!sPart.isEmpty()) start = Long.parseLong(sPart);
                            if (!ePart.isEmpty()) end = Long.parseLong(ePart);
                        }
                        if (start < 0) start = 0;
                        if (end >= total) end = total - 1;
                        if (start <= end) {
                            long len = end - start + 1;
                            InputStream base = afd.createInputStream();
                            skipFully(base, start);
                            InputStream sliced = new BoundedInputStream(base, len);
                            headers.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
                            headers.put("Content-Length", String.valueOf(len));
                            return new WebResourceResponse(mime, encoding, 206, "Partial Content", headers, sliced);
                        }
                    }
                    afd.close();
                } catch (IOException ignored) {
                    // Сжатый ассет — отдаём целиком через обычный поток ниже
                }
            }

            try {
                AssetFileDescriptor afd = getAssets().openFd(assetPath);
                long total = afd.getLength();
                if (total >= 0) {
                    headers.put("Content-Length", String.valueOf(total));
                }
                return new WebResourceResponse(mime, encoding, 200, "OK", headers, afd.createInputStream());
            } catch (IOException ignored) {
                InputStream is = getAssets().open(assetPath);
                return new WebResourceResponse(mime, encoding, 200, "OK", headers, is);
            }
        } catch (IOException e) {
            return notFound();
        }
    }

    private static void skipFully(InputStream in, long bytes) throws IOException {
        long remaining = bytes;
        byte[] skipBuf = new byte[8192];
        while (remaining > 0) {
            long s = in.skip(remaining);
            if (s > 0) {
                remaining -= s;
            } else {
                int r = in.read(skipBuf, 0, (int) Math.min(skipBuf.length, remaining));
                if (r < 0) break;
                remaining -= r;
            }
        }
    }

    private static WebResourceResponse notFound() {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
    }

    private static boolean isTextMime(String m) {
        return m.startsWith("text/") || m.equals("application/json") || m.equals("image/svg+xml");
    }

    private static String mimeFor(String path) {
        String p = path.toLowerCase(Locale.ROOT);
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".glb")) return "model/gltf-binary";
        if (p.endsWith(".gltf")) return "model/gltf+json";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".wav")) return "audio/wav";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private void handleBack() {
        if (webView != null) {
            webView.evaluateJavascript("if(window.__onAndroidBack){window.__onAndroidBack();}", null);
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleBack();
    }

    @SuppressWarnings("deprecation")
    private void applyImmersive() {
        Window win = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            win.setDecorFitsSystemWindows(false);
            WindowInsetsController ctrl = win.getInsetsController();
            if (ctrl != null) {
                ctrl.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            win.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            );
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersive();
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "if(window.__onAppVisibility){window.__onAppVisibility(false);}else if(window.audio&&window.audio.setAppPaused){window.audio.setAppPaused(true);}",
                    null
            );
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "if(window.__onAppVisibility){window.__onAppVisibility(false);}else if(window.audio&&window.audio.setAppPaused){window.audio.setAppPaused(true);}",
                    null
            );
        }
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyImmersive();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
            webView.evaluateJavascript(
                    "if(window.__onAppVisibility){window.__onAppVisibility(true);}else if(window.audio&&window.audio.setAppPaused){window.audio.setAppPaused(false);}",
                    null
            );
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private static final class BoundedInputStream extends FilterInputStream {
        private long remaining;

        BoundedInputStream(InputStream in, long maxBytes) {
            super(in);
            this.remaining = maxBytes;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) return -1;
            int b = super.read();
            if (b >= 0) remaining--;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (remaining <= 0) return -1;
            int toRead = (int) Math.min(len, remaining);
            int n = super.read(b, off, toRead);
            if (n > 0) remaining -= n;
            return n;
        }
    }

    public final class NativeBridge {
        @JavascriptInterface
        public void quit() {
            runOnUiThread(() -> {
                finishAndRemoveTask();
                System.exit(0);
            });
        }

        @JavascriptInterface
        public void setFullscreen() {
            runOnUiThread(MainActivity.this::applyImmersive);
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void vibrate(int ms) {
            try {
                int dur = Math.max(5, Math.min(200, ms));
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createOneShot(dur, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    v.vibrate(dur);
                }
            } catch (Throwable ignored) {
            }
        }
    }
}
