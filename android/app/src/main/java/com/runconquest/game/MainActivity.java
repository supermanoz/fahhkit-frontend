package com.runconquest.game;

import android.app.ActivityManager;
import android.content.ComponentCallbacks2;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

public class MainActivity extends BridgeActivity {
    // Render-process deaths inside this window are counted; after MAX_RELOADS
    // automatic reloads in it, recreating again would just loop (a page that
    // crashes on load, a device out of memory), so a "Reload the game" button
    // is shown instead and the player decides. Static: the app process (and so
    // this list) survives the WebView dying and the activity being recreated.
    private static final long RELOAD_WINDOW_MS = 60000L;
    private static final int MAX_RELOADS = 2;
    private static final List<Long> recentRenderGone = new ArrayList<>();
    // "Low-RAM device" = isLowRamDevice() or under 4 GB of total RAM. Phones
    // sold as "4 GB" report slightly less than 4 GiB here, so they count too.
    private static final long LOW_RAM_BYTES = 4L * 1024L * 1024L * 1024L;
    private Button reloadButton;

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
        // activity builds a fresh WebView and the web app restores its state
        // (login from storage, the run's points / timer / distance from the
        // active-run record, the map position from fahhkit_map_view). More than
        // MAX_RELOADS deaths inside RELOAD_WINDOW_MS: a button instead of a loop.
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView view) {
                sendDeviceClass(view);
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                long now = System.currentTimeMillis();
                int deaths;
                synchronized (recentRenderGone) {
                    for (int i = recentRenderGone.size() - 1; i >= 0; i--) {
                        if (now - recentRenderGone.get(i) > RELOAD_WINDOW_MS) recentRenderGone.remove(i);
                    }
                    recentRenderGone.add(now);
                    deaths = recentRenderGone.size();
                }
                boolean giveUp = deaths > MAX_RELOADS;
                boolean crashed = detail != null && detail.didCrash();
                Log.w("MainActivity", "render process gone, crashed=" + crashed
                        + " deaths=" + deaths + " giveUp=" + giveUp);
                appendNativeLog("[webview] android render-process-gone crashed=" + crashed
                        + " deaths=" + deaths + " in 60s" + (giveUp ? " -> reload button" : " -> reload"));
                if (giveUp) {
                    runOnUiThread(MainActivity.this::showReloadButton);
                } else {
                    runOnUiThread(MainActivity.this::recreate);
                }
                return true;
            }
        });
    }

    // Tells the web app whether this is a small phone, so it caps the map pixel
    // ratio at 1.5 and turns the heavy effects off (src/utils/devicePerf.js).
    private void sendDeviceClass(WebView view) {
        try {
            ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(info);
            boolean lowRam = am.isLowRamDevice() || info.totalMem < LOW_RAM_BYTES;
            view.evaluateJavascript(
                    "window.__fahhkitDevice={lowRam:" + lowRam + ",ramMB:" + (info.totalMem / 1048576L) + "};"
                            + "window.dispatchEvent(new CustomEvent('fahhkit:device-class',"
                            + "{detail:window.__fahhkitDevice}))",
                    null);
        } catch (Exception ignored) {
            // diagnostics / tuning only
        }
    }

    // The WebView is dead and automatic reloads did not help: a native button
    // (the web layer is gone, so it cannot be a web one).
    private void showReloadButton() {
        if (reloadButton != null) return;
        try {
            getBridge().getWebView().setVisibility(View.INVISIBLE);
        } catch (Exception ignored) {
            // bridge already torn down
        }
        Button button = new Button(this);
        button.setText("Reload the game");
        button.setAllCaps(false);
        button.setOnClickListener(v -> {
            synchronized (recentRenderGone) {
                recentRenderGone.clear();
            }
            appendNativeLog("[webview] android manual reload");
            recreate();
        });
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        ((ViewGroup) findViewById(android.R.id.content)).addView(button, params);
        reloadButton = button;
    }

    private void notifyWebMemory(String source) {
        try {
            getBridge().eval(
                    "window.dispatchEvent(new CustomEvent('fahhkit:memory-warning',"
                            + "{detail:{source:'" + source + "'}}))",
                    null);
        } catch (Exception ignored) {
            // bridge not ready / already torn down
        }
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
            notifyWebMemory("android-trim-" + level);
        }
    }

    @Override
    public void onLowMemory() {
        super.onLowMemory();
        appendNativeLog("[memory] android onLowMemory");
        notifyWebMemory("android-low-memory");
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
