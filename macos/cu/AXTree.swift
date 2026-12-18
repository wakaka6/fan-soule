import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import os

// MARK: - Constants & Single-IPC Batch AX Reader

let cuEventTag: Int64 = 0x4653_4355_0000_0000 | Int64(ProcessInfo.processInfo.processIdentifier)

let cuBlockedBundles: Set<String> = [
    "com.apple.securityagent",
    "com.apple.localauthentication.uiagent",
    "com.apple.coreservices.uiagent",
    "com.apple.coreservicesuiagent",
    "com.apple.usernotificationcenter"
]

let cuChromiumBundles: Set<String> = [
    "com.google.chrome",
    "com.google.chrome.canary",
    "com.brave.browser",
    "com.microsoft.edgemac",
    "company.thebrowser.browser",
    "com.vivaldi.vivaldi",
    "com.operasoftware.opera",
    "com.operasoftware.operagx",
    "org.chromium.chromium"
]

let cuTextRoles: Set<String> = [
    "AXTextField", "AXTextArea", "AXSearchField", "AXComboBox"
]

let cuPressRoles: Set<String> = [
    "AXButton", "AXCheckBox", "AXRadioButton", "AXMenuItem", "AXMenuButton",
    "AXPopUpButton", "AXLink", "AXDisclosureTriangle", "AXMenuBarItem", "AXTab"
]

let cuListRoles: Set<String> = cuTextRoles.union(cuPressRoles).union([
    "AXStaticText", "AXCell", "AXRow", "AXSlider", "AXSwitch"
])

struct AXAttrs {
    var role: String = ""
    var subrole: String = ""
    var title: String = ""
    var label: String = ""
    var placeholder: String = ""
    var value: String = ""
    var help: String = ""
    var identifier: String = ""
    var enabled: Bool = true
    var frame: CGRect? = nil

    var isSecure: Bool {
        role == "AXSecureTextField" || subrole == "AXSecureTextField"
    }

    var reportedRole: String {
        if isSecure { return "AXSecureTextField" }
        if role == "AXTextField" && subrole == "AXSearchField" { return "AXSearchField" }
        return role
    }

    var primaryName: String {
        for s in [title, label, placeholder, help, identifier] where !s.isEmpty { return s }
        return ""
    }
}

private let cuBatchAttrNames: CFArray = [
    kAXRoleAttribute,
    kAXSubroleAttribute,
    kAXTitleAttribute,
    kAXDescriptionAttribute,
    "AXPlaceholderValue",
    kAXValueAttribute,
    kAXHelpAttribute,
    kAXIdentifierAttribute,
    kAXEnabledAttribute,
    kAXPositionAttribute,
    kAXSizeAttribute
] as CFArray

func cuStringVal(_ raw: AnyObject?) -> String {
    guard let raw = raw else { return "" }
    if let s = raw as? String { return s }
    if let n = raw as? NSNumber { return n.stringValue }
    return ""
}

func cuReadBatchAttrs(_ element: AXUIElement) -> AXAttrs {
    var out = AXAttrs()
    var valuesRef: CFArray?
    let err = AXUIElementCopyMultipleAttributeValues(element, cuBatchAttrNames, [], &valuesRef)
    guard err == .success, let arr = valuesRef as? [AnyObject], arr.count >= 11 else { return out }

    func valid(_ idx: Int) -> AnyObject? {
        let v = arr[idx]
        if CFGetTypeID(v) == AXValueGetTypeID() {
            var axErr = AXError.success
            if AXValueGetType(v as! AXValue) == .axError && AXValueGetValue(v as! AXValue, .axError, &axErr) {
                return nil
            }
        }
        return v
    }

    out.role = cuStringVal(valid(0))
    out.subrole = cuStringVal(valid(1))
    if out.isSecure { return out }
    out.title = cuStringVal(valid(2))
    out.label = cuStringVal(valid(3))
    out.placeholder = cuStringVal(valid(4))
    let rawVal = cuStringVal(valid(5))
    out.value = rawVal.count > 160 ? String(rawVal.prefix(160)) : rawVal
    out.help = cuStringVal(valid(6))
    out.identifier = cuStringVal(valid(7))
    if let en = valid(8) as? Bool { out.enabled = en }
    if let posObj = valid(9), let sizeObj = valid(10),
       CFGetTypeID(posObj) == AXValueGetTypeID(), CFGetTypeID(sizeObj) == AXValueGetTypeID() {
        var pt = CGPoint.zero
        var sz = CGSize.zero
        if AXValueGetValue(posObj as! AXValue, .cgPoint, &pt),
           AXValueGetValue(sizeObj as! AXValue, .cgSize, &sz),
           pt.x.isFinite, pt.y.isFinite, sz.width.isFinite, sz.height.isFinite {
            out.frame = CGRect(origin: pt, size: sz)
        }
    }
    return out
}

