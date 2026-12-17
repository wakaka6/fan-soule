import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import os

// MARK: - Sub-Millisecond Double-Esc Kill Switch Tap

private final class KillSwitchTap {
    private struct State {
        var lastEscTime: Double = -10
        var aborted: Bool = false
    }

    private let state = OSAllocatedUnfairLock(initialState: State())
    private var tap: CFMachPort?
    private var source: CFRunLoopSource?
    private var onKill: ((Double) -> Void)?

    var isAborted: Bool { state.withLock { $0.aborted } }

    func resetAbort() {
        state.withLock {
            $0.aborted = false
            $0.lastEscTime = -10
        }
    }

    func triggerManualAbort() -> Double {
        let t0 = DispatchTime.now().uptimeNanoseconds
        state.withLock { $0.aborted = true }
        return Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
    }

    @discardableResult
    func start(onKill: @escaping (Double) -> Void) -> Bool {
        if tap != nil { return true }
        self.onKill = onKill
        let mask: CGEventMask = (1 << CGEventType.keyDown.rawValue)
        let ref = Unmanaged.passUnretained(self).toOpaque()
        let cb: CGEventTapCallBack = { _, type, event, refcon in
            guard let refcon = refcon else { return Unmanaged.passUnretained(event) }
            let me = Unmanaged<KillSwitchTap>.fromOpaque(refcon).takeUnretainedValue()
            if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
                if let t = me.tap { CGEvent.tapEnable(tap: t, enable: true) }
                return Unmanaged.passUnretained(event)
            }
            if type == .keyDown,
               event.getIntegerValueField(.eventSourceUserData) != cuEventTag,
               UInt16(event.getIntegerValueField(.keyboardEventKeycode)) == 53 {
                let nowNs = DispatchTime.now().uptimeNanoseconds
                let nowSec = Double(nowNs) / 1_000_000_000.0
                let triggered = me.state.withLock { st -> Bool in
                    if nowSec - st.lastEscTime <= 1.0 && nowSec >= st.lastEscTime {
                        st.aborted = true
                        st.lastEscTime = -10
                        return true
                    }
                    st.lastEscTime = nowSec
                    return false
                }
                if triggered {
                    let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- nowNs) / 1_000_000.0
                    me.onKill?(elapsedMs)
                }
            }
            return Unmanaged.passUnretained(event)
        }

        guard let port = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .listenOnly,
            eventsOfInterest: mask,
            callback: cb,
            userInfo: ref
        ) else {
            return false
        }
        tap = port
        source = CFMachPortCreateRunLoopSource(nil, port, 0)
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let src = self.source, let t = self.tap else { return }
            CFRunLoopAddSource(CFRunLoopGetMain(), src, .commonModes)
            CGEvent.tapEnable(tap: t, enable: true)
        }
        return true
    }

    func stop() {
        let oldTap = tap
        let oldSource = source
        tap = nil
        source = nil
        DispatchQueue.main.async {
            if let t = oldTap { CGEvent.tapEnable(tap: t, enable: false) }
            if let s = oldSource { CFRunLoopRemoveSource(CFRunLoopGetMain(), s, .commonModes) }
        }
    }
}

// MARK: - Persistent /host-ws Bridge

final class ComputerUseBridge: NSObject, URLSessionWebSocketDelegate {
    static let shared = ComputerUseBridge()

    private let workQueue = DispatchQueue(label: "dev.wkk.fan-soule.cu", qos: .userInteractive)
    private let manualAX = ManualAXTracker()
    private let killSwitch = KillSwitchTap()
    private lazy var executor = BackgroundExecutor(isAborted: { [weak self] in self?.killSwitch.isAborted ?? false })
    private let ownPID = ProcessInfo.processInfo.processIdentifier

    private var daemonURL: URL = URL(string: "http://127.0.0.1:19527")!
    private var wsSession: URLSession?
    private var wsTask: URLSessionWebSocketTask?
    private var isStarted = false
    private var reconnectDelay: Double = 0.5
    private var enabled = false

    private var observeSeq: Int = 0
    private var cachedElements: [Int: CachedElement] = [:]

    func start(daemonURL: URL) {
        self.daemonURL = daemonURL
        guard !isStarted else { return }
        isStarted = true
        let cfg = URLSessionConfiguration.default
        cfg.waitsForConnectivity = false
        wsSession = URLSession(configuration: cfg, delegate: self, delegateQueue: nil)
        connectWS()
    }

