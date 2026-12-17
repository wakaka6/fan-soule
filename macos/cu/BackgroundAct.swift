import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

// MARK: - Pure Background Action Executor (Zero Mouse Hijacking)

private let cuSessionChords: [Set<String>] = [
    ["control", "cmd", "q"],
    ["cmd", "shift", "q"],
    ["cmd", "option", "shift", "q"],
    ["cmd", "option", "escape"],
    ["cmd", "option", "shift", "escape"]
]

// Hidden CGEvent fields required so AppKit routes postToPid mouse/scroll events to a window.
private let cuWindowUnderPointerField = CGEventField(rawValue: 91)!
private let cuWindowThatCanHandleField = CGEventField(rawValue: 92)!
private let cuScrollIsContinuousField = CGEventField(rawValue: 88)!

private func cuKeyCode(for rawName: String) -> (CGKeyCode, CGEventFlags)? {
    let k = rawName.lowercased().trimmingCharacters(in: .whitespaces)
    switch k {
    case "return", "enter": return (36, [])
    case "tab": return (48, [])
    case "space", " ": return (49, [])
    case "backspace", "delete": return (51, [])
    case "forwarddelete", "del": return (117, [])
    case "escape", "esc": return (53, [])
    case "left", "arrowleft": return (123, [])
    case "right", "arrowright": return (124, [])
    case "down", "arrowdown": return (125, [])
    case "up", "arrowup": return (126, [])
    case "home": return (115, [])
    case "end": return (119, [])
    case "pageup", "page_up": return (116, [])
    case "pagedown", "page_down": return (121, [])
    case "cmd", "command", "meta", "super": return (55, .maskCommand)
    case "shift": return (56, .maskShift)
    case "option", "opt", "alt": return (58, .maskAlternate)
    case "control", "ctrl": return (59, .maskControl)
    case "f1": return (122, [])
    case "f2": return (120, [])
    case "f3": return (99, [])
    case "f4": return (118, [])
    case "f5": return (96, [])
    case "f6": return (97, [])
    case "f7": return (98, [])
    case "f8": return (100, [])
    case "f9": return (101, [])
    case "f10": return (109, [])
    case "f11": return (103, [])
    case "f12": return (111, [])
    default: break
    }
    let ansiMap: [Character: CGKeyCode] = [
        "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9,
        "b": 11, "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17,
        "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "=": 24, "9": 25, "7": 26,
        "-": 27, "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34, "p": 35,
        "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45,
        "m": 46, ".": 47, "`": 50
    ]
    if k.count == 1, let ch = k.first, let code = ansiMap[ch] { return (code, []) }
    return nil
}

private func cuNormalizeChord(_ keys: [String]) -> Set<String> {
    Set(keys.map { raw -> String in
        switch raw.lowercased().trimmingCharacters(in: .whitespaces) {
        case "command", "meta", "super", "rightcmd": return "cmd"
        case "ctrl", "rightcontrol": return "control"
        case "alt", "opt", "rightoption": return "option"
        case "rightshift": return "shift"
        case "esc": return "escape"
        case "enter": return "return"
        default: return raw.lowercased().trimmingCharacters(in: .whitespaces)
        }
    })
}

private func cuWindowID(pid: pid_t, at point: CGPoint) -> CGWindowID? {
    guard let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
        return nil
    }
    var fallback: CGWindowID?
    for w in info {
        guard (w[kCGWindowOwnerPID as String] as? pid_t) == pid,
              (w[kCGWindowLayer as String] as? Int) == 0,
              let wid = w[kCGWindowNumber as String] as? CGWindowID,
              let b = w[kCGWindowBounds as String] as? [String: CGFloat] else { continue }
        let rect = CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: b["Width"] ?? 0, height: b["Height"] ?? 0)
        if rect.contains(point) { return wid }
        if fallback == nil { fallback = wid }
    }
    return fallback
}

final class BackgroundExecutor {
    var lastTargetPID: pid_t?
    var lastFocusedElement: AXUIElement?
    private var heldKeys: [(pid: pid_t, code: CGKeyCode)] = []
    private let isAborted: () -> Bool