func cuCopyAttr(_ el: AXUIElement, _ name: String) -> CFTypeRef? {
    var val: CFTypeRef?
    return AXUIElementCopyAttributeValue(el, name as CFString, &val) == .success ? val : nil
}

func cuChildren(_ el: AXUIElement) -> [AXUIElement] {
    (cuCopyAttr(el, kAXChildrenAttribute) as? [AXUIElement]) ?? []
}

func cuActions(_ el: AXUIElement) -> [String] {
    var names: CFArray?
    guard AXUIElementCopyActionNames(el, &names) == .success, let arr = names as? [String] else { return [] }
    return arr
}

func cuIsSettable(_ el: AXUIElement, _ name: String) -> Bool {
    var ok = DarwinBoolean(false)
    return AXUIElementIsAttributeSettable(el, name as CFString, &ok) == .success && ok.boolValue
}

func cuFocusedElement(of appEl: AXUIElement) -> AXUIElement? {
    guard let v = cuCopyAttr(appEl, kAXFocusedUIElementAttribute),
          CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
    return (v as! AXUIElement)
}

func cuAllWindows(of appEl: AXUIElement) -> [AXUIElement] {
    var out = (cuCopyAttr(appEl, kAXWindowsAttribute) as? [AXUIElement]) ?? []
    for k in [kAXMainWindowAttribute, kAXFocusedWindowAttribute] {
        if let v = cuCopyAttr(appEl, k), CFGetTypeID(v) == AXUIElementGetTypeID() {
            let w = v as! AXUIElement
            if !out.contains(where: { CFEqual($0, w) }) { out.append(w) }
        }
    }
    return out
}

func cuFocusedWindowTitle(of appEl: AXUIElement) -> String {
    if let win = cuCopyAttr(appEl, kAXFocusedWindowAttribute) ?? cuCopyAttr(appEl, kAXMainWindowAttribute),
       CFGetTypeID(win) == AXUIElementGetTypeID() {
        return cuStringVal(cuCopyAttr(win as! AXUIElement, kAXTitleAttribute))
    }
    return ""
}

func cuLayerName(role: String, subrole: String) -> String? {
    if role == "AXMenu" { return "menu" }
    if role == "AXPopover" { return "popover" }
    if role == "AXSheet" { return "sheet" }
    if subrole == "AXDialog" || subrole == "AXSystemDialog" || subrole == "AXFloatingWindow" { return "dialog" }
    return nil
}

private func cuCollectDialogText(_ root: AXUIElement, maxNodes: Int = 40) -> String {
    var parts: [String] = []
    var stack: [AXUIElement] = [root]
    var seen = 0
    while let node = stack.popLast(), seen < maxNodes {
        seen += 1
        let a = cuReadBatchAttrs(node)
        if a.isSecure { continue }
        if a.role == "AXStaticText" {
            let txt = !a.value.isEmpty ? a.value : a.title
            if !txt.isEmpty && parts.count < 6 { parts.append(String(txt.prefix(100))) }
        }
        if !cuTextRoles.contains(a.role) { stack.append(contentsOf: cuChildren(node).reversed()) }
    }
    return String(parts.joined(separator: " ").prefix(240))
}

// MARK: - Cached Element & Manual Accessibility

struct CachedElement {
    let ref: Int
    let pid: pid_t
    let element: AXUIElement
    let role: String
    let name: String
    let frame: CGRect
    let enabled: Bool
    let dialog: String
    let layer: String
    let value: String

    func toDict() -> [String: Any] {
        var d: [String: Any] = [
            "ref": ref,
            "role": role,
            "enabled": enabled,
            "frame": [Int(frame.origin.x.rounded()), Int(frame.origin.y.rounded()), Int(frame.size.width.rounded()), Int(frame.size.height.rounded())]
        ]
        if !name.isEmpty { d["name"] = String(name.prefix(120)) }
        if !value.isEmpty { d["value"] = String(value.prefix(120)) }
        if !dialog.isEmpty { d["dialog"] = dialog }
        if !layer.isEmpty { d["layer"] = layer }
        return d
    }
}

final class ManualAXTracker {
    private let lock = OSAllocatedUnfairLock(initialState: Set<pid_t>())