    func shutdown() {
        isStarted = false
        killSwitch.stop()
        workQueue.sync {
            _ = executor.releaseAllHeldKeys()
            manualAX.restoreAll()
        }
        wsTask?.cancel(with: .goingAway, reason: nil)
        wsTask = nil
    }

    private func connectWS() {
        guard isStarted, let session = wsSession else { return }
        var comps = URLComponents(url: daemonURL, resolvingAgainstBaseURL: false)
        comps?.scheme = (daemonURL.scheme == "https") ? "wss" : "ws"
        comps?.path = "/host-ws"
        guard let wsURL = comps?.url else { return }
        let task = session.webSocketTask(with: wsURL)
        wsTask = task
        task.resume()
        receiveNext(task)
    }

    private func scheduleReconnect() {
        guard isStarted else { return }
        let delay = reconnectDelay
        reconnectDelay = min(3.0, reconnectDelay * 1.5)
        workQueue.asyncAfter(deadline: .now() + delay) { [weak self] in
            self?.connectWS()
        }
    }

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        reconnectDelay = 0.5
        sendJSON([
            "type": "cu_hello",
            "platform": "macos",
            "pid": ownPID,
            "axTrusted": AXIsProcessTrusted(),
            "screenCapture": CGPreflightScreenCaptureAccess(),
            "postEvent": CGPreflightPostEventAccess()
        ])
    }

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        if wsTask === webSocketTask {
            wsTask = nil
            scheduleReconnect()
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let wt = task as? URLSessionWebSocketTask, wsTask === wt {
            wsTask = nil
            scheduleReconnect()
        }
    }

    private func receiveNext(_ task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            guard let self = self else { return }
            switch result {
            case .success(let msg):
                if case .string(let text) = msg, let data = text.data(using: .utf8),
                   let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                    self.handleIncoming(obj)
                }
                self.receiveNext(task)
            case .failure:
                if self.wsTask === task {
                    self.wsTask = nil
                    self.scheduleReconnect()
                }
            }
        }
    }

    private func sendJSON(_ obj: [String: Any]) {
        guard let task = wsTask,
              let data = try? JSONSerialization.data(withJSONObject: obj),
              let text = String(data: data, encoding: .utf8) else { return }
        task.send(.string(text)) { _ in }
    }

    private func handleIncoming(_ msg: [String: Any]) {
        let type = msg["type"] as? String ?? ""
        let reqId = msg["id"] as? String ?? ""
        let params = msg["params"] as? [String: Any] ?? [:]

        if type == "cu_config" {
            let nextEnabled = (params["enabled"] as? Bool) ?? false
            workQueue.async { [weak self] in self?.setEnabled(nextEnabled) }
            if !reqId.isEmpty { sendJSON(["type": "cu_res", "id": reqId, "ok": true, "data": ["enabled": nextEnabled]]) }
            return
        }

        if type == "cu_abort" {
            let elapsedMs = killSwitch.triggerManualAbort()
            workQueue.async { [weak self] in
                guard let self = self else { return }
                let released = self.executor.releaseAllHeldKeys()
                if !reqId.isEmpty {
                    self.sendJSON([
                        "type": "cu_res", "id": reqId, "ok": true,
                        "data": ["aborted": true, "released": released, "elapsedMs": round(elapsedMs * 1000) / 1000]
                    ])
                }
            }
            return
        }

        if type == "cu_reset_abort" {
            killSwitch.resetAbort()
            if !reqId.isEmpty { sendJSON(["type": "cu_res", "id": reqId, "ok": true]) }
            return
        }

        workQueue.async { [weak self] in
            guard let self = self else { return }
            switch type {
            case "cu_status":
                self.sendJSON(["type": "cu_res", "id": reqId, "ok": true, "data": self.buildStatus()])
            case "cu_observe":
                self.handleObserve(reqId: reqId, params: params)
            case "cu_act":
                let res = self.handleAct(params: params)
                self.sendJSON(["type": "cu_res", "id": reqId, "ok": (res["ok"] as? Bool) ?? false, "data": res])
            case "cu_bench":
                self.sendJSON(["type": "cu_res", "id": reqId, "ok": true, "data": self.handleBench(params: params)])
            default:
                if !reqId.isEmpty { self.sendJSON(["type": "cu_res", "id": reqId, "ok": false, "error": "unknown_method"]) }
            }
        }
    }

    private func setEnabled(_ flag: Bool) {
        enabled = flag
        if flag {
            killSwitch.resetAbort()
            _ = killSwitch.start { [weak self] elapsedMs in
                guard let self = self else { return }
                self.workQueue.async {
                    let released = self.executor.releaseAllHeldKeys()
                    self.sendJSON([
                        "type": "cu_abort",
                        "reason": "double_escape",
                        "elapsedMs": round(elapsedMs * 1000) / 1000,
                        "released": released
                    ])
                }
            }
        } else {
            killSwitch.stop()
            _ = executor.releaseAllHeldKeys()
            manualAX.restoreAll()
        }
    }

    private func buildStatus() -> [String: Any] {
        let front = NSWorkspace.shared.frontmostApplication
        return [
            "connected": true,
            "enabled": enabled,
            "axTrusted": AXIsProcessTrusted(),
            "screenCapture": CGPreflightScreenCaptureAccess(),
            "postEvent": CGPreflightPostEventAccess(),
            "aborted": killSwitch.isAborted,
            "frontApp": front?.localizedName ?? "",
            "frontBundleId": front?.bundleIdentifier ?? "",
            "observeId": observeSeq,
            "cachedElements": cachedElements.count
        ]
    }

    // MARK: - App Resolution & Dispatch

    private func isBlockedApp(_ app: NSRunningApplication) -> Bool {
        if app.processIdentifier == ownPID { return true }
        if let bid = app.bundleIdentifier?.lowercased(), cuBlockedBundles.contains(bid) { return true }
        return false
    }

    private func resolveApp(_ nameOrBundle: String?) -> NSRunningApplication? {
        if let raw = nameOrBundle?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty {
            let q = raw.lowercased()
            let running = NSWorkspace.shared.runningApplications.filter { $0.activationPolicy != .prohibited }
            return running.first { $0.bundleIdentifier?.lowercased() == q }
                ?? running.first { $0.localizedName?.lowercased() == q }
                ?? running.first { $0.executableURL?.lastPathComponent.lowercased() == q }
                ?? running.first { ($0.localizedName?.lowercased().contains(q) ?? false) || ($0.bundleIdentifier?.lowercased().contains(q) ?? false) }
        }
        if let front = NSWorkspace.shared.frontmostApplication, !isBlockedApp(front) { return front }
        if let lastPid = executor.lastTargetPID, let app = NSRunningApplication(processIdentifier: lastPid), !isBlockedApp(app) { return app }
        return nil
    }

    private func listVisibleApps() -> [[String: Any]] {
        guard let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
            return []
        }
        var seen = Set<pid_t>()
        var out: [[String: Any]] = []
        for w in info {
            guard (w[kCGWindowLayer as String] as? Int) == 0,
                  let pid = w[kCGWindowOwnerPID as String] as? pid_t,
                  pid != ownPID, !seen.contains(pid),
                  let b = w[kCGWindowBounds as String] as? [String: CGFloat],
                  (b["Width"] ?? 0) >= 80, (b["Height"] ?? 0) >= 60 else { continue }
            guard let app = NSRunningApplication(processIdentifier: pid), !isBlockedApp(app) else { continue }
            seen.insert(pid)
            out.append(["app": app.localizedName ?? "", "bundleId": app.bundleIdentifier ?? "", "pid": pid, "title": (w[kCGWindowName as String] as? String) ?? ""])
            if out.count >= 12 { break }
        }
        return out
    }

    private func handleObserve(reqId: String, params: [String: Any]) {
        let t0 = DispatchTime.now().uptimeNanoseconds
        guard AXIsProcessTrusted() else {
            sendJSON([
                "type": "cu_res", "id": reqId, "ok": false, "error": "ax_permission_denied",
                "data": ["ok": false, "error": "ax_permission_denied", "hint": "请在「系统设置 → 隐私与安全性 → 辅助功能」中允许 FanSoule"]
            ])
            return
        }

        let appQuery = params["app"] as? String
        let withScreenshot = (params["with_screenshot"] as? Bool) ?? false
        let limit = min(120, max(20, (params["limit"] as? Int) ?? 80))

        guard let targetApp = resolveApp(appQuery) else {
            sendJSON(["type": "cu_res", "id": reqId, "ok": false, "error": "app_not_found", "data": ["ok": false, "error": "app_not_found", "windows": listVisibleApps()]])
            return
        }
        if isBlockedApp(targetApp) {
            sendJSON(["type": "cu_res", "id": reqId, "ok": false, "error": "blocked_system_app", "data": ["ok": false, "error": "blocked_system_app"]])
            return
        }

        let flippedNow = manualAX.enableIfNeeded(app: targetApp, force: false)
        if flippedNow { usleep(140_000) }
        let pid = targetApp.processIdentifier
        executor.lastTargetPID = pid
        let axApp = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(axApp, 0.08)

        var walk = cuWalkAXElements(appEl: axApp, pid: pid, limit: limit)
        if walk.pageText.isEmpty && (flippedNow || (walk.elements.count <= 6 && manualAX.enableIfNeeded(app: targetApp, force: true))) {
            usleep(220_000)
            walk = cuWalkAXElements(appEl: axApp, pid: pid, limit: limit)
        }

        observeSeq += 1
        let curObserveId = observeSeq
        var table: [Int: CachedElement] = [:]
        for el in walk.elements { table[el.ref] = el }
        cachedElements = table

        var payload: [String: Any] = [
            "ok": true,
            "observeId": curObserveId,
            "app": targetApp.localizedName ?? "",
            "bundleId": targetApp.bundleIdentifier ?? "",
            "pid": pid,
            "windowTitle": cuFocusedWindowTitle(of: axApp),
            "elements": walk.elements.map { $0.toDict() },
            "truncated": walk.truncated,
            "windows": listVisibleApps(),
            "axMs": round(walk.elapsedMs * 100) / 100
        ]
        if !walk.pageText.isEmpty { payload["pageText"] = walk.pageText }
        if let pct = walk.scrollPct { payload["scrollPct"] = pct }

        if !withScreenshot {
            payload["elapsedMs"] = round((Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0) * 100) / 100
            sendJSON(["type": "cu_res", "id": reqId, "ok": true, "data": payload])
            return
        }

        if cuIsSecureInputOrFieldFocused(appEl: axApp) {
            payload["screenshotSkipped"] = "secure_input_active"
            payload["elapsedMs"] = round((Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0) * 100) / 100
            sendJSON(["type": "cu_res", "id": reqId, "ok": true, "data": payload])
            return
        }

        cuCaptureSingleFrameJPEG(pid: pid) { [weak self] shotResult in
            guard let self = self else { return }
            payload["elapsedMs"] = round((Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0) * 100) / 100
            switch shotResult {
            case .success(let shot):
                payload["screenshot"] = [
                    "mime": "image/jpeg", "width": shot.width, "height": shot.height,
                    "captureMs": round(shot.captureMs * 100) / 100, "base64": shot.jpeg.base64EncodedString()
                ]
            case .failure(let err):
                payload["screenshotError"] = err.localizedDescription
            }
            self.sendJSON(["type": "cu_res", "id": reqId, "ok": true, "data": payload])
        }
    }

    private func handleAct(params: [String: Any]) -> [String: Any] {
        let t0 = DispatchTime.now().uptimeNanoseconds
        func fail(_ code: String, _ detail: String = "") -> [String: Any] {
            let ms = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
            var d: [String: Any] = ["ok": false, "error": code, "elapsedMs": round(ms * 100) / 100]
            if !detail.isEmpty { d["detail"] = detail }
            return d
        }

        if killSwitch.isAborted { return fail("aborted", "已触发急停开关") }

        let action = (params["action"] as? String ?? "").lowercased()
        if action == "wait" {
            return executor.executeWait(ms: (params["ms"] as? Int) ?? 800, t0: t0)
        }
        if action == "open" {
            let target = (params["target"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let activate = (params["activate"] as? Bool) ?? false
            return executor.executeOpen(target: target, activate: activate, resolveRunning: { self.resolveApp($0) }, t0: t0)
        }

        guard AXIsProcessTrusted() else { return fail("ax_permission_denied", "缺少 macOS 辅助功能权限") }

        var cached: CachedElement? = nil
        if let ref = params["ref"] as? Int {
            if let expectedObs = params["observeId"] as? Int, expectedObs != observeSeq {
                return fail("stale_target", "界面已刷新，请重新 observe")
            }
            guard let item = cachedElements[ref] else { return fail("stale_target", "找不到控件 #\(ref)") }
            let live = cuReadBatchAttrs(item.element)
            if live.role.isEmpty || live.isSecure { return fail("stale_target", "控件 #\(ref) 已消失或为密码框") }
            if live.reportedRole != item.role || live.primaryName != item.name {
                return fail("stale_target", "控件 #\(ref) 内容已变化，已取消执行")
            }
            if let lf = live.frame, abs(lf.midX - item.frame.midX) > 48 || abs(lf.midY - item.frame.midY) > 48 {
                return fail("stale_target", "控件 #\(ref) 位置已偏移，已取消执行")
            }
            cached = item
        }

        let targetApp: NSRunningApplication? = cached != nil ? NSRunningApplication(processIdentifier: cached!.pid) : resolveApp(params["app"] as? String)
        guard let app = targetApp, !isBlockedApp(app) else { return fail("app_not_found", "未找到可操作的目标应用") }

        let pid = app.processIdentifier
        executor.lastTargetPID = pid
        let axApp = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(axApp, 0.08)

        switch action {
        case "press", "click":
            return executor.executePress(app: app, axApp: axApp, cached: cached, params: params, t0: t0)
        case "type":
            return executor.executeType(app: app, axApp: axApp, cached: cached, text: params["text"] as? String ?? "", t0: t0)
        case "key":
            return executor.executeKey(app: app, axApp: axApp, keys: (params["keys"] as? [String]) ?? [], t0: t0)
        case "scroll":
            return executor.executeScroll(app: app, axApp: axApp, cached: cached, dx: (params["dx"] as? Int) ?? 0, dy: (params["dy"] as? Int) ?? 8, params: params, t0: t0)
        default:
            return fail("unsupported_action", action)
        }
    }

    private func handleBench(params: [String: Any]) -> [String: Any] {
        let rounds = min(30, max(5, (params["rounds"] as? Int) ?? 15))
        let appQuery = params["app"] as? String
        func percentile(_ sorted: [Double], _ p: Double) -> Double {
            guard !sorted.isEmpty else { return 0 }
            let idx = min(sorted.count - 1, max(0, Int((Double(sorted.count - 1) * p).rounded())))
            return round(sorted[idx] * 1000) / 1000
        }

        var focusSamples: [Double] = []
        for _ in 0..<rounds {
            let t0 = DispatchTime.now().uptimeNanoseconds
            _ = NSWorkspace.shared.frontmostApplication?.localizedName
            focusSamples.append(Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0)
        }
        focusSamples.sort()

        var abortSamples: [Double] = []
        for _ in 0..<rounds {
            let t0 = DispatchTime.now().uptimeNanoseconds
            _ = killSwitch.triggerManualAbort()
            _ = executor.releaseAllHeldKeys()
            killSwitch.resetAbort()
            abortSamples.append(Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0)
        }
        abortSamples.sort()

        var axSamples: [Double] = []
        var lastCount = 0
        if AXIsProcessTrusted(), let target = resolveApp(appQuery) {
            let axApp = AXUIElementCreateApplication(target.processIdentifier)
            AXUIElementSetMessagingTimeout(axApp, 0.08)
            for _ in 0..<rounds {
                let walk = cuWalkAXElements(appEl: axApp, pid: target.processIdentifier, limit: 80)
                lastCount = walk.elements.count
                axSamples.append(walk.elapsedMs)
            }
            axSamples.sort()
        }

        return [
            "rounds": rounds,
            "axTrusted": AXIsProcessTrusted(),
            "screenCapture": CGPreflightScreenCaptureAccess(),
            "focusCheckMs": ["p50": percentile(focusSamples, 0.5), "p95": percentile(focusSamples, 0.95)],
            "abortAckMs": ["p50": percentile(abortSamples, 0.5), "p95": percentile(abortSamples, 0.95)],
            "axObserveMs": ["p50": percentile(axSamples, 0.5), "p95": percentile(axSamples, 0.95), "elements": lastCount]
        ]
    }
}