    private let eventSource: CGEventSource? = {
        let s = CGEventSource(stateID: .privateState)
        s?.userData = cuEventTag
        s?.localEventsSuppressionInterval = 0
        return s
    }()

    init(isAborted: @escaping () -> Bool) {
        self.isAborted = isAborted
    }

    @discardableResult
    func releaseAllHeldKeys() -> Int {
        let copy = heldKeys
        heldKeys.removeAll()
        for item in copy.reversed() {
            if let up = CGEvent(keyboardEventSource: eventSource, virtualKey: item.code, keyDown: false) {
                up.setIntegerValueField(.eventSourceUserData, value: cuEventTag)
                up.postToPid(item.pid)
            }
        }
        return copy.count
    }

    func sleepInterruptible(ms: Int) -> Bool {
        let clamped = min(5000, max(0, ms))
        var remaining = clamped
        while remaining > 0 {
            if isAborted() { return false }
            let step = min(25, remaining)
            usleep(useconds_t(step) * 1000)
            remaining -= step
        }
        return !isAborted()
    }

    func executeWait(ms: Int, t0: UInt64) -> [String: Any] {
        let ok = sleepInterruptible(ms: ms)
        let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
        if !ok {
            return ["ok": false, "error": "aborted", "elapsedMs": round(elapsedMs * 100) / 100]
        }
        return ["ok": true, "via": "wait", "waitedMs": min(5000, max(0, ms)), "elapsedMs": round(elapsedMs * 100) / 100]
    }

