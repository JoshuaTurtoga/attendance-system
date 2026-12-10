package com.koalify.app;

import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int barColor = Color.parseColor("#FAFAFA");
        EdgeToEdge.enable(
            this,
            SystemBarStyle.light(barColor, barColor),
            SystemBarStyle.light(barColor, barColor)
        );
        getWindow().getDecorView().setBackgroundColor(barColor);

        if (this.bridge != null) {
            this.bridge.setWebViewClient(new StaticExportWebViewClient(this.bridge));
        }
    }

    /**
     * Resolves Next.js trailingSlash static export routes (e.g. /student/today ->
     * /student/today/index.html) when a hard WebView navigation or reload hits an
     * extensionless path instead of falling back to root /index.html.
     */
    private static final class StaticExportWebViewClient extends BridgeWebViewClient {

        private final Bridge hostBridge;
        private final Map<String, Boolean> staticRouteCache = new ConcurrentHashMap<>();

        StaticExportWebViewClient(Bridge bridge) {
            super(bridge);
            this.hostBridge = bridge;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(
            WebView view,
            WebResourceRequest request
        ) {
            if (request == null || request.getUrl() == null) {
                return super.shouldInterceptRequest(view, request);
            }

            Uri originalUrl = request.getUrl();
            String method = request.getMethod();
            String path = originalUrl.getPath();
            String host = originalUrl.getHost();
            String bridgeHost = this.hostBridge.getHost();
            String lastSegment = originalUrl.getLastPathSegment();

            if (
                "GET".equalsIgnoreCase(method) &&
                bridgeHost != null &&
                host != null &&
                bridgeHost.equalsIgnoreCase(host) &&
                path != null &&
                !path.isEmpty() &&
                !path.equals("/") &&
                lastSegment != null &&
                !lastSegment.contains(".")
            ) {
                String trimmedPath = path.replaceAll("^/+|/+$", "");
                if (!trimmedPath.isEmpty() && !trimmedPath.contains("..") && hasStaticIndex(trimmedPath)) {
                    final Uri rewrittenUri = originalUrl
                        .buildUpon()
                        .path("/" + trimmedPath + "/index.html")
                        .build();

                    WebResourceRequest wrapped = new WebResourceRequest() {
                        @Override
                        public Uri getUrl() {
                            return rewrittenUri;
                        }

                        @Override
                        public boolean isForMainFrame() {
                            return request.isForMainFrame();
                        }

                        @Override
                        public boolean isRedirect() {
                            return request.isRedirect();
                        }

                        @Override
                        public boolean hasGesture() {
                            return request.hasGesture();
                        }

                        @Override
                        public String getMethod() {
                            return request.getMethod();
                        }

                        @Override
                        public Map<String, String> getRequestHeaders() {
                            return request.getRequestHeaders();
                        }
                    };

                    return super.shouldInterceptRequest(view, wrapped);
                }
            }

            return super.shouldInterceptRequest(view, request);
        }

        private boolean hasStaticIndex(String trimmedPath) {
            Boolean cached = staticRouteCache.get(trimmedPath);
            if (cached != null) {
                return cached;
            }
            AssetManager assets = this.hostBridge.getContext().getAssets();
            boolean exists = false;
            try (InputStream ignored = assets.open("public/" + trimmedPath + "/index.html")) {
                exists = true;
            } catch (IOException ignored) {
                exists = false;
            }
            staticRouteCache.put(trimmedPath, exists);
            return exists;
        }
    }
}
