import AppKit
import ApplicationServices
import Carbon
import CoreGraphics
import Foundation
import ImageIO
import ScreenCaptureKit
import UniformTypeIdentifiers

// MARK: - Fail-Closed Password Guard & On-Demand Single-Frame Capture

struct ShotResult {
    let jpeg: Data
    let width: Int
    let height: Int
    let captureMs: Double
}

func cuIsSecureInputOrFieldFocused(appEl: AXUIElement) -> Bool {
    if IsSecureEventInputEnabled() { return true }
    if let focused = cuFocusedElement(of: appEl) {
        if cuReadBatchAttrs(focused).isSecure { return true }
    }
    return false
}

/// Captures a single JPEG frame on demand via macOS 14.2+ SCScreenshotManager.
/// Prefers desktopIndependentWindow so background windows are captured cleanly even when covered.
func cuCaptureSingleFrameJPEG(pid: pid_t, maxEdge: Int = 1280, quality: Double = 0.68, completion: @escaping (Result<ShotResult, Error>) -> Void) {
    let t0 = DispatchTime.now().uptimeNanoseconds
    guard CGPreflightScreenCaptureAccess() else {
        completion(.failure(NSError(domain: "FanSouleCU", code: 1, userInfo: [NSLocalizedDescriptionKey: "screen_capture_permission_denied"])))
        return
    }

    var ownWindowIDs = Set<CGWindowID>()
    if Thread.isMainThread {
        for w in NSApp.windows where w.windowNumber > 0 { ownWindowIDs.insert(CGWindowID(w.windowNumber)) }
    } else {
        DispatchQueue.main.sync {
            for w in NSApp.windows where w.windowNumber > 0 { ownWindowIDs.insert(CGWindowID(w.windowNumber)) }
        }
    }

    Task {
        do {
            let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
            let targetWin = content.windows.first(where: {
                $0.owningApplication?.processID == pid && $0.windowLayer == 0 && $0.frame.width >= 120 && $0.frame.height >= 80
            })
            let filter: SCContentFilter
            let srcW: Double
            let srcH: Double

            if let win = targetWin {
                filter = SCContentFilter(desktopIndependentWindow: win)
                let mid = CGPoint(x: win.frame.midX, y: win.frame.midY)
                let scale = max(1.0, NSScreen.screens.first(where: { $0.frame.contains(mid) })?.backingScaleFactor ?? 2.0)
                srcW = Double(win.frame.width) * scale
                srcH = Double(win.frame.height) * scale
            } else {
                guard let display = content.displays.first(where: { $0.displayID == CGMainDisplayID() }) ?? content.displays.first else {
                    completion(.failure(NSError(domain: "FanSouleCU", code: 2, userInfo: [NSLocalizedDescriptionKey: "no_display"])))
                    return
                }
                let excluded = content.windows.filter { ownWindowIDs.contains($0.windowID) }
                filter = SCContentFilter(display: display, excludingWindows: excluded)
                let scale = max(1.0, NSScreen.screens.first(where: { ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID) == display.displayID })?.backingScaleFactor ?? 2.0)
                srcW = Double(display.width) * scale
                srcH = Double(display.height) * scale
            }

            let cfg = SCStreamConfiguration()
            let longEdge = max(srcW, srcH)
            let ratio = longEdge > Double(maxEdge) ? Double(maxEdge) / longEdge : 1.0
            cfg.width = max(1, Int((srcW * ratio).rounded()))
            cfg.height = max(1, Int((srcH * ratio).rounded()))
            cfg.showsCursor = false

            let cgImg = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: cfg)
            let jpegData = NSMutableData()
            guard let dest = CGImageDestinationCreateWithData(jpegData, UTType.jpeg.identifier as CFString, 1, nil) else {
                completion(.failure(NSError(domain: "FanSouleCU", code: 3, userInfo: [NSLocalizedDescriptionKey: "jpeg_encode_failed"])))
                return
            }
            CGImageDestinationAddImage(dest, cgImg, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
            guard CGImageDestinationFinalize(dest) else {
                completion(.failure(NSError(domain: "FanSouleCU", code: 4, userInfo: [NSLocalizedDescriptionKey: "jpeg_finalize_failed"])))
                return
            }
            let captureMs = Double(DispatchTime.now().uptimeNanoseconds &- t0) / 1_000_000.0
            completion(.success(ShotResult(jpeg: jpegData as Data, width: cgImg.width, height: cgImg.height, captureMs: captureMs)))
        } catch {
            completion(.failure(error))
        }
    }
}
