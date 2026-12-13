package com.abhiman123.feishin;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.util.Locale;

public final class MainActivity extends Activity {
    // A local origin allows HTTP Tailscale servers without enabling mixed content.
    private static final String ORIGIN = "http://localhost";
    private WebView player;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        player = new WebView(this);
        player.setBackgroundColor(0xff0c0c0c);
        player.getSettings().setAllowFileAccess(false);
        player.getSettings().setAllowContentAccess(false);
        player.getSettings().setJavaScriptEnabled(true);
        player.getSettings().setDomStorageEnabled(true);
        player.getSettings().setMediaPlaybackRequiresUserGesture(false);
        player.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !local(request.getUrl());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!local(uri)) {
                    if (request.isForMainFrame()) return blocked();
                    if ("http".equals(uri.getScheme()) && !tailnet(uri.getHost())) return blocked();
                    return null;
                }
                String path = uri.getPath();
                if (path == null || path.contains("..") || path.contains("\\")) return blocked();
                if (path.equals("/")) path = "/index.html";
                String extension = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
                String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
                if (extension.equals("js") || extension.equals("mjs")) mime = "text/javascript";
                if (extension.equals("wasm")) mime = "application/wasm";
                if (mime == null) mime = "application/octet-stream";
                try {
                    return new WebResourceResponse(mime, null, getAssets().open(path.substring(1)));
                } catch (IOException ignored) {
                    return blocked();
                }
            }
        });
        setContentView(player);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            player.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        player.loadUrl(ORIGIN + "/index.html");
    }

    private static boolean local(Uri uri) {
        return "http".equals(uri.getScheme()) && "localhost".equals(uri.getAuthority());
    }

    private static boolean tailnet(String host) {
        if (host == null) return false;
        return host.endsWith(".ts.net") || host.matches("100\\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\\.[0-9]{1,3}\\.[0-9]{1,3}");
    }

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", null, null);
    }

    @Override public void onBackPressed() {
        if (player.canGoBack()) player.goBack();
        else moveTaskToBack(true);
    }

    @Override public void onDestroy() {
        player.destroy();
        super.onDestroy();
    }
}
