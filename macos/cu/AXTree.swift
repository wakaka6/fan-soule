import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import os

// MARK: - Shared Constants & Batch AX Reader (Single Mach IPC per Node)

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
    "AXStaticText", "AXCell", "AXRow", "AXImage", "AXSlider", "AXSwitch"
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
        for s in [title, label, placeholder, help, identifier] where !s.isEmpty {
            return s
        }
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
    guard err == .success, let arr = valuesRef as? [AnyObject], arr.count >= 11 else {
        return out
    }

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
    guard AXUIElementCopyActionNames(el, &names) == .success, let arr = names as? [String] else {
        return []
    }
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
    if subrole == "AXDialog" || subrole == "AXSystemDialog" || subrole == "AXFloatingWindow" {
        return "dialog"
    }
    return nil
}

func cuCollectDialogText(_ root: AXUIElement, maxNodes: Int = 50) -> String {
    var parts: [String] = []
    var stack: [AXUIElement] = [root]
    var seen = 0
    while let node = stack.popLast(), seen < maxNodes {
        seen += 1
        let a = cuReadBatchAttrs(node)
        if a.isSecure { continue }
        if a.role == "AXStaticText" {
            let txt = !a.value.isEmpty ? a.value : a.title
            if !txt.isEmpty && parts.count < 6 {
                parts.append(String(txt.prefix(100)))
            }
        }
        if !cuTextRoles.contains(a.role) {
            stack.append(contentsOf: cuChildren(node).reversed())
        }
    }
    return String(parts.joined(separator: " ").prefix(240))
}

// MARK: - Cached Element & Manual Accessibility Tracker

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
    private let lock = OSAllocatedUnfairLock(initialState: [(pid: pid_t, attr: String)]())

    @discardableResult
    func enableIfNeeded(app: NSRunningApplication, force: Bool = false) -> Bool {
        let pid = app.processIdentifier
        let bundleId = (app.bundleIdentifier ?? "").lowercased()
        let isChromium = cuChromiumBundles.contains(bundleId)
        let isElectron: Bool = {
            guard let url = app.bundleURL else { return false }
            let fw = url.appendingPathComponent("Contents/Frameworks/Electron Framework.framework")
            return FileManager.default.fileExists(atPath: fw.path)
        }()
        if !force && !isChromium && !isElectron { return false }

        let attrsToTry: [String] = isChromium
            ? ["AXManualAccessibility", "AXEnhancedUserInterface"]
            : (force ? ["AXManualAccessibility", "AXEnhancedUserInterface"] : ["AXManualAccessibility"])

        let axApp = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(axApp, 0.08)
        var flippedAny = false

        for attr in attrsToTry {
            let already = lock.withLock { $0.contains { $0.pid == pid && $0.attr == attr } }
            if already { continue }
            let key = attr as CFString
            var cur: CFTypeRef?
            if AXUIElementCopyAttributeValue(axApp, key, &cur) == .success, let b = cur as? Bool, b {
                continue
            }
            if AXUIElementSetAttributeValue(axApp, key, kCFBooleanTrue) == .success {
                lock.withLock { $0.append((pid, attr)) }
                flippedAny = true
            }
        }
        return flippedAny
    }

    func restoreAll() {
        let entries = lock.withLock { list -> [(pid: pid_t, attr: String)] in
            let all = list
            list.removeAll()
            return all
        }
        for entry in entries {
            guard NSRunningApplication(processIdentifier: entry.pid) != nil else { continue }
            let axApp = AXUIElementCreateApplication(entry.pid)
            AXUIElementSetMessagingTimeout(axApp, 0.08)
            AXUIElementSetAttributeValue(axApp, entry.attr as CFString, kCFBooleanFalse)
        }
    }
}

// MARK: - Viewport-Filtered, WebArea & Main-Content-First AX Tree Walker

struct AXWalkOutput {
    let elements: [CachedElement]
    let pageText: String
    let scrollPct: Int?
    let truncated: Bool
    let elapsedMs: Double
}