    func enableIfNeeded(app: NSRunningApplication) {
        let pid = app.processIdentifier
        let bundleId = (app.bundleIdentifier ?? "").lowercased()
        let isChromium = cuChromiumBundles.contains(bundleId)
        let isElectron: Bool = {
            guard let url = app.bundleURL else { return false }
            return FileManager.default.fileExists(atPath: url.appendingPathComponent("Contents/Frameworks/Electron Framework.framework").path)
        }()
        guard isChromium || isElectron else { return }
        if lock.withLock({ $0.contains(pid) }) { return }

        let axApp = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(axApp, 0.08)
        let key = "AXManualAccessibility" as CFString
        var cur: CFTypeRef?
        if AXUIElementCopyAttributeValue(axApp, key, &cur) == .success, let b = cur as? Bool, b { return }
        if AXUIElementSetAttributeValue(axApp, key, kCFBooleanTrue) == .success {
            lock.withLock { _ = $0.insert(pid) }
        }
    }

    func restoreAll() {
        let pids = lock.withLock { s -> [pid_t] in let all = Array(s); s.removeAll(); return all }
        let key = "AXManualAccessibility" as CFString
        for pid in pids where NSRunningApplication(processIdentifier: pid) != nil {
            let axApp = AXUIElementCreateApplication(pid)
            AXUIElementSetMessagingTimeout(axApp, 0.08)
            AXUIElementSetAttributeValue(axApp, key, kCFBooleanFalse)
        }
    }
}

// MARK: - Single Flat AX Tree Walker (Native Controls First, Transient Overlays Prioritized)

struct AXWalkOutput {
    let elements: [CachedElement]
    let truncated: Bool
    let elapsedMs: Double
}

func cuWalkAXElements(appEl: AXUIElement, pid: pid_t, limit: Int) -> AXWalkOutput {
    let t0 = DispatchTime.now().uptimeNanoseconds
    let budgetNs: UInt64 = 45_000_000
    let maxNodes = 1200

    let windows = cuAllWindows(of: appEl)
    var transient: [(AXUIElement, String)] = []
    func addTransient(_ el: AXUIElement) {
        let a = cuReadBatchAttrs(el)
        guard let layer = cuLayerName(role: a.role, subrole: a.subrole),
              let f = a.frame, f.width > 1, f.height > 1 else { return }
        if !transient.contains(where: { CFEqual($0.0, el) }) { transient.append((el, layer)) }
    }
    for c in cuChildren(appEl) { addTransient(c) }
    for w in windows {
        addTransient(w)
        for c in cuChildren(w) { addTransient(c) }
    }

    var stack: [(AXUIElement, String, String, Bool)] = windows.reversed().map { ($0, "", "", false) }
    for (node, layer) in transient.reversed() {
        let dlg = (layer == "dialog" || layer == "sheet") ? cuCollectDialogText(node) : ""
        stack.append((node, dlg, layer, true))
    }

    var actionable: [CachedElement] = []
    var passive: [CachedElement] = []
    var seen = 0
    var truncated = false
    var nextRef = 1

    while let (node, dialog, layer, isRoot) = stack.popLast() {
        seen += 1
        if seen > maxNodes || (seen % 32 == 0 && (DispatchTime.now().uptimeNanoseconds &- t0) > budgetNs) {
            truncated = true
            break
        }
        if !isRoot && transient.contains(where: { CFEqual($0.0, node) }) { continue }

        let a = cuReadBatchAttrs(node)
        if a.isSecure { continue }

        let curLayer = cuLayerName(role: a.role, subrole: a.subrole) ?? layer
        let curDialog = (curLayer == "dialog" || curLayer == "sheet") && dialog.isEmpty
            ? cuCollectDialogText(node) : dialog

        if cuListRoles.contains(a.role), let f = a.frame, f.width >= 2, f.height >= 2 {
            let name = a.primaryName
            let isActionable = cuTextRoles.contains(a.role) || cuPressRoles.contains(a.role)
            if !name.isEmpty || !a.value.isEmpty || isActionable {
                let item = CachedElement(
                    ref: nextRef, pid: pid, element: node, role: a.reportedRole,
                    name: name, frame: f, enabled: a.enabled, dialog: curDialog, layer: curLayer, value: a.value
                )
                nextRef += 1
                if isActionable && a.enabled {
                    actionable.append(item)
                } else if passive.count < limit {
                    passive.append(item)
                }
                if actionable.count >= limit {
                    truncated = true
                    break
                }
            }
        }

        if !cuTextRoles.contains(a.role) && !cuPressRoles.contains(a.role) {
            let kids = cuChildren(node)
            if !kids.isEmpty {
                stack.append(contentsOf: kids.reversed().map { ($0, curDialog, curLayer, false) })
            }
        }
    }

    let combined = Array((actionable + passive).prefix(limit))
    let renumbered = combined.enumerated().map { idx, item in
        CachedElement(
            ref: idx + 1, pid: item.pid, element: item.element, role: item.role,
            name: item.name, frame: item.frame, enabled: item.enabled,
            dialog: item.dialog, layer: item.layer, value: item.value
        )
    }
    let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
    return AXWalkOutput(elements: renumbered, truncated: truncated, elapsedMs: elapsedMs)
}
