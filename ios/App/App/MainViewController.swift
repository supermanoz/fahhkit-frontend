import UIKit
import WebKit
import Capacitor

// Capacitor only auto-registers plugins that come from npm packages. The
// in-app RunLiveActivity and RunPedometer plugins are registered here instead (Main.storyboard
// points its view controller at this class).
class MainViewController: CAPBridgeViewController {
    // WKWebView.navigationDelegate is weak - the proxy must be kept alive here.
    private var terminationProxy: ProcessTerminationProxy?
    private var reloadButton: UIButton?

    // "Low-RAM device" = under 4 GB of physical memory (the web app caps the
    // map pixel ratio at 1.5 and turns the heavy effects off - see
    // src/utils/devicePerf.js). Phones sold as "4 GB" report slightly less than
    // 4 GiB, so they count too.
    private static let lowRamBytes: UInt64 = 4 * 1024 * 1024 * 1024

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(RunLiveActivityPlugin())
        bridge?.registerPluginInstance(RunPedometerPlugin())
        installTerminationProxy()
        installDeviceClassScript()
    }

    // Runs before the page's own scripts, on every load (including a reload
    // after the content process died).
    private func installDeviceClassScript() {
        let bytes = ProcessInfo.processInfo.physicalMemory
        let lowRam = bytes < MainViewController.lowRamBytes
        let source = "window.__fahhkitDevice={lowRam:\(lowRam),ramMB:\(bytes / 1_048_576)};"
        let script = WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        webView?.configuration.userContentController.addUserScript(script)
    }

    // Wraps Capacitor's navigation delegate so a WebView process kill is
    // logged (the web app reads it at the next start, see utils/crashLog.js).
    // Capacitor's own recovery - reload - still runs.
    private func installTerminationProxy() {
        guard let webView = webView,
              let original = webView.navigationDelegate,
              !(original is ProcessTerminationProxy) else { return }
        let proxy = ProcessTerminationProxy(target: original)
        proxy.onGiveUp = { [weak self] in self?.showReloadButton() }
        terminationProxy = proxy
        webView.navigationDelegate = proxy
    }

    // The content process died again and again (3rd time within 60 s): stop
    // reloading, show a native button. The web layer is gone, so it cannot be
    // a web one.
    private func showReloadButton() {
        guard reloadButton == nil else { return }
        let button = UIButton(type: .system)
        button.setTitle("Reload the game", for: .normal)
        button.titleLabel?.font = .boldSystemFont(ofSize: 18)
        button.backgroundColor = .white
        button.layer.cornerRadius = 12
        button.contentEdgeInsets = UIEdgeInsets(top: 12, left: 24, bottom: 12, right: 24)
        button.sizeToFit()
        button.center = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
        button.autoresizingMask = [.flexibleLeftMargin, .flexibleRightMargin, .flexibleTopMargin, .flexibleBottomMargin]
        button.addTarget(self, action: #selector(reloadTapped), for: .touchUpInside)
        view.addSubview(button)
        reloadButton = button
    }

    @objc private func reloadTapped() {
        NativeLog.append("[webview] ios manual reload")
        reloadButton?.removeFromSuperview()
        reloadButton = nil
        terminationProxy?.resetDeaths()
        webView?.reload()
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
    // Content-process deaths inside the last 60 s. MAX_RELOADS automatic
    // reloads are allowed in that window; the next death calls onGiveUp.
    private static let window: TimeInterval = 60
    private static let maxReloads = 2
    private var deaths: [Date] = []
    var onGiveUp: (() -> Void)?

    func resetDeaths() {
        deaths.removeAll()
    }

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
        let now = Date()
        deaths = deaths.filter { now.timeIntervalSince($0) <= ProcessTerminationProxy.window } + [now]
        let giveUp = deaths.count > ProcessTerminationProxy.maxReloads
        NativeLog.append("[webview] ios content-process-terminated deaths=\(deaths.count) in 60s"
            + (giveUp ? " -> reload button" : " -> reload"))
        if giveUp {
            onGiveUp?()
            return
        }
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