func cuFindWebAreas(appEl: AXUIElement, in windows: [AXUIElement], maxScan: Int = 360) -> [AXUIElement] {
    var found: [AXUIElement] = []
    func addIfNew(_ el: AXUIElement) {
        if !found.contains(where: { CFEqual($0, el) }) { found.append(el) }
    }

    // O(1) hit-test on app element works in background even when covered by other windows.
    for win in windows.prefix(2) {
        guard let f = cuReadBatchAttrs(win).frame, f.width > 100, f.height > 100 else { continue }
        let probes = [
            CGPoint(x: f.midX, y: f.midY),
            CGPoint(x: f.minX + f.width * 0.45, y: f.minY + f.height * 0.55)
        ]
        for pt in probes {
            var hit: AXUIElement?
            if AXUIElementCopyElementAtPosition(appEl, Float(pt.x), Float(pt.y), &hit) == .success, let start = hit {
                var cur: AXUIElement? = start
                for _ in 0..<24 {
                    guard let n = cur else { break }
                    let role = cuStringVal(cuCopyAttr(n, kAXRoleAttribute))
                    if role == "AXWebArea" {
                        addIfNew(n)
                        break
                    }
                    if role == "AXWindow" || role == "AXApplication" { break }
                    if let p = cuCopyAttr(n, kAXParentAttribute), CFGetTypeID(p) == AXUIElementGetTypeID() {
                        cur = (p as! AXUIElement)
                    } else {
                        break
                    }
                }
            }
            if !found.isEmpty { break }
        }
        if !found.isEmpty { break }
    }
    if !found.isEmpty { return found }

    var queue: [AXUIElement] = windows
    var head = 0
    var scanned = 0
    while head < queue.count && scanned < maxScan && found.count < 2 {
        let node = queue[head]
        head += 1
        scanned += 1
        let role = cuStringVal(cuCopyAttr(node, kAXRoleAttribute))
        if role == "AXWebArea" {
            addIfNew(node)
            continue
        }
        if role == "AXToolbar" || role == "AXMenuBar" || role == "AXButton" || role == "AXStaticText" || role == "AXRadioButton" || role == "AXTab" {
            continue
        }
        let kids = cuChildren(node)
        if !kids.isEmpty { queue.append(contentsOf: kids) }
    }
    return found
}

/// Locate the primary vertical AXScrollBar of an app (preferring the scroll area enclosing AXWebArea).
func cuFindVerticalScrollBar(appEl: AXUIElement, windows: [AXUIElement]) -> AXUIElement? {
    func verticalBar(of scrollArea: AXUIElement) -> AXUIElement? {
        if let v = cuCopyAttr(scrollArea, kAXVerticalScrollBarAttribute), CFGetTypeID(v) == AXUIElementGetTypeID() {
            return (v as! AXUIElement)
        }
        for c in cuChildren(scrollArea) {
            if cuStringVal(cuCopyAttr(c, kAXRoleAttribute)) == "AXScrollBar" {
                let orient = cuStringVal(cuCopyAttr(c, kAXOrientationAttribute))
                if orient.isEmpty || orient == "AXVerticalOrientation" { return c }
            }
        }
        return nil
    }

    // 1. Walk up from AXWebArea to its parent AXScrollArea.
    let webAreas = cuFindWebAreas(appEl: appEl, in: windows)
    for wa in webAreas {
        var cur: AXUIElement? = wa
        for _ in 0..<8 {
            guard let n = cur else { break }
            let role = cuStringVal(cuCopyAttr(n, kAXRoleAttribute))
            if role == "AXScrollArea", let bar = verticalBar(of: n) {
                return bar
            }
            if let p = cuCopyAttr(n, kAXParentAttribute), CFGetTypeID(p) == AXUIElementGetTypeID() {
                cur = (p as! AXUIElement)
            } else {
                break
            }
        }
    }

    // 2. Fallback shallow BFS for the largest AXScrollArea inside the front window.
    var queue: [AXUIElement] = Array(windows.prefix(1))
    var head = 0
    var bestBar: (AXUIElement, CGFloat)?
    while head < queue.count && head < 200 {
        let n = queue[head]
        head += 1
        let role = cuStringVal(cuCopyAttr(n, kAXRoleAttribute))
        if role == "AXScrollArea", let bar = verticalBar(of: n) {
            let f = cuReadBatchAttrs(n).frame ?? .zero
            let area = f.width * f.height
            if bestBar == nil || area > bestBar!.1 {
                bestBar = (bar, area)
            }
            continue
        }
        if role == "AXToolbar" || role == "AXMenuBar" || role == "AXButton" || role == "AXStaticText" { continue }
        queue.append(contentsOf: cuChildren(n))
    }
    return bestBar?.0
}

