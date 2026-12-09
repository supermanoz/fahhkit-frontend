import UIKit
import WebKit
import Capacitor

// Capacitor only auto-registers plugins that come from npm packages. The
// in-app RunLiveActivity and RunPedometer plugins are registered here instead (Main.storyboard
// points its view controller at this class).
class MainViewController: CAPBridgeViewController {
    // WKWebView.navigationDelegate is weak - the proxy must be kept alive here.
    private var terminationProxy: ProcessTerminationProxy?

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(RunLiveActivityPlugin())
        bridge?.registerPluginInstance(RunPedometerPlugin())
        installTerminationProxy()
    }

    // Wraps Capacitor's navigation delegate so a WebView process kill is
    // logged (the web app reads it at the next start, see utils/crashLog.js).
    // Capacitor's own recovery - reload - still runs.
    private func installTerminationProxy() {
        guard let webView = webView,
              let original = webView.navigationDelegate,
              !(original is ProcessTerminationProxy) else { return }
        let proxy = ProcessTerminationProxy(target: original)
        terminationProxy = proxy
        webView.navigationDelegate = proxy
    }

    // The system is short on memory: note it for the log and tell the web app
    // so it can switch off its heavy layers (utils/memoryPressure.js).
    override func didReceiveMemoryWarning() {
        super.didReceiveMemoryWarning()
        NativeLog.append("[memory] ios didReceiveMemoryWarning")
        webView?.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent('fahhkit:memory-warning',{detail:{source:'ios-memory-warning'}}))",
            completionHandler: nil
        )
    }
}

// Forwards every navigation callback to Capacitor's handler, adding a log line
// when the WebContent process dies. forwardingTarget + responds(to:) keep the
// optional delegate methods Capacitor implements visible to WebKit.
final class ProcessTerminationProxy: NSObject, WKNavigationDelegate {
    private let target: WKNavigationDelegate

    init(target: WKNavigationDelegate) {
        self.target = target
        super.init()
    }

    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        return target
    }

    override func responds(to aSelector: Selector!) -> Bool {
        return super.responds(to: aSelector) || target.responds(to: aSelector)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        NativeLog.append("[webview] ios content-process-terminated")
        // Same as Capacitor's default: reload; the web app restores session,
        // run and map position itself.
        if target.responds(to: #selector(WKNavigationDelegate.webViewWebContentProcessDidTerminate(_:))) {
            target.webViewWebContentProcessDidTerminate?(webView)
        } else {
            webView.reload()
        }
    }
}

// Appends a line to the same store Capacitor Preferences reads
// (UserDefaults "CapacitorStorage.<key>"), so the web app picks it up at the
// next start. Keeps the last 50 lines.
enum NativeLog {
    private static let key = "CapacitorStorage.fahhkit_native_log"

    static func append(_ message: String) {
        let stamp = ISO8601DateFormatter().string(from: Date())
        var lines = (UserDefaults.standard.string(forKey: key) ?? "")
            .split(separator: "\n").map(String.init)
        lines.append("\(stamp) \(message)")
        UserDefaults.standard.set(lines.suffix(50).joined(separator: "\n"), forKey: key)
    }
}
