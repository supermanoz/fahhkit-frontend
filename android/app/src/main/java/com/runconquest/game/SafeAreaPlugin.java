package com.runconquest.game;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.View;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Reports the real top inset (status bar / camera cutout) in CSS pixels. The StatusBar plugin
// overlays the WebView (src/utils/nativeShell.js), but Android's WebView reports
// env(safe-area-inset-top) as 0, so the HUD sat under the status bar. The page reads this at
// startup and exposes it as --native-safe-top (src/utils/safeArea.js). Only the top is used on
// purpose: the navigation bar and landscape cutouts are not overlaid by this app's window setup,
// so adding them would double-count.
@CapacitorPlugin(name = "SafeArea")
public class SafeAreaPlugin extends Plugin {

    @Override
    public void load() {
        // Fires on rotation, fold/unfold, and when the status bar shows/hides.
        getActivity().runOnUiThread(() -> {
            View root = getActivity().getWindow().getDecorView();
            boolean edgeToEdgeForced = Build.VERSION.SDK_INT >= 35;
            if (edgeToEdgeForced) {
                // Same colour as the nav bar on older Androids (styles.xml navigationBarColor).
                getActivity().getWindow().setBackgroundDrawable(new ColorDrawable(Color.parseColor("#0A0806")));
                // Capacitor's SystemBars plugin turns the nav bar light (dark handle) on a light
                // system theme; the strip behind it is dark, so keep the handle light.
                androidx.core.view.WindowCompat.getInsetsController(getActivity().getWindow(), root)
                        .setAppearanceLightNavigationBars(false);
            }
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
                notifyListeners("insets", toJs(insets));
                if (!edgeToEdgeForced) {
                    return ViewCompat.onApplyWindowInsets(v, insets);
                }
                Insets bars = insets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
                boolean imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime());
                // Keep the game above the gesture bar, or above the keyboard while it is open.
                // max(): a floating / one-handed keyboard reports a tiny IME inset, which would
                // otherwise drop the padding below the nav bar height.
                v.setPadding(0, 0, 0, imeVisible ? Math.max(ime.bottom, bars.bottom) : bars.bottom);
                // The WebView must not count the bottom bar a second time (env() / visual
                // viewport); the top (status bar / cutout) is passed on as before.
                return new WindowInsetsCompat.Builder(insets)
                        .setInsets(
                                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                                Insets.of(bars.left, bars.top, bars.right, 0))
                        .build();
            });
            ViewCompat.requestApplyInsets(root);
        });
    }

    @PluginMethod
    public void getInsets(PluginCall call) {
        View root = getActivity().getWindow().getDecorView();
        WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(root);
        call.resolve(toJs(insets));
    }

    private JSObject toJs(WindowInsetsCompat insets) {
        float density = getContext().getResources().getDisplayMetrics().density;
        int topPx = 0;
        if (insets != null) {
            Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.displayCutout());
            topPx = bars.top;
        }
        JSObject out = new JSObject();
        out.put("top", Math.round(topPx / density));
        return out;
    }
}