func cuReadScrollProgress(_ bar: AXUIElement) -> Double? {
    if let n = cuCopyAttr(bar, kAXValueAttribute) as? NSNumber {
        return n.doubleValue
    }
    return nil
}

/// Find the `<main>` landmark inside an AXWebArea (if present) so timeline/article content is read before sidebars.
private func cuFindMainLandmark(in webArea: AXUIElement, maxScan: Int = 180) -> AXUIElement? {
    var queue: [AXUIElement] = cuChildren(webArea)
    var head = 0
    while head < queue.count && head < maxScan {
        let n = queue[head]
        head += 1
        let subrole = cuStringVal(cuCopyAttr(n, kAXSubroleAttribute))
        if subrole == "AXLandmarkMain" { return n }
        let role = cuStringVal(cuCopyAttr(n, kAXRoleAttribute))
        if role == "AXStaticText" || role == "AXLink" || role == "AXButton" || role == "AXImage" { continue }
        if subrole == "AXLandmarkNavigation" || subrole == "AXLandmarkBanner" || subrole == "AXLandmarkComplementary" { continue }
        queue.append(contentsOf: cuChildren(n))
    }
    return nil
}

/// O(1) Viewport Ray-Probing: probe vertical points down the visible window via AXUIElementCopyElementAtPosition
/// (works in background!) and climb to enclosing article/card containers, bypassing 500+ off-screen DOM nodes
/// above the viewport on infinite-scroll feeds like X/Twitter, YouTube, Reddit, and Slack.
private func cuProbeVisibleCards(appEl: AXUIElement, viewport: CGRect) -> [AXUIElement] {
    var cards: [AXUIElement] = []
    func addUnique(_ el: AXUIElement) {
        if !cards.contains(where: { CFEqual($0, el) }) { cards.append(el) }
    }

    let yFracs: [CGFloat] = [0.22, 0.34, 0.46, 0.58, 0.70, 0.82]
    let xPt = viewport.minX + viewport.width * 0.46

    for yf in yFracs {
        let pt = CGPoint(x: xPt, y: viewport.minY + viewport.height * yf)
        var hitRef: AXUIElement?
        guard AXUIElementCopyElementAtPosition(appEl, Float(pt.x), Float(pt.y), &hitRef) == .success,
              let hit = hitRef else { continue }

        var cur: AXUIElement? = hit
        var bestCard: AXUIElement? = nil
        var insideWeb = false

        for _ in 0..<18 {
            guard let n = cur else { break }
            let a = cuReadBatchAttrs(n)
            if a.role == "AXWebArea" {
                insideWeb = true
                break
            }
            if a.role == "AXWindow" || a.role == "AXApplication" || a.role == "AXToolbar" { break }
            if a.subrole == "AXLandmarkNavigation" || a.subrole == "AXLandmarkBanner" {
                bestCard = nil
                break
            }
            if a.role == "AXArticle" || a.subrole == "AXDocumentArticle" {
                bestCard = n
            } else if bestCard == nil, let f = a.frame, f.width >= 240, f.height >= 70, f.height <= 760 {
                if a.role == "AXGroup" || a.role == "AXCell" || a.role == "AXRow" || a.role == "AXRegion" {
                    bestCard = n
                }
            }
            if let p = cuCopyAttr(n, kAXParentAttribute), CFGetTypeID(p) == AXUIElementGetTypeID() {
                cur = (p as! AXUIElement)
            } else {
                break
            }
        }

        if insideWeb, let card = bestCard ?? hitRef {
            addUnique(card)
        }
    }
    return cards
}

