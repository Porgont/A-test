import UIKit
import UIKit.UIGestureRecognizerSubclass
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = WebViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class WebViewController: UIViewController {

    private var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.031, green: 0.047, blue: 0.094, alpha: 1)

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let pencilSupport: String
        if #available(iOS 17.5, *) { pencilSupport = "pro" } else { pencilSupport = "tap" }
        config.userContentController.addUserScript(WKUserScript(
            source: "if(location.protocol==='file:' && location.pathname.endsWith('/tools-ps.html')) window.__psPencilNative='\(pencilSupport)';",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))

        let webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = false
        view.addSubview(webView)
        self.webView = webView
        installPencilInput(on: webView)

        guard let url = Bundle.main.url(forResource: "index", withExtension: "html") else {
            return
        }
        webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override var prefersHomeIndicatorAutoHidden: Bool { true }
}

// Keep native Pencil events in the local editor. In particular, a web link
// opened from one of the other bundled tools must not receive pen telemetry.
extension WebViewController: UIPencilInteractionDelegate {
    fileprivate func installPencilInput(on webView: WKWebView) {
        let interaction = UIPencilInteraction()
        interaction.delegate = self
        webView.addInteraction(interaction)
        if #available(iOS 17.5, *) {
            let observer = PencilRollObserver(target: nil, action: nil)
            observer.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.pencil.rawValue)]
            observer.delaysTouchesBegan = false
            observer.delaysTouchesEnded = false
            observer.cancelsTouchesInView = false
            observer.receive = { [weak self] radians in
                self?.sendPencil("roll", radians: radians)
            }
            webView.addGestureRecognizer(observer)
            let hover = UIHoverGestureRecognizer(target: self, action: #selector(hoverPencil(_:)))
            hover.allowedTouchTypes = observer.allowedTouchTypes
            hover.cancelsTouchesInView = false
            webView.addGestureRecognizer(hover)
        }
    }

    private func sendPencil(_ kind: String, point: CGPoint? = nil, radians: CGFloat? = nil) {
        guard UIApplication.shared.applicationState == .active,
              webView.window?.isKeyWindow == true,
              let url = webView.url, url.isFileURL, url.lastPathComponent == "tools-ps.html" else { return }
        var detail: [String: Any] = ["kind": kind]
        if let point = point, webView.bounds.width > 0, webView.bounds.height > 0 {
            detail["u"] = point.x / webView.bounds.width
            detail["v"] = point.y / webView.bounds.height
        }
        if let radians = radians { detail["roll"] = radians * 180 / .pi }
        webView.callAsyncJavaScript(
            """
            if (location.protocol === "file:" && location.pathname.endsWith("/tools-ps.html")) {
              window.dispatchEvent(new CustomEvent("pugua:pencil", {detail: eventData}));
            }
            """, arguments: ["eventData": detail], in: nil, in: .page, completionHandler: nil)
    }

    // UIKit uses this callback on iPadOS 16 through 17.4.
    func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
        if UIPencilInteraction.preferredTapAction != .ignore { sendPencil("doubleTap") }
    }

    @available(iOS 17.5, *)
    func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
        guard UIPencilInteraction.preferredTapAction != .ignore else { return }
        sendPencil("doubleTap", point: tap.hoverPose?.location)
    }

    @available(iOS 17.5, *)
    func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveSqueeze squeeze: UIPencilInteraction.Squeeze) {
        guard squeeze.phase == .ended, UIPencilInteraction.preferredSqueezeAction != .ignore else { return }
        sendPencil("squeeze", point: squeeze.hoverPose?.location)
    }

    @available(iOS 17.5, *)
    @objc private func hoverPencil(_ recognizer: UIHoverGestureRecognizer) {
        switch recognizer.state {
        case .began, .changed:
            sendPencil("hover", point: recognizer.location(in: webView), radians: recognizer.rollAngle)
        case .ended, .cancelled, .failed:
            sendPencil("leave")
        default: break
        }
    }
}

// Passive observer. WKWebView still owns pressure, tilt, and ordinary pointer
// delivery. Never recognize a competing drag or cancel a stroke.
@available(iOS 17.5, *)
private final class PencilRollObserver: UIGestureRecognizer {
    var receive: ((CGFloat) -> Void)?
    private var lastAngle: CGFloat?
    private var lastTime: TimeInterval = 0

    override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool { false }

    private func sample(_ touches: Set<UITouch>) {
        guard let pen = touches.first(where: { $0.type == .pencil }) else { return }
        if let last = lastAngle {
            let elapsed = pen.timestamp - lastTime
            if elapsed < 1.0 / 120 || (abs(pen.rollAngle - last) < 0.005 && elapsed < 0.15) { return }
        }
        lastAngle = pen.rollAngle
        lastTime = pen.timestamp
        receive?(pen.rollAngle)
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) { sample(touches) }
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) { sample(touches) }
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) { state = .failed }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) { state = .failed }
    override func reset() {
        super.reset()
        lastAngle = nil
        lastTime = 0
    }
}
