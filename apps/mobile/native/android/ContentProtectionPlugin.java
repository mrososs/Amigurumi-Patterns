package sa.amigurumi.patterns;

import android.app.Activity;
import android.os.Build;
import android.view.Window;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Screenshot, screen-recording and recent-apps-preview protection for pattern instructions.
 *
 * Sets WindowManager.LayoutParams.FLAG_SECURE on the activity window while the web layer holds at least one
 * protected scope (see apps/mobile/src/native/contentProtection.ts). On API 33+ it also calls
 * Activity.setRecentsScreenshotEnabled(false). The web layer decides WHEN; this class only applies and reports.
 *
 * - enable(): remember "secure wanted", apply it on the UI thread, answer with the REAL window state.
 * - disable(): remember "secure not wanted", clear it on the UI thread, answer with the REAL window state.
 * - getState(): read the window flags on the UI thread. The answer is never a remembered value: the web layer fails
 *   closed unless secure is true.
 *
 * The wanted state is kept in a static field and re-applied in load(), handleOnStart() and handleOnResume(): window
 * flags are lost when the activity is recreated (rotation without configChanges, process restore, theme change), and the
 * plugin instance is recreated with it.
 *
 * What this does NOT cover: an external camera, a rooted or compromised device, some OEM or accessibility capture
 * paths, screen readers' access to text, and windows other than the activity window (dialogs, popups).
 */
@CapacitorPlugin(name = "ContentProtection")
public class ContentProtectionPlugin extends Plugin {

    /** What the web layer last asked for. Static so a recreated plugin instance still knows. */
    private static volatile boolean wantSecure = false;

    @Override
    public void load() {
        applyWanted();
    }

    @Override
    protected void handleOnStart() {
        applyWanted();
    }

    @Override
    protected void handleOnResume() {
        applyWanted();
    }

    @PluginMethod
    public void enable(final PluginCall call) {
        wantSecure = true;
        applyAndReport(call);
    }

    @PluginMethod
    public void disable(final PluginCall call) {
        wantSecure = false;
        applyAndReport(call);
    }

    @PluginMethod
    public void getState(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                call.resolve(report(activity));
            } catch (RuntimeException error) {
                call.reject("Could not read the window state", error);
            }
        });
    }

    private void applyAndReport(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                apply(activity);
                call.resolve(report(activity));
            } catch (RuntimeException error) {
                call.reject("Could not change the window flag", error);
            }
        });
    }

    /** Re-apply the remembered state (lifecycle callbacks run on the main thread already). */
    private void applyWanted() {
        final Activity activity = getActivity();
        if (activity == null) {
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                apply(activity);
            } catch (RuntimeException ignored) {
                // The web layer re-checks with getState() and fails closed if the flag is not set.
            }
        });
    }

    /** UI thread only. */
    private static void apply(Activity activity) {
        final Window window = activity.getWindow();
        if (wantSecure) {
            window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            activity.setRecentsScreenshotEnabled(!wantSecure);
        }
    }

    /** UI thread only. secure is read from the window attributes, not from wantSecure. */
    private static JSObject report(Activity activity) {
        final int flags = activity.getWindow().getAttributes().flags;
        final JSObject result = new JSObject();
        result.put("secure", (flags & WindowManager.LayoutParams.FLAG_SECURE) != 0);
        result.put("sdkInt", Build.VERSION.SDK_INT);
        result.put("desired", wantSecure);
        result.put("recentsApi", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU);
        return result;
    }
}