func cuWalkAXElements(appEl: AXUIElement, pid: pid_t, limit: Int) -> AXWalkOutput {
    let t0 = DispatchTime.now().uptimeNanoseconds
    let budgetNs: UInt64 = 100_000_000
    let maxNodes = 3200

    let windows = cuAllWindows(of: appEl)
    let viewportFrame: CGRect? = windows.first.flatMap { cuReadBatchAttrs($0).frame }

    var transient: [(AXUIElement, String)] = []
    func addTransient(_ el: AXUIElement) {
        let a = cuReadBatchAttrs(el)
        guard let layer = cuLayerName(role: a.role, subrole: a.subrole),
              let f = a.frame, f.width > 1, f.height > 1 else { return }
        if !transient.contains(where: { CFEqual($0.0, el) }) { transient.append((el, layer)) }
    }
    for child in cuChildren(appEl) { addTransient(child) }
    for w in windows {
        addTransient(w)
        for c in cuChildren(w) { addTransient(c) }
    }

    let webAreas = cuFindWebAreas(appEl: appEl, in: windows)
    let scrollBar = cuFindVerticalScrollBar(appEl: appEl, windows: windows)
    let scrollPct: Int? = scrollBar.flatMap { cuReadScrollProgress($0) }.map { Int(($0 * 100).rounded()) }

    var webActionable: [CachedElement] = []
    var chromeActionable: [CachedElement] = []
    var passive: [CachedElement] = []
    var textChunks: [String] = []
    var textSeen = Set<String>()
    var textChars = 0
    let maxTextChars = 2800

    var seen = 0
    var truncated = false
    var nextRef = 1

    func isVisibleInViewport(_ f: CGRect?) -> Bool {
        guard let vp = viewportFrame, let f = f else { return true }
        // Require non-trivial overlap with the visible window (drops elements scrolled off-screen above/below!).
        let inter = vp.intersection(f)
        return !inter.isNull && inter.width >= 2 && inter.height >= 2
    }

    func appendReadableText(_ raw: String) {
        guard textChars < maxTextChars else { return }
        let clean = raw.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        guard clean.count >= 2 else { return }
        let snippet = clean.count > 220 ? String(clean.prefix(220)) : clean
        if textSeen.contains(snippet) { return }
        textSeen.insert(snippet)
        textChunks.append(snippet)
        textChars += snippet.count + 1
    }

    // Phase 1: Walk inside AXWebArea(s) FIRST, starting with O(1) viewport-probed visible cards so infinite-scroll
    // feeds (X/Twitter, YouTube, Reddit) ALWAYS read the exact currently visible posts even 50 screens down!
    if !webAreas.isEmpty {
        let webBudgetNs: UInt64 = 85_000_000
        let webLimit = max(40, Int(Double(limit) * 0.65))
        var wStack: [(AXUIElement, Bool)] = []
        var probedCards: [AXUIElement] = []
        if let vp = viewportFrame, vp.width > 200, vp.height > 200 {
            probedCards = cuProbeVisibleCards(appEl: appEl, viewport: vp)
        }
        var rootSet: [AXUIElement] = []
        for wa in webAreas.reversed() {
            if let mainNode = cuFindMainLandmark(in: wa) {
                wStack.append((wa, true))
                wStack.append((mainNode, true))
                rootSet.append(mainNode)
            } else {
                wStack.append((wa, true))
            }
        }
        // Push probed visible cards LAST so LIFO stack walks them FIRST!
        for card in probedCards.reversed() {
            wStack.append((card, true))
            rootSet.append(card)
        }
        let hasMainOrProbe = !rootSet.isEmpty
        var wSeen = 0
        while let (node, isRoot) = wStack.popLast() {
            wSeen += 1
            seen += 1
            if wSeen > 3000 || (wSeen % 24 == 0 && (DispatchTime.now().uptimeNanoseconds &- t0) > webBudgetNs) {
                truncated = true
                break
            }
            // Skip already-prioritized cards/<main> when later encountered as descendants of a broader container.
            if !isRoot && rootSet.contains(where: { CFEqual($0, node) }) { continue }

            let a = cuReadBatchAttrs(node)
            if a.isSecure { continue }
            if hasMainOrProbe && (a.subrole == "AXLandmarkNavigation" || a.subrole == "AXLandmarkBanner") {
                continue
            }

            // Never prune container subtrees by bounding box (virtualized React lists like X/Twitter/Discord
            // report offset wrapper frames while their child tweets sit right inside the viewport!).
            // Apply viewport filtering strictly on leaf content and actionable controls below.
            let visible = isVisibleInViewport(a.frame)
            if visible {
                if a.role == "AXStaticText" || a.role == "AXHeading" {
                    let txt = !a.value.isEmpty ? a.value : (!a.title.isEmpty ? a.title : a.label)
                    appendReadableText(txt)
                } else if a.role == "AXLink" || a.role == "AXButton" || a.role == "AXTextArea" || a.role == "AXTextField" {
                    let txt = !a.value.isEmpty ? a.value : a.primaryName
                    if txt.count >= 8 { appendReadableText(txt) }
                }

                if cuListRoles.contains(a.role), a.role != "AXStaticText", let f = a.frame, f.width >= 2, f.height >= 2 {
                    let name = a.primaryName
                    let isActionable = cuTextRoles.contains(a.role) || cuPressRoles.contains(a.role)
                    if isActionable && a.enabled && (!name.isEmpty || !a.value.isEmpty) && webActionable.count < webLimit {
                        webActionable.append(CachedElement(
                            ref: nextRef, pid: pid, element: node, role: a.reportedRole,
                            name: name, frame: f, enabled: a.enabled, dialog: "", layer: "web", value: a.value
                        ))
                        nextRef += 1
                    }
                }
            }

            if !cuTextRoles.contains(a.role) && a.role != "AXStaticText" {
                let kids = cuChildren(node)
                if !kids.isEmpty { wStack.append(contentsOf: kids.reversed().map { ($0, false) }) }
            }
        }
    }

    // Phase 2: Transient overlays (dialogs/menus/sheets) + app window chrome.
    let chromeLimit = webAreas.isEmpty ? limit : max(24, limit - webActionable.count)
    var stack: [(AXUIElement, String, String, Bool)] = windows.reversed().map { ($0, "", "", false) }
    for (node, layer) in transient.reversed() {
        let dlg = (layer == "dialog" || layer == "sheet") ? cuCollectDialogText(node) : ""
        stack.append((node, dlg, layer, true))
    }

    while let (node, dialog, layer, isRoot) = stack.popLast() {
        seen += 1
        if seen > maxNodes || (seen % 32 == 0 && (DispatchTime.now().uptimeNanoseconds &- t0) > budgetNs) {
            truncated = true
            break
        }
        if !isRoot && transient.contains(where: { CFEqual($0.0, node) }) { continue }
        if !webAreas.isEmpty && webAreas.contains(where: { CFEqual($0, node) }) { continue }

        let a = cuReadBatchAttrs(node)
        if a.isSecure { continue }

        let curLayer = cuLayerName(role: a.role, subrole: a.subrole) ?? layer
        let curDialog = (curLayer == "dialog" || curLayer == "sheet") && dialog.isEmpty
            ? cuCollectDialogText(node) : dialog

        if webAreas.isEmpty && isVisibleInViewport(a.frame) && (a.role == "AXStaticText" || a.role == "AXTextArea") {
            let txt = !a.value.isEmpty ? a.value : a.title
            appendReadableText(txt)
        }

        if cuListRoles.contains(a.role), let f = a.frame, f.width >= 2, f.height >= 2 {
            let name = a.primaryName
            let hasContent = !name.isEmpty || !a.value.isEmpty
            let isActionable = cuTextRoles.contains(a.role) || cuPressRoles.contains(a.role)
            if hasContent || isActionable {
                let item = CachedElement(
                    ref: nextRef, pid: pid, element: node, role: a.reportedRole,
                    name: name, frame: f, enabled: a.enabled, dialog: curDialog, layer: curLayer, value: a.value
                )
                nextRef += 1
                if isActionable && a.enabled {
                    chromeActionable.append(item)
                } else if passive.count < chromeLimit {
                    passive.append(item)
                }
                if chromeActionable.count >= chromeLimit {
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

    let combined = Array((webActionable + chromeActionable + passive).prefix(limit))
    let renumbered = combined.enumerated().map { idx, item in
        CachedElement(
            ref: idx + 1, pid: item.pid, element: item.element, role: item.role,
            name: item.name, frame: item.frame, enabled: item.enabled,
            dialog: item.dialog, layer: item.layer, value: item.value
        )
    }
    let elapsedMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
    return AXWalkOutput(
        elements: renumbered,
        pageText: textChunks.joined(separator: "\n"),
        scrollPct: scrollPct,
        truncated: truncated,
        elapsedMs: elapsedMs
    )
}
