package com.runconquest.game;

import android.content.ComponentCallbacks2;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.Log;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

public class MainActivity extends BridgeActivity {
    // Two render-process deaths inside this window mean recreating does not
    // help (e.g. a page that crashes on load) - then fall through to the
    // default behaviour instead of looping.
    private static final long RECREATE_WINDOW_MS = 15000L;
    private static long lastRenderGoneAt = 0L;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // RunNotificationPlugin lives in this app module (not an installed npm
        // plugin), so it needs manual registration - see
        // src/utils/runNotification.js.
        registerPlugin(RunNotificationPlugin.class);
        registerPlugin(AppSettingsPlugin.class);
        registerPlugin(SafeAreaPlugin.class);
        registerPlugin(GallerySavePlugin.class);
        registerPlugin(RunPedometerPlugin.class);
        super.onCreate(savedInstanceState);
        // Chrome's WebView blocks audio.play() with sound until a user
        // gesture by default, same as a mobile browser tab - but this is a
        // native app shell, not a page the player found in a browser, so
        // that restriction doesn't need to apply here. Lets the game's
        // background music (GamePage.jsx) autoplay the instant loading
        // finishes instead of waiting for the first tap.
        getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        // No page zoom (pinch or the built-in zoom controls): the game's own map
        // handles its zoom in JS. Matches the viewport meta (user-scalable=no).
        getBridge().getWebView().getSettings().setSupportZoom(false);
        getBridge().getWebView().getSettings().setBuiltInZoomControls(false);
        getBridge().getWebView().getSettings().setDisplayZoomControls(false);
        // The system killed the WebView's render process (memory/GPU
        // pressure). Without a listener Capacitor returns false and the whole
        // app dies. Returning true keeps the app alive; recreating the
        // activity builds a fresh WebView and the web app restores its state.
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                long now = System.currentTimeMillis();
                boolean looping = now - lastRenderGoneAt < RECREATE_WINDOW_MS;
                lastRenderGoneAt = now;
                Log.w("MainActivity", "render process gone, crashed="
                        + (detail != null && detail.didCrash()) + " looping=" + looping);
                appendNativeLog("[webview] android render-process-gone crashed="
                        + (detail != null && detail.didCrash()) + " looping=" + looping);
                if (looping) return false;
                runOnUiThread(MainActivity.this::recreate);
                return true;
            }
        });
    }

    // The system asks apps to free memory. RUNNING_LOW and worse (and UI_HIDDEN
    // is NOT counted - that is just the app going to the background) tell the
    // web app to switch off its heavy layers (utils/memoryPressure.js).
    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
                && level != ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN
                && level < ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) {
            appendNativeLog("[memory] android onTrimMemory level=" + level);
            try {
                getBridge().eval(
                        "window.dispatchEvent(new CustomEvent('fahhkit:memory-warning',"
                                + "{detail:{source:'android-trim-" + level + "'}}))",
                        null);
            } catch (Exception ignored) {
                // bridge not ready / already torn down
            }
        }
    }

    @Override
    public void onLowMemory() {
        super.onLowMemory();
        appendNativeLog("[memory] android onLowMemory");
    }

    // Same store Capacitor Preferences reads (SharedPreferences
    // "CapacitorStorage"), so the web app folds these lines into its crash log
    // at the next start. Keeps the last 50 lines.
    private void appendNativeLog(String message) {
        try {
            SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
            fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
            List<String> lines = new ArrayList<>();
            String old = prefs.getString("fahhkit_native_log", "");
            if (old != null && !old.isEmpty()) {
                for (String l : old.split("\n")) lines.add(l);
            }
            lines.add(fmt.format(new Date()) + " " + message);
            while (lines.size() > 50) lines.remove(0);
            prefs.edit().putString("fahhkit_native_log", String.join("\n", lines)).apply();
        } catch (Exception ignored) {
            // diagnostics only
        }
    }
}