    func executePress(app: NSRunningApplication, axApp: AXUIElement, cached: CachedElement?, params: [String: Any], t0: UInt64) -> [String: Any] {
        let pid = app.processIdentifier
        var via = "none"
        var targetNode: AXUIElement? = cached?.element
        var clickPoint: CGPoint? = cached.map { CGPoint(x: $0.frame.midX, y: $0.frame.midY) }

        if targetNode == nil, let x = params["x"] as? Double, let y = params["y"] as? Double {
            let pt = CGPoint(x: x, y: y)
            clickPoint = pt
            var hit: AXUIElement?
            if AXUIElementCopyElementAtPosition(axApp, Float(pt.x), Float(pt.y), &hit) == .success {
                targetNode = hit
            }
        }

        if let node = targetNode {
            let a = cuReadBatchAttrs(node)
            if a.isSecure { return ["ok": false, "error": "secure_field_refused", "via": "none"] }
            var cur: AXUIElement? = node
            for _ in 0..<4 {
                guard let n = cur else { break }
                let na = cuReadBatchAttrs(n)
                if cuTextRoles.contains(na.role) {
                    if AXUIElementSetAttributeValue(n, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success {
                        lastFocusedElement = n
                        via = "ax-focus"
                        break
                    }
                }
                if cuPressRoles.contains(na.role) || cuActions(n).contains(kAXPressAction) {
                    if AXUIElementPerformAction(n, kAXPressAction as CFString) == .success {
                        via = "ax-press"
                        break
                    }
                }
                if let p = cuCopyAttr(n, kAXParentAttribute), CFGetTypeID(p) == AXUIElementGetTypeID() {
                    cur = (p as! AXUIElement)
                } else {
                    break
                }
            }
        }

        if via == "none", let pt = clickPoint, let wid = cuWindowID(pid: pid, at: pt) {
            if postBackgroundClick(pid: pid, point: pt, windowID: wid) { via = "pid-events" }
        }

        let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
        guard via != "none" else {
            return [
                "ok": false,
                "error": "background_press_failed",
                "detail": "该控件不支持后台 AX 或窗口事件，未抢占鼠标",
                "elapsedMs": round(elapsedMs * 100) / 100
            ]
        }
        return [
            "ok": true,
            "via": via,
            "app": app.localizedName ?? "",
            "windowTitle": cuFocusedWindowTitle(of: axApp),
            "elapsedMs": round(elapsedMs * 100) / 100
        ]
    }

    func executeType(app: NSRunningApplication, axApp: AXUIElement, cached: CachedElement?, text: String, t0: UInt64) -> [String: Any] {
        guard !text.isEmpty else { return ["ok": false, "error": "empty_text"] }
        let pid = app.processIdentifier
        var field: AXUIElement? = cached?.element
        if let f = field {
            _ = AXUIElementSetAttributeValue(f, kAXFocusedAttribute as CFString, kCFBooleanTrue)
            lastFocusedElement = f
        } else {
            field = cuFocusedElement(of: axApp) ?? lastFocusedElement
        }

        var via = "none"
        var readbackValue = ""

        if let f = field {
            let a = cuReadBatchAttrs(f)
            if a.isSecure { return ["ok": false, "error": "secure_field_refused"] }
            let before = a.value

            if cuIsSettable(f, kAXSelectedTextAttribute),
               AXUIElementSetAttributeValue(f, kAXSelectedTextAttribute as CFString, text as CFString) == .success,
               let settled = pollAXTextSettled(f, before: before, inserted: text) {
                via = "ax-insert"
                readbackValue = settled
            }

            if via == "none", cuIsSettable(f, kAXValueAttribute) {
                let nextVal = (before == "\n" || before == "\r\n") && !text.hasPrefix("\n") ? text : before + text
                if AXUIElementSetAttributeValue(f, kAXValueAttribute as CFString, nextVal as CFString) == .success,
                   let settled = pollAXTextSettled(f, before: before, inserted: text) {
                    via = "ax-value"
                    readbackValue = settled
                }
            }
        }

        if via == "none" && postBackgroundUnicode(pid: pid, text: text) {
            via = "pid-unicode"
            if let f = field { readbackValue = cuReadBatchAttrs(f).value }
        }

        let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
        guard via != "none" else {
            return ["ok": false, "error": "background_type_failed", "elapsedMs": round(elapsedMs * 100) / 100]
        }
        var res: [String: Any] = [
            "ok": true,
            "via": via,
            "app": app.localizedName ?? "",
            "windowTitle": cuFocusedWindowTitle(of: axApp),
            "elapsedMs": round(elapsedMs * 100) / 100
        ]
        if !readbackValue.isEmpty { res["value"] = String(readbackValue.prefix(160)) }
        return res
    }

    func executeKey(app: NSRunningApplication, axApp: AXUIElement, keys: [String], t0: UInt64) -> [String: Any] {
        guard !keys.isEmpty else { return ["ok": false, "error": "empty_keys"] }
        let chord = cuNormalizeChord(keys)
        if cuSessionChords.contains(chord) {
            return ["ok": false, "error": "session_chord_refused", "detail": "系统锁屏/注销/强制退出快捷键已被硬拦截"]
        }

        let pid = app.processIdentifier
        var via = "none"

        if keys.count == 1, let focused = cuFocusedElement(of: axApp) {
            let k = chord.first ?? ""
            if k == "return", cuActions(focused).contains(kAXConfirmAction),
               AXUIElementPerformAction(focused, kAXConfirmAction as CFString) == .success {
                via = "ax-confirm"
            } else if k == "escape", cuActions(focused).contains(kAXCancelAction),
                      AXUIElementPerformAction(focused, kAXCancelAction as CFString) == .success {
                via = "ax-cancel"
            }
        }

        if via == "none", chord == ["cmd", "a"], let focused = cuFocusedElement(of: axApp) {
            let a = cuReadBatchAttrs(focused)
            if !a.isSecure && cuTextRoles.contains(a.role) && cuIsSettable(focused, kAXSelectedTextRangeAttribute) {
                var r = CFRange(location: 0, length: a.value.utf16.count)
                if let val = AXValueCreate(.cfRange, &r),
                   AXUIElementSetAttributeValue(focused, kAXSelectedTextRangeAttribute as CFString, val) == .success {
                    via = "ax-select-all"
                }
            }
        }

        if via == "none" {
            var flags: CGEventFlags = []
            var mainCode: CGKeyCode?
            for raw in keys {
                guard let (code, modFlag) = cuKeyCode(for: raw) else {
                    return ["ok": false, "error": "unknown_key", "detail": raw]
                }
                if !modFlag.isEmpty { flags.insert(modFlag) } else { mainCode = code }
            }
            guard let code = mainCode else { return ["ok": false, "error": "modifier_only_key"] }
            if postBackgroundKey(pid: pid, keyCode: code, flags: flags) { via = "pid-events" }
        }

        let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
        guard via != "none" else {
            return ["ok": false, "error": "background_key_failed", "elapsedMs": round(elapsedMs * 100) / 100]
        }
        return [
            "ok": true,
            "via": via,
            "app": app.localizedName ?? "",
            "windowTitle": cuFocusedWindowTitle(of: axApp),
            "elapsedMs": round(elapsedMs * 100) / 100
        ]
    }

    /// True background scroll with OS-level verification (AXVerticalScrollBar -> PageDown/Up -> pixel wheel pulses).
    func executeScroll(app: NSRunningApplication, axApp: AXUIElement, cached: CachedElement?, dx: Int, dy: Int, params: [String: Any], t0: UInt64) -> [String: Any] {
        let pid = app.processIdentifier
        let windows = cuAllWindows(of: axApp)
        let scrollBar = cuFindVerticalScrollBar(appEl: axApp, windows: windows)
        let beforeVal = scrollBar.flatMap { cuReadScrollProgress($0) }
        let wantDelta = dy != 0 ? dy : 6

        var via = "none"
        var afterVal = beforeVal

        // Strategy 1: Native AXVerticalScrollBar value update (works 100% in background on Chrome/Safari/Notes/Finder!).
        if dx == 0, let bar = scrollBar, let before = beforeVal, cuIsSettable(bar, kAXValueAttribute) {
            // Scale dy (lines, e.g. 6..12) into sensible fraction of page height (0.06..0.35), clamped to [0, 1].
            let stepFrac = max(-0.45, min(0.45, Double(wantDelta) * 0.022))
            let target = max(0.0, min(1.0, before + stepFrac))
            if abs(target - before) > 0.001,
               AXUIElementSetAttributeValue(bar, kAXValueAttribute as CFString, NSNumber(value: target)) == .success {
                usleep(45_000)
                if let after = cuReadScrollProgress(bar), abs(after - before) > 0.001 {
                    afterVal = after
                    via = "ax-scrollbar"
                }
            }
        }

        // Strategy 2: Background PageDown / PageUp via postToPid (reliably scrolls Chrome/Electron feeds!).
        if via == "none" && dx == 0 {
            let keyCode: CGKeyCode = wantDelta > 0 ? 121 : 116 // PageDown / PageUp
            let presses = max(1, min(3, Int((Double(abs(wantDelta)) / 6.0).rounded())))
            for _ in 0..<presses {
                if isAborted() { break }
                _ = postBackgroundKey(pid: pid, keyCode: keyCode, flags: [])
                usleep(35_000)
            }
            if let bar = scrollBar, let before = beforeVal {
                usleep(45_000)
                if let after = cuReadScrollProgress(bar), abs(after - before) > 0.001 {
                    afterVal = after
                    via = "pid-pagedown"
                }
            } else {
                via = "pid-pagedown"
            }
        }

        // Strategy 3: Continuous pixel-unit scroll wheel pulses via postToPid with windowID fields.
        if via == "none" {
            let pt: CGPoint = {
                if let c = cached { return CGPoint(x: c.frame.midX, y: c.frame.midY) }
                if let x = params["x"] as? Double, let y = params["y"] as? Double { return CGPoint(x: x, y: y) }
                if let win = windows.first, let f = cuReadBatchAttrs(win).frame { return CGPoint(x: f.midX, y: f.midY) }
                return CGPoint(x: 400, y: 400)
            }()
            let wid = cuWindowID(pid: pid, at: pt)
            let pulses = 5
            let pxY = Int32(-wantDelta * 14)
            let pxX = Int32(-dx * 14)
            for _ in 0..<pulses {
                if isAborted() { break }
                if let ev = CGEvent(scrollWheelEvent2Source: eventSource, units: .pixel, wheelCount: 2, wheel1: pxY, wheel2: pxX, wheel3: 0) {
                    ev.location = pt
                    ev.setIntegerValueField(.eventSourceUserData, value: cuEventTag)
                    ev.setIntegerValueField(cuScrollIsContinuousField, value: 1)
                    if let wid = wid {
                        ev.setIntegerValueField(cuWindowUnderPointerField, value: Int64(wid))
                        ev.setIntegerValueField(cuWindowThatCanHandleField, value: Int64(wid))
                    }
                    ev.postToPid(pid)
                }
                usleep(12_000)
            }
            if let bar = scrollBar {
                usleep(45_000)
                afterVal = cuReadScrollProgress(bar)
            }
            via = "pid-scroll-pixel"
        }

        let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
        var out: [String: Any] = [
            "ok": true,
            "via": via,
            "app": app.localizedName ?? "",
            "elapsedMs": round(elapsedMs * 100) / 100
        ]
        if let b = beforeVal { out["scrollBefore"] = Int((b * 100).rounded()) }
        if let a = afterVal { out["scrollAfter"] = Int((a * 100).rounded()) }
        if let b = beforeVal, let a = afterVal {
            out["moved"] = abs(a - b) > 0.001
        }
        return out
    }

    func executeOpen(target: String, activate: Bool, resolveRunning: (String) -> NSRunningApplication?, t0: UInt64) -> [String: Any] {
        guard !target.isEmpty else { return ["ok": false, "error": "empty_target"] }
        let ws = NSWorkspace.shared
        let cfg = NSWorkspace.OpenConfiguration()
        cfg.activates = activate

        let sem = DispatchSemaphore(value: 0)
        var openErr: Error?
        var isWebURL = false

        if let url = URL(string: target), let scheme = url.scheme?.lowercased(),
           ["http", "https", "mailto"].contains(scheme) {
            isWebURL = (scheme == "http" || scheme == "https")
            ws.open(url, configuration: cfg) { _, err in
                openErr = err
                sem.signal()
            }
        } else if let running = resolveRunning(target), let bundleURL = running.bundleURL {
            ws.openApplication(at: bundleURL, configuration: cfg) { _, err in
                openErr = err
                sem.signal()
            }
            lastTargetPID = running.processIdentifier
        } else if let appURL = findInstalledApp(named: target) {
            ws.openApplication(at: appURL, configuration: cfg) { app, err in
                openErr = err
                if let p = app?.processIdentifier { self.lastTargetPID = p }
                sem.signal()
            }
        } else {
            let expanded = (target as NSString).expandingTildeInPath
            var isDir: ObjCBool = false
            if FileManager.default.fileExists(atPath: expanded, isDirectory: &isDir), isDir.boolValue,
               let finder = ws.urlForApplication(withBundleIdentifier: "com.apple.finder") {
                ws.open([URL(fileURLWithPath: expanded, isDirectory: true)], withApplicationAt: finder, configuration: cfg) { _, err in
                    openErr = err
                    sem.signal()
                }
            } else {
                return ["ok": false, "error": "open_not_found", "detail": target]
            }
        }

        let timedOut = sem.wait(timeout: .now() + 4.0) == .timedOut
        // Give newly opened web pages a brief settle window so immediate observe doesn't hit blank white paint.
        if !timedOut && openErr == nil && isWebURL {
            _ = sleepInterruptible(ms: 700)
        }
        let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
        if timedOut { return ["ok": false, "error": "open_timeout", "elapsedMs": round(elapsedMs * 100) / 100] }
        if let err = openErr { return ["ok": false, "error": err.localizedDescription, "elapsedMs": round(elapsedMs * 100) / 100] }
        return ["ok": true, "via": "workspace", "target": target, "activated": activate, "elapsedMs": round(elapsedMs * 100) / 100]
    }

    // MARK: - Low-level Helpers

    private func pollAXTextSettled(_ el: AXUIElement, before: String, inserted: String) -> String? {
        let normInserted = inserted.replacingOccurrences(of: "\r\n", with: "\n")
        for delay: useconds_t in [1_000, 2_000, 4_000, 8_000, 15_000, 25_000, 40_000, 60_000] {
            if isAborted() { return nil }
            let cur = cuStringVal(cuCopyAttr(el, kAXValueAttribute))
            let normCur = cur.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\u{00A0}", with: " ")
            if normCur != before && normCur.contains(normInserted) { return cur }
            usleep(delay)
        }
        return nil
    }

    private func postBackgroundClick(pid: pid_t, point: CGPoint, windowID: CGWindowID) -> Bool {
        guard let down = CGEvent(mouseEventSource: eventSource, mouseType: .leftMouseDown, mouseCursorPosition: point, mouseButton: .left),
              let up = CGEvent(mouseEventSource: eventSource, mouseType: .leftMouseUp, mouseCursorPosition: point, mouseButton: .left) else {
            return false
        }
        for ev in [down, up] {
            ev.setIntegerValueField(.eventSourceUserData, value: cuEventTag)
            ev.setIntegerValueField(.mouseEventClickState, value: 1)
            ev.setIntegerValueField(cuWindowUnderPointerField, value: Int64(windowID))
            ev.setIntegerValueField(cuWindowThatCanHandleField, value: Int64(windowID))
        }
        down.postToPid(pid)
        usleep(12_000)
        up.postToPid(pid)
        return true
    }

    private func postBackgroundKey(pid: pid_t, keyCode: CGKeyCode, flags: CGEventFlags) -> Bool {
        guard let down = CGEvent(keyboardEventSource: eventSource, virtualKey: keyCode, keyDown: true),
              let up = CGEvent(keyboardEventSource: eventSource, virtualKey: keyCode, keyDown: false) else {
            return false
        }
        down.flags = flags
        up.flags = flags
        down.setIntegerValueField(.eventSourceUserData, value: cuEventTag)
        up.setIntegerValueField(.eventSourceUserData, value: cuEventTag)
        heldKeys.append((pid, keyCode))
        down.postToPid(pid)
        usleep(8_000)
        up.postToPid(pid)
        heldKeys.removeAll { $0.pid == pid && $0.code == keyCode }
        return true
    }

    private func postBackgroundUnicode(pid: pid_t, text: String) -> Bool {
        let units = Array(text.utf16)
        var idx = 0
        while idx < units.count {
            if isAborted() { return false }
            let end = min(units.count, idx + 16)
            let slice = Array(units[idx..<end])
            for isDown in [true, false] {
                guard let ev = CGEvent(keyboardEventSource: eventSource, virtualKey: 0, keyDown: isDown) else { return false }
                slice.withUnsafeBufferPointer {
                    ev.keyboardSetUnicodeString(stringLength: slice.count, unicodeString: $0.baseAddress)
                }
                ev.setIntegerValueField(.eventSourceUserData, value: cuEventTag)
                ev.postToPid(pid)
            }
            idx = end
            if idx < units.count { usleep(4_000) }
        }
        return true
    }

    private func findInstalledApp(named name: String) -> URL? {
        let q = name.lowercased()
        let dirs = [
            "/Applications",
            "/System/Applications",
            "/System/Applications/Utilities",
            (NSHomeDirectory() as NSString).appendingPathComponent("Applications")
        ]
        for dir in dirs {
            guard let items = try? FileManager.default.contentsOfDirectory(atPath: dir) else { continue }
            for item in items where item.hasSuffix(".app") {
                let base = String(item.dropLast(4)).lowercased()
                if base == q || base.contains(q) {
                    return URL(fileURLWithPath: (dir as NSString).appendingPathComponent(item))
                }
            }
        }
        return nil
    }
}
