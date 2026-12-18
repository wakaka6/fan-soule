import Cocoa
import WebKit
import CoreGraphics
import ApplicationServices
import Carbon
import CoreAudio
import AudioToolbox
import Accelerate
import IOKit
import IOKit.hid

final class WindowDragStripView: NSView {
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            window?.performZoom(nil)
        } else {
            window?.performDrag(with: event)
        }
    }
}

struct PhysicalSensorSnapshot {
    var lidAngle: Double? = nil       // degrees 0...180 (nil if no lid sensor)
    var brightness: Double? = nil     // 0.0...1.0 (nil if unavailable)
    var thermalState: String = "nominal" // nominal | fair | serious | critical
    var batteryTempC: Double? = nil   // Celsius
    var isDimAmbient: Bool = false
    var isOverheating: Bool = false
}

final class PhysicalSensorHub {
    typealias BrightnessFn = @convention(c) (CGDirectDisplayID, UnsafeMutablePointer<Float>) -> Int32

    private var hidManager: IOHIDManager? = nil
    private var lidDevice: IOHIDDevice? = nil
    private var brightnessFn: BrightnessFn? = nil
    private var fastTimer: Timer? = nil
    private var slowTimer: Timer? = nil
    private var enabled: Bool = true

    private(set) var snapshot = PhysicalSensorSnapshot()
    private var lastLidAngle: Double? = nil
    private var lidHistory: [(t: TimeInterval, angle: Double)] = []
    private var brightnessHistory: [(t: TimeInterval, val: Double)] = []
    private var lastThermalHot: Bool = false
    private var lastDimState: Bool = false

    private var lastLidCloseEventAt: TimeInterval = 0
    private var lastLidOpenEventAt: TimeInterval = 0
    private var lastBrightFlashAt: TimeInterval = 0
    private var lastDimEventAt: TimeInterval = 0
    private var lastHotEventAt: TimeInterval = 0
    private var lastCoolEventAt: TimeInterval = 0

    var onSnapshot: ((PhysicalSensorSnapshot) -> Void)?
    var onEvent: ((String, [String: Any]) -> Void)?

    init() {
        loadDisplayServices()
        setupLidAngleHID()
    }

    deinit {
        stop()
    }

    func setEnabled(_ flag: Bool) {
        enabled = flag
        if flag {
            start()
        } else {
            stopTimers()
        }
    }

    func start() {
        guard enabled else { return }
        stopTimers()
        sampleSlowSensors()
        sampleLidAngle()
        onSnapshot?(snapshot)

        // 5 Hz ultra-light lid angle polling (only runs actual HID call if lidDevice is present)
        fastTimer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
            self?.sampleLidAngle()
        }
        // 0.8 Hz thermal / battery temperature / display brightness polling
        slowTimer = Timer.scheduledTimer(withTimeInterval: 1.25, repeats: true) { [weak self] _ in
            self?.sampleSlowSensors()
        }
    }

    func stop() {
        stopTimers()
        if let mgr = hidManager {
            IOHIDManagerClose(mgr, IOOptionBits(kIOHIDOptionsTypeNone))
            hidManager = nil
        }
        lidDevice = nil
    }

    private func stopTimers() {
        fastTimer?.invalidate()
        fastTimer = nil
        slowTimer?.invalidate()
        slowTimer = nil
    }

    private func loadDisplayServices() {
        let path = "/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices"
        guard let handle = dlopen(path, RTLD_LAZY),
              let sym = dlsym(handle, "DisplayServicesGetBrightness") else {
            return
        }
        brightnessFn = unsafeBitCast(sym, to: BrightnessFn.self)
    }

    private func setupLidAngleHID() {
        let mgr = IOHIDManagerCreate(kCFAllocatorDefault, IOOptionBits(kIOHIDOptionsTypeNone))
        let match: [String: Any] = [
            kIOHIDDeviceUsagePageKey as String: 0x0020,
            kIOHIDDeviceUsageKey as String: 0x008A
        ]
        IOHIDManagerSetDeviceMatching(mgr, match as CFDictionary)
        let openRet = IOHIDManagerOpen(mgr, IOOptionBits(kIOHIDOptionsTypeNone))
        guard openRet == kIOReturnSuccess else {
            return
        }
        hidManager = mgr
        if let set = IOHIDManagerCopyDevices(mgr) as? Set<IOHIDDevice> {
            for dev in set {
                var probe: [UInt8] = [1, 0, 0]
                var len: CFIndex = probe.count
                if IOHIDDeviceGetReport(dev, kIOHIDReportTypeFeature, 1, &probe, &len) == kIOReturnSuccess, len >= 3 {
                    lidDevice = dev
                    break
                }
            }
        }
    }

    private func readLidAngleOnce() -> Double? {
        guard let dev = lidDevice else { return nil }
        var buf: [UInt8] = [1, 0, 0]
        var len: CFIndex = buf.count
        let kr = IOHIDDeviceGetReport(dev, kIOHIDReportTypeFeature, 1, &buf, &len)
        guard kr == kIOReturnSuccess, len >= 3 else { return nil }
        let raw = Int(UInt16(buf[1]) | (UInt16(buf[2]) << 8))
        guard raw >= 0 && raw <= 185 else { return nil }
        return Double(raw)
    }

    private func sampleLidAngle() {
        guard enabled, let angle = readLidAngleOnce() else { return }
        let now = CACurrentMediaTime()
        let prev = lastLidAngle
        lastLidAngle = angle

        let changed = (snapshot.lidAngle == nil) || abs((snapshot.lidAngle ?? 0) - angle) >= 1.0
        snapshot.lidAngle = angle

        lidHistory.append((now, angle))
        lidHistory.removeAll { now - $0.t > 1.4 }

        if let prevVal = prev, let oldest = lidHistory.first {
            let delta = angle - oldest.angle
            // Gently lowering lid below 74° -> peeking & clinging reaction
            if angle <= 74 && (prevVal > 74 || delta <= -16) && now - lastLidCloseEventAt > 25 {
                lastLidCloseEventAt = now
                onEvent?("sensor_lid_closing", ["angle": Int(round(angle))])
            }
            // Rapidly flipping lid open -> startled welcome reaction
            if delta >= 18 && angle >= 85 && now - lastLidOpenEventAt > 18 {
                lastLidOpenEventAt = now
                onEvent?("sensor_lid_opened", ["angle": Int(round(angle))])
            }
        }

        if changed {
            onSnapshot?(snapshot)
        }
    }

    private func readDisplayBrightness() -> Double? {
        guard let fn = brightnessFn else { return nil }
        // Prefer built-in display if present, otherwise main display
        var displayCount: UInt32 = 0
        var displays = [CGDirectDisplayID](repeating: 0, count: 8)
        if CGGetOnlineDisplayList(8, &displays, &displayCount) == .success {
            for i in 0..<Int(displayCount) {
                let d = displays[i]
                if CGDisplayIsBuiltin(d) != 0 {
                    var b: Float = 0
                    if fn(d, &b) == 0 && b.isFinite && b >= 0 && b <= 1.0 {
                        return Double(b)
                    }
                }
            }
        }
        var b: Float = 0
        if fn(CGMainDisplayID(), &b) == 0 && b.isFinite && b >= 0 && b <= 1.0 {
            return Double(b)
        }
        return nil
    }

    private func readBatteryTempC() -> Double? {
        let service = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleSmartBattery"))
        guard service != 0 else { return nil }
        defer { IOObjectRelease(service) }
        guard let cfVal = IORegistryEntryCreateCFProperty(service, "Temperature" as CFString, kCFAllocatorDefault, 0)?.takeRetainedValue(),
              let raw = cfVal as? NSNumber else {
            return nil
        }
        let v = raw.doubleValue
        let c: Double
        if v > 2000 && v < 4000 {
            // AppleSmartBattery standard unit is 0.1 Kelvin (3000 = 26.85°C)
            c = (v / 10.0) - 273.15
        } else if v >= 20000 {
            c = (v / 100.0) - 273.15
        } else {
            c = v / 100.0
        }
        guard c > 5 && c < 85 else { return nil }
        return round(c * 10) / 10
    }

    private func thermalStateString(_ st: ProcessInfo.ThermalState) -> String {
        switch st {
        case .nominal: return "nominal"
        case .fair: return "fair"
        case .serious: return "serious"
        case .critical: return "critical"
        @unknown default: return "nominal"
        }
    }

    private func sampleSlowSensors() {
        guard enabled else { return }
        let now = CACurrentMediaTime()
        var dirty = false

        // 1. Display Brightness
        if let br = readDisplayBrightness() {
            let rounded = round(br * 100) / 100
            if snapshot.brightness == nil || abs((snapshot.brightness ?? 0) - rounded) >= 0.02 {
                snapshot.brightness = rounded
                dirty = true
            }
            brightnessHistory.append((now, rounded))
            brightnessHistory.removeAll { now - $0.t > 4.5 }

            let isDim = rounded <= 0.22
            if isDim != snapshot.isDimAmbient {
                snapshot.isDimAmbient = isDim
                dirty = true
            }
            if isDim && !lastDimState && (brightnessHistory.first?.val ?? 0) >= 0.38 && now - lastDimEventAt > 180 {
                lastDimEventAt = now
                onEvent?("sensor_dim_ambient", ["brightnessPct": Int(round(rounded * 100))])
            }
            lastDimState = isDim

            if let oldest = brightnessHistory.first,
               rounded >= 0.88 && (rounded - oldest.val) >= 0.28 && now - lastBrightFlashAt > 120 {
                lastBrightFlashAt = now
                onEvent?("sensor_bright_flash", ["brightnessPct": Int(round(rounded * 100))])
            }
        }

        // 2. Thermal State & Battery Temp
        let th = thermalStateString(ProcessInfo.processInfo.thermalState)
        if th != snapshot.thermalState {
            snapshot.thermalState = th
            dirty = true
        }
        let tempC = readBatteryTempC()
        if tempC != snapshot.batteryTempC {
            snapshot.batteryTempC = tempC
            dirty = true
        }

        let isHot = (th == "serious" || th == "critical") || ((tempC ?? 0) >= 40.5)
        if isHot != snapshot.isOverheating {
            snapshot.isOverheating = isHot
            dirty = true
        }
        if isHot && !lastThermalHot && now - lastHotEventAt > 300 {
            lastHotEventAt = now
            var payload: [String: Any] = ["thermalState": th]
            if let tc = tempC { payload["tempC"] = tc }
            onEvent?("sensor_overheat", payload)
        } else if !isHot && lastThermalHot && th == "nominal" && (tempC == nil || tempC! <= 36.5) && now - lastCoolEventAt > 180 {
            lastCoolEventAt = now
            var payload: [String: Any] = ["thermalState": th]
            if let tc = tempC { payload["tempC"] = tc }
            onEvent?("sensor_cooled", payload)
        }
        lastThermalHot = isHot

        if dirty {
            onSnapshot?(snapshot)
        }
    }
}

@available(macOS 14.2, *)
final class SystemAudioMeter {
    private var tapID: AudioObjectID = AudioObjectID(kAudioObjectUnknown)
    private var aggregateID: AudioObjectID = AudioObjectID(kAudioObjectUnknown)
    private var ioProcID: AudioDeviceIOProcID? = nil
    private var isRunning = false
    // (level, smoothBass, beatPulse, beatPhase, bpm, confidence, b0, b1, b2)
    private let onReading: (Double, Double, Double, Double, Double, Double, Double, Double, Double) -> Void
    private let onStatus: (String) -> Void
    private var reportedLive = false

    // Pre-allocated Accelerate vDSP 512-pt Real FFT & BTrack-style Comb-Filter Beat Tracker (zero heap alloc on IO thread!)
    private let fftSize = 512
    private let halfN = 256
    private let log2n: vDSP_Length = 9
    private var fftSetup: FFTSetup?
    private var sampleRate: Double = 48000.0
    private var hannWindow: [Float]
    private var sampleAcc: [Float]
    private var sampleAccCount: Int = 0
    private var windowed: [Float]
    private var realBuf: [Float]
    private var imagBuf: [Float]
    private var magBuf: [Float]
    private var prevLogMag: [Float]

    // 4.5-second Onset Detection Function (ODF) ring buffer (~93.75 Hz @ 48kHz / 512 hop)
    private let odfLen = 420
    private var odfRing: [Float]
    private var odfIdx: Int = 0
    private var odfFilled: Int = 0
    private var odfSinceTempo: Int = 0
    private var odfScratch: [Float]

    // Real-time tempo, predictive beat phase & Wallpaper-Engine low-pass envelopes
    private var peakEnv: Float = 0.06
    private var smoothLevel: Float = 0
    private var smoothBass: Float = 0
    private var smoothMid: Float = 0
    private var smoothHigh: Float = 0
    private var odfMean: Float = 0.06
    private var odfVar: Float = 0.01
    private var prevOdf: Float = 0
    private var prevPrevOdf: Float = 0

    private var beatPeriodSec: Double = 0.50 // 120 BPM default until autocorrelation locks
    private var beatConfidence: Double = 0.0
    private var beatPhase: Double = 0.0
    private var pendingBeat: Float = 0
    private var lastOnsetTime: TimeInterval = 0
    private var lastEmitTime: TimeInterval = 0
    private var silenceFrames: Int = 0

    init(
        onReading: @escaping (Double, Double, Double, Double, Double, Double, Double, Double, Double) -> Void,
        onStatus: @escaping (String) -> Void = { _ in }
    ) {
        self.onReading = onReading
        self.onStatus = onStatus
        self.fftSetup = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2))
        self.hannWindow = [Float](repeating: 0, count: fftSize)
        vDSP_hann_window(&self.hannWindow, vDSP_Length(fftSize), Int32(vDSP_HANN_NORM))
        self.sampleAcc = [Float](repeating: 0, count: fftSize)
        self.windowed = [Float](repeating: 0, count: fftSize)
        self.realBuf = [Float](repeating: 0, count: halfN)
        self.imagBuf = [Float](repeating: 0, count: halfN)
        self.magBuf = [Float](repeating: 0, count: halfN)
        self.prevLogMag = [Float](repeating: 0, count: halfN)
        self.odfRing = [Float](repeating: 0, count: odfLen)
        self.odfScratch = [Float](repeating: 0, count: odfLen)
    }

    private func resetDspState() {
        sampleAccCount = 0
        odfIdx = 0
        odfFilled = 0
        odfSinceTempo = 0
        peakEnv = 0.06
        smoothLevel = 0
        smoothBass = 0
        smoothMid = 0
        smoothHigh = 0
        odfMean = 0.06
        odfVar = 0.01
        prevOdf = 0
        prevPrevOdf = 0
        beatPeriodSec = 0.50
        beatConfidence = 0.0
        beatPhase = 0.0
        pendingBeat = 0
        silenceFrames = 0
        for i in 0..<halfN { prevLogMag[i] = 0 }
        for i in 0..<odfLen { odfRing[i] = 0 }
    }

    private func queryDeviceSampleRate(_ deviceID: AudioObjectID) -> Double {
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyNominalSampleRate,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var sr: Float64 = 48000.0
        var size = UInt32(MemoryLayout<Float64>.size)
        if AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, &sr) == noErr, sr >= 16000, sr <= 192000 {
            return sr
        }
        return 48000.0
    }

    func start() {
        guard !isRunning else { return }
        reportedLive = false
        resetDspState()

        let tapDesc = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
        tapDesc.name = "FanSouleMusicMeterTap"
        tapDesc.isPrivate = true
        tapDesc.muteBehavior = .unmuted

        var createdTap = AudioObjectID(kAudioObjectUnknown)
        let tapErr = AudioHardwareCreateProcessTap(tapDesc, &createdTap)
        guard tapErr == noErr, createdTap != AudioObjectID(kAudioObjectUnknown) else {
            DispatchQueue.main.async { self.onStatus("denied") }
            return
        }
        tapID = createdTap

        let aggUID = "dev.wkk.fan-soule.audiometer.\(UUID().uuidString)"
        let tapEntry: [String: Any] = [
            kAudioSubTapUIDKey: tapDesc.uuid.uuidString,
            kAudioSubTapDriftCompensationKey: true
        ]
        let aggDesc: [String: Any] = [
            kAudioAggregateDeviceNameKey: "FanSoule Audio Meter",
            kAudioAggregateDeviceUIDKey: aggUID,
            kAudioAggregateDeviceIsPrivateKey: true,
            kAudioAggregateDeviceTapAutoStartKey: true,
            kAudioAggregateDeviceTapListKey: [tapEntry]
        ]

        var createdAgg = AudioObjectID(kAudioObjectUnknown)
        let aggErr = AudioHardwareCreateAggregateDevice(aggDesc as CFDictionary, &createdAgg)
        guard aggErr == noErr, createdAgg != AudioObjectID(kAudioObjectUnknown) else {
            AudioHardwareDestroyProcessTap(tapID)
            tapID = AudioObjectID(kAudioObjectUnknown)
            return
        }
        aggregateID = createdAgg
        sampleRate = queryDeviceSampleRate(aggregateID)

        var createdProc: AudioDeviceIOProcID? = nil
        let procErr = AudioDeviceCreateIOProcIDWithBlock(&createdProc, aggregateID, nil) { [weak self] _, inInputData, _, _, _ in
            self?.processInput(inInputData)
        }
        guard procErr == noErr, let proc = createdProc else {
            stop()
            return
        }
        ioProcID = proc

        let startErr = AudioDeviceStart(aggregateID, proc)
        guard startErr == noErr else {
            DispatchQueue.main.async { self.onStatus("denied") }
            stop()
            return
        }
        isRunning = true
        DispatchQueue.main.async { self.onStatus("ready") }
    }

    func stop() {
        isRunning = false
        if aggregateID != AudioObjectID(kAudioObjectUnknown) {
            if let proc = ioProcID {
                AudioDeviceStop(aggregateID, proc)
                AudioDeviceDestroyIOProcID(aggregateID, proc)
                ioProcID = nil
            }
            AudioHardwareDestroyAggregateDevice(aggregateID)
            aggregateID = AudioObjectID(kAudioObjectUnknown)
        }
        if tapID != AudioObjectID(kAudioObjectUnknown) {
            AudioHardwareDestroyProcessTap(tapID)
            tapID = AudioObjectID(kAudioObjectUnknown)
        }
    }

    // BTrack-style Autocorrelation + Harmonic Comb-Filter Tempo Estimator over the 4.5s ODF ring buffer
    private func estimateTempoFromOdf() {
        let n = min(odfFilled, odfLen)
        guard n >= 160 else { return }

        // Copy chronological ODF into scratch & subtract mean (positive-clamped emphasis on rhythmic peaks)
        var mean: Float = 0
        let start = (odfIdx - n + odfLen) % odfLen
        for i in 0..<n {
            let v = odfRing[(start + i) % odfLen]
            odfScratch[i] = v
            mean += v
        }
        mean /= Float(n)
        var energy: Float = 0
        for i in 0..<n {
            let centered = odfScratch[i] - mean
            odfScratch[i] = centered
            energy += centered * centered
        }
        guard energy > 1e-4 else {
            beatConfidence *= 0.85
            return
        }

        let odfRate = sampleRate / Double(fftSize) // ~93.75 Hz @ 48kHz
        let minLag = max(18, Int((odfRate * 60.0 / 168.0).rounded())) // 168 BPM
        let maxLag = min(n / 2 - 2, Int((odfRate * 60.0 / 72.0).rounded())) // 72 BPM
        guard maxLag > minLag else { return }

        func normAutoCorr(_ lag: Int) -> Float {
            guard lag > 0, lag < n - 8 else { return 0 }
            var acc: Float = 0
            let limit = n - lag
            for i in 0..<limit {
                acc += odfScratch[i] * odfScratch[i + lag]
            }
            return acc / energy
        }

        var bestLag = minLag
        var bestScore: Float = -1
        var bestRawCorr: Float = 0

        for lag in minLag...maxLag {
            let r1 = normAutoCorr(lag)
            let r2 = (lag * 2 < n - 8) ? normAutoCorr(lag * 2) : 0
            let r3 = (lag * 3 < n - 8) ? normAutoCorr(lag * 3) : 0
            let comb = r1 + 0.50 * r2 + 0.25 * r3

            // Gentle musical tempo prior centered around 118 BPM (avoids half/double-time jumps)
            let bpm = (odfRate * 60.0) / Double(lag)
            let z = (bpm - 118.0) / 40.0
            let prior = Float(0.78 + 0.22 * exp(-0.5 * z * z))
            let score = comb * prior

            if score > bestScore {
                bestScore = score
                bestLag = lag
                bestRawCorr = max(0, r1)
            }
        }

        // Parabolic interpolation around bestLag for sub-frame BPM precision!
        var refinedLag = Double(bestLag)
        if bestLag > minLag && bestLag < maxLag {
            let yL = Double(normAutoCorr(bestLag - 1))
            let yC = Double(normAutoCorr(bestLag))
            let yR = Double(normAutoCorr(bestLag + 1))
            let denom = (yL - 2.0 * yC + yR)
            if abs(denom) > 1e-6 {
                let delta = max(-0.5, min(0.5, 0.5 * (yL - yR) / denom))
                refinedLag += delta
            }
        }

        let candPeriod = refinedLag / odfRate
        let conf = min(1.0, max(0.0, Double(bestRawCorr) * 2.4))
        beatConfidence = beatConfidence * 0.65 + conf * 0.35

        if conf >= 0.18 && candPeriod >= 0.34 && candPeriod <= 0.86 {
            // Smoothly converge beatPeriodSec (resist sudden octave jumps unless sustained)
            let ratio = candPeriod / beatPeriodSec
            let alpha = (ratio > 0.85 && ratio < 1.18) ? 0.30 : (conf > 0.38 ? 0.16 : 0.06)
            beatPeriodSec = beatPeriodSec * (1.0 - alpha) + candPeriod * alpha
        }
    }

    private func processFftHop() {
        guard let setup = fftSetup else { return }

        // RMS energy of this 512-sample frame
        var rms: Float = 0
        vDSP_rmsqv(sampleAcc, 1, &rms, vDSP_Length(fftSize))

        if rms >= 0.0018 && !reportedLive {
            reportedLive = true
            DispatchQueue.main.async { self.onStatus("live") }
        }

        let isSilent = rms < 0.0018
        if isSilent {
            silenceFrames += 1
            if silenceFrames > 45 {
                beatConfidence *= 0.90
            }
        } else {
            silenceFrames = 0
        }

        // Apply Hann window -> Split-complex Real FFT via Accelerate vDSP
        vDSP_vmul(sampleAcc, 1, hannWindow, 1, &windowed, 1, vDSP_Length(fftSize))
        realBuf.withUnsafeMutableBufferPointer { rPtr in
            imagBuf.withUnsafeMutableBufferPointer { iPtr in
                var split = DSPSplitComplex(realp: rPtr.baseAddress!, imagp: iPtr.baseAddress!)
                windowed.withUnsafeBufferPointer { wPtr in
                    wPtr.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: halfN) { cPtr in
                        vDSP_ctoz(cPtr, 2, &split, 1, vDSP_Length(halfN))
                    }
                }
                vDSP_fft_zrip(setup, &split, 1, log2n, FFTDirection(FFT_FORWARD))
                vDSP_zvabs(&split, 1, &magBuf, 1, vDSP_Length(halfN))
            }
        }

        var invScale: Float = 1.0 / Float(fftSize)
        vDSP_vsmul(magBuf, 1, &invScale, &magBuf, 1, vDSP_Length(halfN))

        // Adaptive peak envelope (fast rise, gentle 4s decay)
        if rms > peakEnv {
            peakEnv = peakEnv * 0.72 + rms * 0.28
        } else {
            peakEnv = max(0.024, peakEnv * 0.9965)
        }
        let normGain = 1.0 / max(0.024, peakEnv * 0.92)

        // True FFT frequency bands (~93.75Hz per bin @ 48kHz):
        // Sub-bass/kick: bins 1..3 (60-280Hz), Mid: bins 4..24 (375-2.2kHz), High: bins 25..96 (2.3-9kHz)
        var bassSum: Float = 0
        for k in 1...3 { bassSum += magBuf[k] }
        var midSum: Float = 0
        for k in 4...24 { midSum += magBuf[k] }
        var highSum: Float = 0
        for k in 25...96 { highSum += magBuf[k] }

        let rawLevel: Float = isSilent ? 0 : min(1.0, rms * normGain)
        let rawBass: Float = isSilent ? 0 : min(1.0, (bassSum / 3.0) * normGain * 3.8)
        let rawMid: Float = isSilent ? 0 : min(1.0, (midSum / 21.0) * normGain * 6.5)
        let rawHigh: Float = isSilent ? 0 : min(1.0, (highSum / 72.0) * normGain * 12.0)

        // Wallpaper-Engine-style smooth low-pass envelopes (fast enough to breathe, zero jitter!)
        smoothLevel = smoothLevel * 0.70 + rawLevel * 0.30
        smoothBass = smoothBass * 0.62 + rawBass * 0.38
        smoothMid = smoothMid * 0.72 + rawMid * 0.28
        smoothHigh = smoothHigh * 0.75 + rawHigh * 0.25

        // Log-compressed weighted low/mid Spectral Flux ODF (volume-invariant!)
        var odf: Float = 0
        if !isSilent {
            for k in 1...40 {
                let logM = log1pf(magBuf[k] * normGain * 14.0)
                let diff = max(0, logM - prevLogMag[k])
                prevLogMag[k] = logM
                let w: Float = (k <= 4) ? 2.2 : (k <= 12 ? 1.1 : 0.35)
                odf += diff * w
            }
            odf /= 28.0
        } else {
            for k in 1...40 { prevLogMag[k] *= 0.85 }
        }

        // Record ODF into 4.5s ring buffer
        odfRing[odfIdx] = odf
        odfIdx = (odfIdx + 1) % odfLen
        if odfFilled < odfLen { odfFilled += 1 }
        odfSinceTempo += 1
        if odfSinceTempo >= 36 && !isSilent {
            odfSinceTempo = 0
            estimateTempoFromOdf()
        }

        // Advance continuous predictive beat clock
        let hopSec = Double(fftSize) / sampleRate
        let prevPhase = beatPhase
        beatPhase += hopSec / max(0.32, min(0.90, beatPeriodSec))
        let wrappedDownbeat = beatPhase >= 1.0
        if wrappedDownbeat {
            beatPhase -= floor(beatPhase)
            if !isSilent && beatConfidence >= 0.16 {
                pendingBeat = max(pendingBeat, Float(min(0.95, 0.35 + beatConfidence * 0.55)))
            }
        }

        // Adaptive peak picking on ODF -> gently phase-lock the predictive grid onto real drum hits!
        let odfDelta = odf - odfMean
        odfMean = odfMean * 0.94 + odf * 0.06
        odfVar = odfVar * 0.94 + (odfDelta * odfDelta) * 0.06
        let odfStd = sqrtf(max(1e-5, odfVar))

        let now = CACurrentMediaTime()
        let isLocalPeak = prevOdf > prevPrevOdf && prevOdf >= odf
        let thresh = max(0.14, odfMean + 1.45 * odfStd)
        if !isSilent && isLocalPeak && prevOdf > thresh && (now - lastOnsetTime) > 0.25 {
            lastOnsetTime = now
            // Gently pull predictive beatPhase toward 0 (critically damped — ZERO twitching!)
            let err = beatPhase > 0.5 ? (1.0 - beatPhase) : -beatPhase
            let pullGain = beatConfidence > 0.35 ? 0.18 : 0.28
            beatPhase = (beatPhase + err * pullGain + 1.0).truncatingRemainder(dividingBy: 1.0)
            let strength = min(1.0, (prevOdf - odfMean) / max(0.08, odfStd * 2.4))
            if strength >= 0.28 && (beatPhase < 0.22 || beatPhase > 0.78 || beatConfidence < 0.22) {
                pendingBeat = max(pendingBeat, strength)
            }
        }
        prevPrevOdf = prevOdf
        prevOdf = odf

        // Emit smoothly at ~45Hz (or immediately on predicted downbeat!)
        if wrappedDownbeat || (now - lastEmitTime >= 0.022) {
            lastEmitTime = now
            let l = Double(smoothLevel)
            let b = Double(smoothBass)
            let bt = Double(pendingBeat)
            pendingBeat = 0
            let ph = beatPhase
            let bpm = 60.0 / max(0.32, min(0.90, beatPeriodSec))
            let conf = beatConfidence
            let b0 = Double(smoothBass)
            let b1 = Double(smoothMid)
            let b2 = Double(smoothHigh)
            DispatchQueue.main.async { [weak self] in
                self?.onReading(l, b, bt, ph, bpm, conf, b0, b1, b2)
            }
        }
    }

    private func processInput(_ inInputData: UnsafePointer<AudioBufferList>) {
        let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inInputData))
        for buf in abl {
            guard let raw = buf.mData, buf.mDataByteSize > 0 else { continue }
            let count = Int(buf.mDataByteSize) / MemoryLayout<Float>.size
            guard count > 0 else { continue }
            let ptr = raw.assumingMemoryBound(to: Float.self)
            let strideStep = max(1, Int(buf.mNumberChannels))
            var i = 0
            while i < count {
                var s = ptr[i]
                if strideStep == 2 && i + 1 < count {
                    s = (s + ptr[i + 1]) * 0.5
                }
                sampleAcc[sampleAccCount] = s
                sampleAccCount += 1
                if sampleAccCount >= fftSize {
                    sampleAccCount = 0
                    processFftHop()
                }
                i += strideStep
            }
        }
    }

    deinit {
        stop()
        if let setup = fftSetup {
            vDSP_destroy_fftsetup(setup)
            fftSetup = nil
        }
    }
}

private var gBossKeyDelegate: AppDelegate?
private func bossKeyHandler(_ nextHandler: EventHandlerCallRef?, _ event: EventRef?, _ userData: UnsafeMutableRawPointer?) -> OSStatus {
    var hkID = EventHotKeyID()
    let status = GetEventParameter(
        event,
        EventParamName(kEventParamDirectObject),
        EventParamType(typeEventHotKeyID),
        nil,
        MemoryLayout<EventHotKeyID>.size,
        nil,
        &hkID
    )
    let id = (status == noErr) ? hkID.id : 1
    DispatchQueue.main.async {
        if id == 2 {
            gBossKeyDelegate?.openQuickChat()
        } else if id == 3 {
            gBossKeyDelegate?.triggerJumpBackHotkey()
        } else {
            gBossKeyDelegate?.toggleHide()
        }
    }
    return noErr
}

struct HitRect {
    var x: CGFloat
    var y: CGFloat
    var w: CGFloat
    var h: CGFloat
}

enum AnchorMode: String {
    case focused = "focused"
    case kitty = "kitty"
    case edgeRight = "edge_right"
    case dockBottom = "dock_bottom"
    case free = "free"
}

enum WindowEdge: String {
    case auto = "auto"
    case top = "top"
    case bottom = "bottom"
    case right = "right"
}

enum FullscreenPolicy: String {
    case bottomPeek = "bottom_peek"
    case sidePeek = "side_peek"
    case hide = "hide"
}

struct ScreenContext {
    var kittyBounds: CGRect?
    var kittyScreen: NSScreen?
    var kittyOccluded: Bool = false
    var frontmostWindowId: Int = 0
    var frontmostOwner: String = ""
    var frontmostBundleId: String = ""
    var frontmostTitle: String = ""
    var frontmostBounds: CGRect?
    var frontmostScreen: NSScreen
    var isNativeFullscreen: Bool = false
    var isMaximized: Bool = false
}

class PetPanel: NSPanel {
    var allowKeyInput = false
    override var canBecomeKey: Bool { return allowKeyInput }
    override var canBecomeMain: Bool { return false }
    // Critical for multi-monitor setups (especially vertically stacked or mismatched-height displays):
    // prevent AppKit from silently clamping setFrame() back onto the previous monitor or primary menu bar!
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
        return frameRect
    }
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if allowKeyInput && event.type == .keyDown {
            let mods = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
            let key = event.charactersIgnoringModifiers?.lowercased() ?? ""
            var action: Selector? = nil
            if mods == .command {
                switch key {
                case "v": action = #selector(NSText.paste(_:))
                case "c": action = #selector(NSText.copy(_:))
                case "x": action = #selector(NSText.cut(_:))
                case "a": action = #selector(NSText.selectAll(_:))
                case "z": action = Selector(("undo:"))
                default: break
                }
            } else if mods == [.command, .shift] && key == "z" {
                action = Selector(("redo:"))
            }
            if let sel = action {
                if let fr = self.firstResponder, NSApp.sendAction(sel, to: fr, from: self) {
                    return true
                }
                if NSApp.sendAction(sel, to: nil, from: self) {
                    return true
                }
            }
        }
        return super.performKeyEquivalent(with: event)
    }
}

class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    var panel: PetPanel!
    var webView: WKWebView!
    var statusItem: NSStatusItem!
    var settingsWindow: NSWindow?
    var settingsWebView: WKWebView?
    var receiptWindow: NSWindow?
    var receiptWebView: WKWebView?
    var rouletteWindow: NSWindow?
    var rouletteWebView: WKWebView?
    var galleryWindow: NSWindow?
    var galleryWebView: WKWebView?
    var axPollTimer: Timer?
    var axPollTicks: Int = 0
    var lastKnownAXTrusted: Bool = AXIsProcessTrusted()

    var daemonURL = URL(string: "http://127.0.0.1:19527")!
    var anchorMode: AnchorMode = .focused
    var windowEdge: WindowEdge = .auto
    var windowRightYRatio: CGFloat = 0.42
    var fullscreenPolicy: FullscreenPolicy = .bottomPeek
    var scaleFactor: CGFloat = 1.0
    var hideFromScreenShare: Bool = true
    var bossKeyRef: EventHotKeyRef? = nil
    var chatKeyRef: EventHotKeyRef? = nil
    var jumpKeyRef: EventHotKeyRef? = nil
    var chatPrevApp: NSRunningApplication? = nil
    var bossKeyHandlerInstalled: Bool = false
    var bossHotkeySpec: String = "Cmd+Shift+."
    var bossHotkeyDisplay: String = "⇧⌘."
    var chatHotkeySpec: String = "Opt+Shift+Space"
    var chatHotkeyDisplay: String = "⌥⇧Space"
    var jumpHotkeySpec: String = "Cmd+."
    var jumpHotkeyDisplay: String = "⌘."
    var lastAudioDeviceName: String = ""
    var isHiddenPet = false
    var isAutoHiddenForFullscreen = false
    var isWiggleMode = false
    var isBarMode = false
    var isChatSpotlightMode = false
    var isInFullscreen = false
    var isDragging = false
    var dragStartedFree = false
    var dragLifted = false
    var dragStartMouse: NSPoint = .zero
    var dragStartOrigin: NSPoint = .zero
    var dragLiftOffsetFromMouse: NSPoint = .zero
    var dragGrabOffsetFromRight: CGFloat = 105
    var dragGrabOffsetFromBottom: CGFloat = 78
    var dragPetWidth: CGFloat = 200
    var dragRightWallRect: CGRect? = nil
    var dragSmoothVx: CGFloat = 0
    var dragSmoothVy: CGFloat = 0
    var lastDragSlideSent: CGFloat = .nan
    var animTickCount: Int = 0
    var lastDragMouse: NSPoint = .zero
    var lastDragTime: TimeInterval = 0
    var dragOriginMode: String = ""
    var tempFreeOrigin: NSPoint? = nil
    var tempFreeSetAt: TimeInterval = 0
    var tempFreeWindowId: Int = 0
    var pinnedScreenID: CGDirectDisplayID? = nil
    var barScreenID: CGDirectDisplayID? = nil
    var chatSpotlightScreenID: CGDirectDisplayID? = nil
    var chatSpotlightEnabled: Bool = true
    var chatOpenedAt: TimeInterval = 0
    var chatSpotlightOpenedAt: TimeInterval = 0

    var hitRects: [HitRect] = []
    var lastEffectiveMode: String = "focused_bar"
    var lastHasSupport: Bool = true
    var lastSurfaceKind: String = "window_outer_top"
    var lastFocusedOwner: String = ""
    var lastFocusedKey: String = ""
    var lastTrackedWindowId: Int = 0
    var followAlpha: CGFloat = 0.34
    var focusDebounceTimer: Timer? = nil
    var freeOrigin: NSPoint? = nil
    var edgeYRatio: CGFloat = 0.28      // vertical ratio along right bezel (0.06..0.84)
    var bottomXRatio: CGFloat = 0.96    // horizontal ratio along bottom bezel (0.04..0.98)

    // Smooth frame interpolation state
    var targetFrame: NSRect? = nil
    var lastCursorSent: NSPoint = .zero
    var lastCursorTime: TimeInterval = 0
    var cursorInsidePanel = false

    var trackTimer: Timer?
    var animTimer: Timer?
    var idleTimer: Timer?
    var reloadTimer: Timer?
    var lastReportedIdleSec: Double = 0
    var screenLockedAt: TimeInterval? = nil
    var lastUnlockSentAt: TimeInterval = 0
    var audioMeter: SystemAudioMeter? = nil
    var audioStopTimer: Timer? = nil
    var audioMeterStatus: String = "idle"
    var lastT3BadgeSeeded: Bool = false
    var lastT3BadgeCount: Int = 0
    var managedDaemonProcess: Process? = nil
    var sensorHub: PhysicalSensorHub? = nil
    var physicalSensorsEnabled: Bool = true
    var pressureMonitor: Any? = nil
    var lastForceSquishAt: TimeInterval = 0
    var lastPressureStage: Int = 0

    // Menu references for checkmark state
    var modeItems: [AnchorMode: NSMenuItem] = [:]
    var windowEdgeItems: [WindowEdge: NSMenuItem] = [:]
    var fullscreenItems: [FullscreenPolicy: NSMenuItem] = [:]
    var scaleItems: [CGFloat: NSMenuItem] = [:]
    var toggleHideItem: NSMenuItem?
    var stealthItem: NSMenuItem?
    var updateMenuItem: NSMenuItem?

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Single-instance guard: terminate any existing duplicate FanSoule instance
        if let bundleId = Bundle.main.bundleIdentifier {
            let myPid = ProcessInfo.processInfo.processIdentifier
            for app in NSRunningApplication.runningApplications(withBundleIdentifier: bundleId) {
                if app.processIdentifier != myPid {
                    app.terminate()
                }
            }
        }

        if let portEnv = ProcessInfo.processInfo.environment["FAN_SOULE_PORT"],
           let url = URL(string: "http://127.0.0.1:\(portEnv)") {
            daemonURL = url
        }

        ensureBundledDaemonIfNeeded()
        setupMainMenu()
        setupMenuBar()
        setupPanel()
        observeWorkspaceNotifications()
        registerGlobalBossKey()
        observeAudioOutputDevice()
        setupPhysicalSensors()
        loadWebView()
        startTrackingTimers()
        ComputerUseBridge.shared.start(daemonURL: daemonURL)
    }

    func setupMainMenu() {
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        let redoItem = editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "z")
        redoItem.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "拷贝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu
        NSApp.mainMenu = mainMenu
    }

    func setupPhysicalSensors() {
        let hub = PhysicalSensorHub()
        hub.onSnapshot = { [weak self] snap in
            self?.pushSensorSnapshot(snap)
        }
        hub.onEvent = { [weak self] evType, extra in
            guard let self = self, self.physicalSensorsEnabled else { return }
            var payload: [String: Any] = ["type": evType, "source": "sensor"]
            for (k, v) in extra { payload[k] = v }
            self.postDaemon(path: "event", payload: payload)
        }
        sensorHub = hub
        hub.setEnabled(physicalSensorsEnabled)

        // Force Touch trackpad pressure monitor (zero extra permissions; triggers live squish + deep-press pancake!)
        pressureMonitor = NSEvent.addLocalMonitorForEvents(matching: [.pressure, .leftMouseUp]) { [weak self] event in
            guard let self = self, self.physicalSensorsEnabled, !self.isBarMode, !self.isChatSpotlightMode, !self.isDragging else {
                return event
            }
            if event.type == .leftMouseUp {
                if self.lastPressureStage > 0 {
                    self.lastPressureStage = 0
                    self.webView?.evaluateJavaScript("window.__fanForcePressure && window.__fanForcePressure(0, 0);", completionHandler: nil)
                }
                return event
            }
            guard event.window == self.panel else { return event }
            let pressure = Double(max(0, min(1, event.pressure)))
            let stage = Int(event.stage)
            let js = String(format: "window.__fanForcePressure && window.__fanForcePressure(%.3f, %d);", pressure, stage)
            self.webView?.evaluateJavaScript(js, completionHandler: nil)
            if stage >= 2 && self.lastPressureStage < 2 {
                let now = CACurrentMediaTime()
                if now - self.lastForceSquishAt > 2.4 {
                    self.lastForceSquishAt = now
                    self.postDaemon(path: "event", payload: [
                        "type": "sensor_force_squish",
                        "source": "sensor",
                        "pressure": round(pressure * 100) / 100
                    ])
                }
            }
            self.lastPressureStage = stage
            return event
        }
    }

    func pushSensorSnapshot(_ snap: PhysicalSensorSnapshot) {
        let lidStr = snap.lidAngle != nil ? String(format: "%.1f", snap.lidAngle!) : "null"
        let brStr = snap.brightness != nil ? String(format: "%.2f", snap.brightness!) : "null"
        let tempStr = snap.batteryTempC != nil ? String(format: "%.1f", snap.batteryTempC!) : "null"
        let dimStr = snap.isDimAmbient ? "true" : "false"
        let hotStr = snap.isOverheating ? "true" : "false"
        let enStr = physicalSensorsEnabled ? "true" : "false"
        let json = "{ enabled: \(enStr), lidAngle: \(lidStr), brightness: \(brStr), thermalState: '\(snap.thermalState)', batteryTempC: \(tempStr), isDimAmbient: \(dimStr), isOverheating: \(hotStr) }"
        webView?.evaluateJavaScript("window.__fanSensorUpdate && window.__fanSensorUpdate(\(json));", completionHandler: nil)
        settingsWebView?.evaluateJavaScript("window.__fanSensorTelemetry && window.__fanSensorTelemetry(\(json));", completionHandler: nil)
    }

    func isDaemonReachable(timeoutSec: Double = 0.25) -> Bool {
        let sem = DispatchSemaphore(value: 0)
        var ok = false
        var req = URLRequest(url: daemonURL.appendingPathComponent("health"))
        req.timeoutInterval = timeoutSec
        URLSession.shared.dataTask(with: req) { _, resp, err in
            if err == nil, let http = resp as? HTTPURLResponse, http.statusCode == 200 {
                ok = true
            }
            sem.signal()
        }.resume()
        _ = sem.wait(timeout: .now() + timeoutSec + 0.05)
        return ok
    }

    func ensureBundledDaemonIfNeeded() {
        guard let resURL = Bundle.main.resourceURL else { return }
        let daemonBin = resURL.appendingPathComponent("fan-soule-daemon")
        guard FileManager.default.isExecutableFile(atPath: daemonBin.path) else { return }
        // If an external/dev daemon is already listening on the configured port, attach to it cleanly
        if isDaemonReachable(timeoutSec: 0.2) { return }

        let fm = FileManager.default
        let appSupport = fm.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/FanSoule", isDirectory: true)
        let logDir = fm.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Logs/FanSoule", isDirectory: true)
        try? fm.createDirectory(at: appSupport, withIntermediateDirectories: true)
        try? fm.createDirectory(at: logDir, withIntermediateDirectories: true)

        let logFile = logDir.appendingPathComponent("daemon.log")
        if !fm.fileExists(atPath: logFile.path) {
            fm.createFile(atPath: logFile.path, contents: nil)
        }

        let proc = Process()
        proc.executableURL = daemonBin
        var env = ProcessInfo.processInfo.environment
        env["FAN_SOULE_RESOURCES_DIR"] = resURL.path
        env["FAN_SOULE_DATA_DIR"] = appSupport.path
        env["FAN_SOULE_APP_PATH"] = Bundle.main.bundlePath
        if let shortVer = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String, !shortVer.isEmpty {
            env["FAN_SOULE_APP_VERSION"] = shortVer
        }
        if let port = daemonURL.port {
            env["FAN_SOULE_PORT"] = String(port)
        }
        proc.environment = env
        if let fh = try? FileHandle(forWritingTo: logFile) {
            fh.seekToEndOfFile()
            proc.standardOutput = fh
            proc.standardError = fh
        }
        do {
            try proc.run()
            managedDaemonProcess = proc
            // Wait briefly for local Bun server to start listening before initial WKWebView load
            for _ in 0..<12 {
                if isDaemonReachable(timeoutSec: 0.15) { break }
                Thread.sleep(forTimeInterval: 0.1)
            }
        } catch {
            managedDaemonProcess = nil
        }
    }

    func stopManagedDaemon() {
        if let proc = managedDaemonProcess, proc.isRunning {
            proc.terminate()
        }
        managedDaemonProcess = nil
    }

    func applicationWillTerminate(_ notification: Notification) {
        ComputerUseBridge.shared.shutdown()
        audioMeter?.stop()
        sensorHub?.stop()
        if let mon = pressureMonitor {
            NSEvent.removeMonitor(mon)
            pressureMonitor = nil
        }
        stopManagedDaemon()
    }

    func observeWorkspaceNotifications() {
        let nc = NSWorkspace.shared.notificationCenter
        nc.addObserver(
            self,
            selector: #selector(handleSpaceOrAppChange),
            name: NSWorkspace.activeSpaceDidChangeNotification,
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleSpaceOrAppChange),
            name: NSWorkspace.didActivateApplicationNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleScreenParametersChanged),
            name: NSApplication.didChangeScreenParametersNotification,
            object: nil
        )
        // Screen lock / unlock & sleep / wake notifications for warm welcome-back greetings
        let dnc = DistributedNotificationCenter.default()
        dnc.addObserver(
            self,
            selector: #selector(handleScreenLocked),
            name: Notification.Name("com.apple.screenIsLocked"),
            object: nil
        )
        dnc.addObserver(
            self,
            selector: #selector(handleScreenUnlocked),
            name: Notification.Name("com.apple.screenIsUnlocked"),
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleScreenLocked),
            name: NSWorkspace.screensDidSleepNotification,
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleScreenUnlocked),
            name: NSWorkspace.didWakeNotification,
            object: nil
        )
    }

    @objc func handleScreenLocked() {
        if screenLockedAt == nil {
            screenLockedAt = Date().timeIntervalSince1970
        }
        postDaemon(path: "event", payload: [
            "type": "screen_locked",
            "source": "macos"
        ])
    }

    @objc func handleScreenUnlocked() {
        let now = Date().timeIntervalSince1970
        if now - lastUnlockSentAt < 3.0 {
            return
        }
        lastUnlockSentAt = now
        let awaySec = screenLockedAt.map { max(0, Int(round(now - $0))) } ?? 0
        screenLockedAt = nil

        // Delay slightly so macOS unlock fade-in completes and the user sees Fan Soule's greeting!
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.55) { [weak self] in
            guard let self = self else { return }
            self.updateWindowPosition(force: true)
            if !self.isHiddenPet && !self.isAutoHiddenForFullscreen {
                self.panel.orderFrontRegardless()
            }
            self.postDaemon(path: "event", payload: [
                "type": "screen_unlocked",
                "source": "macos",
                "awaySec": awaySec
            ])
        }
    }

    @objc func handleScreenParametersChanged() {
        // Guard free-mode origin if an external monitor was unplugged or rearranged
        if let fo = freeOrigin {
            let onAnyScreen = NSScreen.screens.contains { $0.frame.insetBy(dx: -80, dy: -80).contains(fo) }
            if !onAnyScreen, let mainVis = (NSScreen.main ?? NSScreen.screens.first)?.visibleFrame {
                freeOrigin = NSPoint(x: round(mainVis.maxX - panel.frame.width - 40), y: round(mainVis.minY + 120))
            }
        }
        updateWindowPosition(force: true)
        if !isHiddenPet && !isAutoHiddenForFullscreen {
            panel.orderFrontRegardless()
        }
    }

    @objc func handleSpaceOrAppChange() {
        let justOpenedChat = (Date().timeIntervalSince1970 - max(chatOpenedAt, chatSpotlightOpenedAt)) < 0.75
        if panel.allowKeyInput, !justOpenedChat,
           let front = NSWorkspace.shared.frontmostApplication,
           front.processIdentifier != ProcessInfo.processInfo.processIdentifier,
           front.activationPolicy == .regular {
            // Only let JS dismiss if Spotlight/chat is empty & idle (never destroy drafts, open reports, or clipboard-manager pastes!)
            webView.evaluateJavaScript("window.__fanAppDeactivated && window.__fanAppDeactivated();", completionHandler: nil)
        }
        updateWindowPosition(force: true)
        if !isHiddenPet && !isAutoHiddenForFullscreen {
            panel.orderFrontRegardless()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            guard let self = self else { return }
            self.updateWindowPosition(force: true)
            if !self.isHiddenPet && !self.isAutoHiddenForFullscreen {
                self.panel.orderFrontRegardless()
            }
        }
    }

    func parseHotkeySpec(_ raw: String) -> (modifiers: UInt32, keyCode: UInt32, display: String)? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return nil }
        let parts = trimmed.split(separator: "+").map { String($0).trimmingCharacters(in: .whitespaces) }
        guard let keyPart = parts.last, !keyPart.isEmpty else { return nil }

        var mods: UInt32 = 0
        var hasCtrl = false, hasOpt = false, hasShift = false, hasCmd = false
        for p in parts.dropLast() {
            switch p.lowercased() {
            case "cmd", "command", "meta", "⌘": mods |= UInt32(cmdKey); hasCmd = true
            case "shift", "⇧": mods |= UInt32(shiftKey); hasShift = true
            case "opt", "option", "alt", "⌥": mods |= UInt32(optionKey); hasOpt = true
            case "ctrl", "control", "⌃": mods |= UInt32(controlKey); hasCtrl = true
            default: break
            }
        }
        guard mods != 0 else { return nil }

        let keyMap: [String: (Int, String)] = [
            "a": (kVK_ANSI_A, "A"), "b": (kVK_ANSI_B, "B"), "c": (kVK_ANSI_C, "C"), "d": (kVK_ANSI_D, "D"),
            "e": (kVK_ANSI_E, "E"), "f": (kVK_ANSI_F, "F"), "g": (kVK_ANSI_G, "G"), "h": (kVK_ANSI_H, "H"),
            "i": (kVK_ANSI_I, "I"), "j": (kVK_ANSI_J, "J"), "k": (kVK_ANSI_K, "K"), "l": (kVK_ANSI_L, "L"),
            "m": (kVK_ANSI_M, "M"), "n": (kVK_ANSI_N, "N"), "o": (kVK_ANSI_O, "O"), "p": (kVK_ANSI_P, "P"),
            "q": (kVK_ANSI_Q, "Q"), "r": (kVK_ANSI_R, "R"), "s": (kVK_ANSI_S, "S"), "t": (kVK_ANSI_T, "T"),
            "u": (kVK_ANSI_U, "U"), "v": (kVK_ANSI_V, "V"), "w": (kVK_ANSI_W, "W"), "x": (kVK_ANSI_X, "X"),
            "y": (kVK_ANSI_Y, "Y"), "z": (kVK_ANSI_Z, "Z"),
            "0": (kVK_ANSI_0, "0"), "1": (kVK_ANSI_1, "1"), "2": (kVK_ANSI_2, "2"), "3": (kVK_ANSI_3, "3"),
            "4": (kVK_ANSI_4, "4"), "5": (kVK_ANSI_5, "5"), "6": (kVK_ANSI_6, "6"), "7": (kVK_ANSI_7, "7"),
            "8": (kVK_ANSI_8, "8"), "9": (kVK_ANSI_9, "9"),
            ".": (kVK_ANSI_Period, "."), ",": (kVK_ANSI_Comma, ","), "/": (kVK_ANSI_Slash, "/"),
            ";": (kVK_ANSI_Semicolon, ";"), "'": (kVK_ANSI_Quote, "'"), "[": (kVK_ANSI_LeftBracket, "["),
            "]": (kVK_ANSI_RightBracket, "]"), "-": (kVK_ANSI_Minus, "-"), "=": (kVK_ANSI_Equal, "="),
            "`": (kVK_ANSI_Grave, "`"), "\\": (kVK_ANSI_Backslash, "\\"), "space": (kVK_Space, "Space"),
            "f1": (kVK_F1, "F1"), "f2": (kVK_F2, "F2"), "f3": (kVK_F3, "F3"), "f4": (kVK_F4, "F4"),
            "f5": (kVK_F5, "F5"), "f6": (kVK_F6, "F6"), "f7": (kVK_F7, "F7"), "f8": (kVK_F8, "F8"),
            "f9": (kVK_F9, "F9"), "f10": (kVK_F10, "F10"), "f11": (kVK_F11, "F11"), "f12": (kVK_F12, "F12")
        ]
        guard let (kc, dispKey) = keyMap[keyPart.lowercased()] else { return nil }
        let disp = (hasCtrl ? "⌃" : "") + (hasOpt ? "⌥" : "") + (hasShift ? "⇧" : "") + (hasCmd ? "⌘" : "") + dispKey
        return (mods, UInt32(kc), disp)
    }

    private func sfSymbol(_ name: String, size: CGFloat = 13) -> NSImage? {
        let cfg = NSImage.SymbolConfiguration(pointSize: size, weight: .regular)
        guard let img = NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(cfg) else {
            return nil
        }
        img.isTemplate = true
        return img
    }

    private func applyNativeKeyEquivalent(to item: NSMenuItem, spec: String) {
        let parts = spec.split(separator: "+").map { String($0).trimmingCharacters(in: .whitespaces) }
        guard let keyPart = parts.last, !keyPart.isEmpty else {
            item.keyEquivalent = ""
            item.keyEquivalentModifierMask = []
            return
        }
        var mask: NSEvent.ModifierFlags = []
        for mod in parts.dropLast() {
            switch mod.lowercased() {
            case "cmd", "command": mask.insert(.command)
            case "shift": mask.insert(.shift)
            case "opt", "option", "alt": mask.insert(.option)
            case "ctrl", "control": mask.insert(.control)
            default: break
            }
        }
        guard !mask.isEmpty else {
            item.keyEquivalent = ""
            item.keyEquivalentModifierMask = []
            return
        }
        let keyLower = keyPart.lowercased()
        if keyLower == "space" {
            item.keyEquivalent = " "
        } else if keyPart.count == 1 {
            item.keyEquivalent = keyLower
        } else {
            item.keyEquivalent = ""
            item.keyEquivalentModifierMask = []
            return
        }
        item.keyEquivalentModifierMask = mask
    }

    func updateHideMenuTitle() {
        toggleHideItem?.title = isHiddenPet ? "显示梵醺儿" : "隐藏梵醺儿"
        toggleHideItem?.image = sfSymbol(isHiddenPet ? "eye" : "eye.slash")
        if let item = toggleHideItem {
            applyNativeKeyEquivalent(to: item, spec: bossHotkeySpec)
        }
    }

    func applyBossHotkey(_ spec: String) {
        if let ref = bossKeyRef {
            UnregisterEventHotKey(ref)
            bossKeyRef = nil
        }
        bossHotkeySpec = spec
        guard let parsed = parseHotkeySpec(spec) else {
            bossHotkeyDisplay = ""
            updateHideMenuTitle()
            return
        }
        if !bossKeyHandlerInstalled {
            gBossKeyDelegate = self
            var eventType = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), bossKeyHandler, 1, &eventType, nil, nil)
            bossKeyHandlerInstalled = true
        }
        let hotKeyID = EventHotKeyID(signature: OSType(0x4653424B), id: 1) // 'FSBK'
        RegisterEventHotKey(parsed.keyCode, parsed.modifiers, hotKeyID, GetApplicationEventTarget(), 0, &bossKeyRef)
        bossHotkeyDisplay = parsed.display
        updateHideMenuTitle()
    }

    func applyChatHotkey(_ spec: String) {
        if let ref = chatKeyRef {
            UnregisterEventHotKey(ref)
            chatKeyRef = nil
        }
        chatHotkeySpec = spec
        guard let parsed = parseHotkeySpec(spec) else {
            chatHotkeyDisplay = ""
            return
        }
        if !bossKeyHandlerInstalled {
            gBossKeyDelegate = self
            var eventType = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), bossKeyHandler, 1, &eventType, nil, nil)
            bossKeyHandlerInstalled = true
        }
        let chatHotKeyID = EventHotKeyID(signature: OSType(0x46534348), id: 2) // 'FSCH'
        RegisterEventHotKey(parsed.keyCode, parsed.modifiers, chatHotKeyID, GetApplicationEventTarget(), 0, &chatKeyRef)
        chatHotkeyDisplay = parsed.display
    }

    func applyJumpHotkey(_ spec: String) {
        if let ref = jumpKeyRef {
            UnregisterEventHotKey(ref)
            jumpKeyRef = nil
        }
        jumpHotkeySpec = spec
        guard let parsed = parseHotkeySpec(spec) else {
            jumpHotkeyDisplay = ""
            return
        }
        if !bossKeyHandlerInstalled {
            gBossKeyDelegate = self
            var eventType = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), bossKeyHandler, 1, &eventType, nil, nil)
            bossKeyHandlerInstalled = true
        }
        let jumpHotKeyID = EventHotKeyID(signature: OSType(0x46534A50), id: 3) // 'FSJP'
        RegisterEventHotKey(parsed.keyCode, parsed.modifiers, jumpHotKeyID, GetApplicationEventTarget(), 0, &jumpKeyRef)
        jumpHotkeyDisplay = parsed.display
    }

    func registerGlobalBossKey() {
        applyBossHotkey(bossHotkeySpec)
        applyChatHotkey(chatHotkeySpec)
        applyJumpHotkey(jumpHotkeySpec)
    }

    @objc func triggerJumpBackHotkey() {
        let url = daemonURL.appendingPathComponent("jump/focus")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 2.0
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["allowRecent": true], options: [])

        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            guard let self = self else { return }
            guard let data = data,
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  (obj["ok"] as? Bool) == true,
                  let target = obj["target"] as? [String: Any] else {
                DispatchQueue.main.async {
                    if !self.isHiddenPet && !self.isAutoHiddenForFullscreen {
                        self.webView.evaluateJavaScript("window.__fanSnapToast && window.__fanSnapToast('🍷 暂时没有待切回的后台任务窗口哦达令～');", completionHandler: nil)
                    }
                }
                return
            }
            let hints = (target["appHints"] as? [String]) ?? []
            let bundleId = target["bundleId"] as? String
            let titleHint = target["titleHint"] as? String
            DispatchQueue.main.async {
                self.focusTargetWindow(appHints: hints, bundleId: bundleId, titleHint: titleHint)
                self.webView.evaluateJavaScript("window.__fanJumpAck && window.__fanJumpAck();", completionHandler: nil)
            }
        }.resume()
    }

    private func activateChatPanelFocus() {
        let keepSettingsBehind = settingsWindow?.isVisible == true && settingsWindow?.isKeyWindow == false
        let keepReceiptBehind = receiptWindow?.isVisible == true && receiptWindow?.isKeyWindow == false
        let keepGalleryBehind = galleryWindow?.isVisible == true && galleryWindow?.isKeyWindow == false
        panel.allowKeyInput = true
        panel.ignoresMouseEvents = false
        updatePanelLevel()
        panel.orderFrontRegardless()
        // Must use ignoringOtherApps: true so macOS 14+ actually activates FanSoule from global hotkey / panel click,
        // while keeping any background Settings/Receipt/Gallery windows ordered behind.
        NSApp.activate(ignoringOtherApps: true)
        if keepSettingsBehind { settingsWindow?.orderBack(nil) }
        if keepReceiptBehind { receiptWindow?.orderBack(nil) }
        if keepGalleryBehind { galleryWindow?.orderBack(nil) }
        panel.makeKeyAndOrderFront(nil)
        if let fr = panel.firstResponder as? NSView, fr.isDescendant(of: webView) {
            // Already focused inside WKWebView / WKContentView — don't disrupt IME or selection
        } else {
            panel.makeFirstResponder(webView)
        }
    }

    private func enterChatSpotlight(capturePrevApp: Bool) {
        let now = Date().timeIntervalSince1970
        chatOpenedAt = now
        chatSpotlightOpenedAt = now
        if capturePrevApp,
           let front = NSWorkspace.shared.frontmostApplication,
           front.processIdentifier != ProcessInfo.processInfo.processIdentifier,
           front.activationPolicy == .regular {
            chatPrevApp = front
        }
        if !isChatSpotlightMode {
            isChatSpotlightMode = true
            let curScr = screenForAppKitPoint(NSEvent.mouseLocation)
            chatSpotlightScreenID = displayID(of: curScr)
            updatePanelLevel()
            updateWindowPosition(force: true)
        }
        activateChatPanelFocus()
        // Re-assert key focus once after WindowServer finishes async .accessory activation
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.06) { [weak self] in
            guard let self = self, self.panel.allowKeyInput, self.isChatSpotlightMode else { return }
            if !self.panel.isKeyWindow || !NSApp.isActive {
                self.activateChatPanelFocus()
            }
            self.webView.evaluateJavaScript("window.__fanFocusChatInput && window.__fanFocusChatInput();", completionHandler: nil)
        }
    }

    @objc func openQuickChat() {
        if isHiddenPet {
            toggleHide()
        }
        if isAutoHiddenForFullscreen {
            setAutoHiddenForFullscreen(false)
        }
        let now = Date().timeIntervalSince1970
        chatOpenedAt = now
        if let front = NSWorkspace.shared.frontmostApplication,
           front.processIdentifier != ProcessInfo.processInfo.processIdentifier,
           front.activationPolicy == .regular {
            chatPrevApp = front
        }
        if chatSpotlightEnabled {
            enterChatSpotlight(capturePrevApp: false)
        } else {
            activateChatPanelFocus()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.06) { [weak self] in
                guard let self = self, self.panel.allowKeyInput else { return }
                if !self.panel.isKeyWindow || !NSApp.isActive {
                    self.activateChatPanelFocus()
                }
                self.webView.evaluateJavaScript("window.__fanFocusChatInput && window.__fanFocusChatInput();", completionHandler: nil)
            }
        }
        webView.evaluateJavaScript("window.__fanOpenChat && window.__fanOpenChat();", completionHandler: nil)
    }

    func closeQuickChat(restoreFocus: Bool) {
        panel.allowKeyInput = false
        if isChatSpotlightMode {
            isChatSpotlightMode = false
            chatSpotlightScreenID = nil
            updatePanelLevel()
            updateWindowPosition(force: true)
        } else {
            updatePanelLevel()
        }
        if restoreFocus, let prev = chatPrevApp, !prev.isTerminated {
            if let url = prev.bundleURL {
                let cfg = NSWorkspace.OpenConfiguration()
                cfg.activates = true
                NSWorkspace.shared.openApplication(at: url, configuration: cfg, completionHandler: nil)
            } else {
                prev.activate()
            }
        }
        chatPrevApp = nil
    }

    func currentAudioOutputDeviceName() -> String {
        var deviceId = AudioDeviceID(0)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &deviceId) == noErr,
              deviceId != 0 else {
            return ""
        }
        var nameRef: CFString? = nil
        var nameSize = UInt32(MemoryLayout<CFString?>.size)
        var nameAddr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyDeviceNameCFString,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let status = withUnsafeMutablePointer(to: &nameRef) { ptr in
            AudioObjectGetPropertyData(deviceId, &nameAddr, 0, nil, &nameSize, ptr)
        }
        guard status == noErr, let cfStr = nameRef else { return "" }
        return cfStr as String
    }

    func observeAudioOutputDevice() {
        lastAudioDeviceName = currentAudioOutputDeviceName()
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, DispatchQueue.main) { [weak self] _, _ in
            guard let self = self else { return }
            let next = self.currentAudioOutputDeviceName()
            guard !next.isEmpty, next != self.lastAudioDeviceName else { return }
            self.lastAudioDeviceName = next
            let lower = next.lowercased()
            let isHeadphones =
                lower.contains("airpods") ||
                lower.contains("headphone") ||
                lower.contains("earbud") ||
                lower.contains("beats") ||
                lower.contains("sony") ||
                lower.contains("bose") ||
                lower.contains("wh-1000") ||
                lower.contains("wf-1000") ||
                lower.contains("buds") ||
                lower.contains("耳机") ||
                lower.contains("外置") ||
                lower.contains("external")
            self.postDaemon(path: "event", payload: [
                "type": "audio_output_changed",
                "source": "macos",
                "device": next,
                "isHeadphones": isHeadphones
            ])
        }
    }

    func buildTimerSubmenu() -> NSMenu {
        let sub = NSMenu()
        let presets: [(String, Int, String)] = [
            ("3 分钟 · 泡面", 180, "泡面好了"),
            ("10 分钟 · 小休", 600, "小休结束"),
            ("25 分钟 · 番茄钟", 1500, "番茄钟"),
            ("45 分钟 · 专注", 2700, "专注时间")
        ]
        for (title, sec, label) in presets {
            let item = NSMenuItem(title: title, action: #selector(actionStartPresetTimer(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = ["seconds": sec, "label": label]
            sub.addItem(item)
        }
        sub.addItem(.separator())
        let custom = NSMenuItem(title: "自定义倒计时…", action: #selector(actionCustomTimer), keyEquivalent: "")
        custom.target = self
        custom.image = sfSymbol("slider.horizontal.3")
        sub.addItem(custom)
        let cancel = NSMenuItem(title: "取消当前倒计时", action: #selector(actionCancelTimer), keyEquivalent: "")
        cancel.target = self
        cancel.image = sfSymbol("xmark.circle")
        sub.addItem(cancel)
        return sub
    }

    func applyScreenShareStealth() {
        panel.sharingType = hideFromScreenShare ? .none : .readOnly
        stealthItem?.state = hideFromScreenShare ? .on : .off
    }

    private func loadBundledImage(named baseName: String, ext: String = "png", pointSize: NSSize? = nil) -> NSImage? {
        var candidates: [URL] = []
        if let resDir = Bundle.main.resourceURL {
            if ext == "png" {
                candidates.append(resDir.appendingPathComponent("\(baseName)@2x.png"))
            }
            candidates.append(resDir.appendingPathComponent("\(baseName).\(ext)"))
            candidates.append(resDir.appendingPathComponent("assets/\(baseName)@2x.png"))
            candidates.append(resDir.appendingPathComponent("assets/\(baseName).\(ext)"))
        }
        // Dev checkout fallback: build/FanSoule.app -> ../../assets
        let devAssets = Bundle.main.bundleURL
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("assets")
        if ext == "png" {
            candidates.append(devAssets.appendingPathComponent("\(baseName)@2x.png"))
        }
        candidates.append(devAssets.appendingPathComponent("\(baseName).\(ext)"))

        for url in candidates where FileManager.default.fileExists(atPath: url.path) {
            if let img = NSImage(contentsOf: url) {
                if let sz = pointSize {
                    img.size = sz
                }
                img.isTemplate = false
                return img
            }
        }
        return nil
    }

    func setupMenuBar() {
        if let appIcon = loadBundledImage(named: "AppIcon", ext: "icns") ?? loadBundledImage(named: "logo", ext: "png") {
            NSApp.applicationIconImage = appIcon
        }
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            if let avatar = loadBundledImage(named: "menubar-icon", ext: "png", pointSize: NSSize(width: 18, height: 18)) {
                button.image = avatar
                button.title = ""
            } else if let icon = sfSymbol("wineglass.fill", size: 14) {
                button.image = icon
                button.title = ""
            } else {
                button.title = "🍷"
            }
            button.toolTip = "梵醺儿 (Fan Soule)"
        }

        let menu = NSMenu()
        let titleItem = NSMenuItem(title: "梵醺儿", action: nil, keyEquivalent: "")
        titleItem.isEnabled = false
        if let miniLogo = loadBundledImage(named: "logo", ext: "png", pointSize: NSSize(width: 16, height: 16)) {
            titleItem.image = miniLogo
        }
        menu.addItem(titleItem)
        menu.addItem(.separator())

        // Anchor mode submenu
        let modeSubmenu = NSMenu()
        let modeConfigs: [(AnchorMode, String)] = [
            (.focused, "跟随聚焦窗口"),
            (.kitty, "仅贴 Kitty 窗口"),
            (.edgeRight, "屏幕右侧边缘"),
            (.dockBottom, "屏幕底部 Dock 上沿"),
            (.free, "自由拖拽")
        ]
        for (mode, label) in modeConfigs {
            let item = NSMenuItem(title: label, action: #selector(selectMode(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = mode.rawValue
            item.state = (mode == anchorMode) ? .on : .off
            modeSubmenu.addItem(item)
            modeItems[mode] = item
        }
        let modeMenuItem = NSMenuItem(title: "停靠模式", action: nil, keyEquivalent: "")
        modeMenuItem.image = sfSymbol("macwindow")
        modeMenuItem.submenu = modeSubmenu
        menu.addItem(modeMenuItem)

        // In-window position submenu
        let edgeMenuItem = NSMenuItem(title: "窗口内位置", action: nil, keyEquivalent: "")
        edgeMenuItem.image = sfSymbol("rectangle.inset.filled")
        edgeMenuItem.submenu = buildWindowEdgeSubmenu(trackItems: true)
        menu.addItem(edgeMenuItem)

        // Fullscreen policy submenu
        let fsSubmenu = NSMenu()
        let fsConfigs: [(FullscreenPolicy, String)] = [
            (.bottomPeek, "底边缩头探头"),
            (.sidePeek, "右侧横向探头"),
            (.hide, "自动隐藏")
        ]
        for (policy, label) in fsConfigs {
            let item = NSMenuItem(title: label, action: #selector(selectFullscreenPolicy(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = policy.rawValue
            item.state = (policy == fullscreenPolicy) ? .on : .off
            fsSubmenu.addItem(item)
            fullscreenItems[policy] = item
        }
        let fsMenuItem = NSMenuItem(title: "全屏时", action: nil, keyEquivalent: "")
        fsMenuItem.image = sfSymbol("arrow.up.left.and.arrow.down.right")
        fsMenuItem.submenu = fsSubmenu
        menu.addItem(fsMenuItem)

        // Scale submenu
        let scaleSubmenu = NSMenu()
        for (sc, label) in [(CGFloat(0.75), "小 (75%)"), (CGFloat(1.0), "标准 (100%)"), (CGFloat(1.25), "大 (125%)")] {
            let item = NSMenuItem(title: label, action: #selector(selectScale(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = sc
            item.state = (sc == scaleFactor) ? .on : .off
            scaleSubmenu.addItem(item)
            scaleItems[sc] = item
        }
        let scaleMenuItem = NSMenuItem(title: "缩放比例", action: nil, keyEquivalent: "")
        scaleMenuItem.image = sfSymbol("arrow.up.left.and.down.right.magnifyingglass")
        scaleMenuItem.submenu = scaleSubmenu
        menu.addItem(scaleMenuItem)

        menu.addItem(.separator())

        // Bar & Interactions
        let cocktailMenuItem = NSMenuItem(title: "特调酒单", action: nil, keyEquivalent: "")
        cocktailMenuItem.image = sfSymbol("wineglass")
        cocktailMenuItem.submenu = buildCocktailSubmenu()
        menu.addItem(cocktailMenuItem)

        let drinkItem = NSMenuItem(title: "倒一杯", action: #selector(actionDrink), keyEquivalent: "")
        drinkItem.target = self
        drinkItem.image = sfSymbol("wineglass.fill")
        menu.addItem(drinkItem)

        let soberItem = NSMenuItem(title: "喝水醒酒", action: #selector(actionSober), keyEquivalent: "")
        soberItem.target = self
        soberItem.image = sfSymbol("drop")
        menu.addItem(soberItem)

        let wiggleItem = NSMenuItem(title: "防久坐蠕动", action: #selector(actionWiggle), keyEquivalent: "")
        wiggleItem.target = self
        wiggleItem.image = sfSymbol("figure.walk")
        menu.addItem(wiggleItem)

        let danceItem = NSMenuItem(title: "小电视跳舞", action: #selector(actionDanceTv), keyEquivalent: "")
        danceItem.target = self
        danceItem.image = sfSymbol("tv")
        menu.addItem(danceItem)

        menu.addItem(.separator())

        // Collection, Timer, Music
        let galleryItem = NSMenuItem(title: "表情图鉴与成就", action: #selector(openGalleryWindow), keyEquivalent: "")
        galleryItem.target = self
        galleryItem.image = sfSymbol("photo.on.rectangle.angled")
        menu.addItem(galleryItem)

        let receiptItem = NSMenuItem(title: "今日收工账单", action: #selector(openReceiptWindow), keyEquivalent: "")
        receiptItem.target = self
        receiptItem.image = sfSymbol("doc.text")
        menu.addItem(receiptItem)

        let timerMenuItem = NSMenuItem(title: "倒计时", action: nil, keyEquivalent: "")
        timerMenuItem.image = sfSymbol("timer")
        timerMenuItem.submenu = buildTimerSubmenu()
        menu.addItem(timerMenuItem)

        let musicItem = NSMenuItem(title: "切换音乐联动", action: #selector(actionMusicToggle), keyEquivalent: "")
        musicItem.target = self
        musicItem.image = sfSymbol("music.note")
        menu.addItem(musicItem)

        menu.addItem(.separator())

        // Privacy & Preferences
        let stealth = NSMenuItem(title: "共享屏幕时隐藏", action: #selector(toggleScreenShareStealth), keyEquivalent: "")
        stealth.target = self
        stealth.state = hideFromScreenShare ? .on : .off
        menu.addItem(stealth)
        stealthItem = stealth

        let axItem = NSMenuItem(title: "辅助功能权限…", action: #selector(actionRequestAX), keyEquivalent: "")
        axItem.target = self
        axItem.image = sfSymbol("hand.raised")
        menu.addItem(axItem)

        let settingsItem = NSMenuItem(title: "设置…", action: #selector(openSettingsWindow), keyEquivalent: ",")
        settingsItem.target = self
        settingsItem.image = sfSymbol("gearshape")
        menu.addItem(settingsItem)

        let checkUpdateItem = NSMenuItem(title: "检查更新…", action: #selector(actionCheckForUpdates), keyEquivalent: "")
        checkUpdateItem.target = self
        checkUpdateItem.image = sfSymbol("arrow.triangle.2.circlepath")
        menu.addItem(checkUpdateItem)
        updateMenuItem = checkUpdateItem

        let starItem = NSMenuItem(title: "在 GitHub 上点 Star", action: #selector(actionOpenGitHubStar), keyEquivalent: "")
        starItem.target = self
        starItem.image = sfSymbol("star")
        menu.addItem(starItem)

        menu.addItem(.separator())

        let hideItem = NSMenuItem(title: "隐藏梵醺儿", action: #selector(toggleHide), keyEquivalent: ".")
        hideItem.keyEquivalentModifierMask = [.command, .shift]
        hideItem.image = sfSymbol("eye.slash")
        hideItem.target = self
        menu.addItem(hideItem)
        toggleHideItem = hideItem

        let reloadItem = NSMenuItem(title: "重新加载界面", action: #selector(reloadUI), keyEquivalent: "")
        reloadItem.target = self
        reloadItem.image = sfSymbol("arrow.clockwise")
        menu.addItem(reloadItem)

        menu.addItem(.separator())

        let quitItem = NSMenuItem(title: "退出梵醺儿", action: #selector(quitApp), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
    }

    func setupPanel() {
        let initialRect = NSRect(x: 200, y: 200, width: 640, height: 240)
        panel = PetPanel(
            contentRect: initialRect,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.level = .floating
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false
        panel.sharingType = hideFromScreenShare ? .none : .readOnly

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "fanBridge")
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")

        webView = WKWebView(frame: initialRect, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        panel.contentView = webView
        panel.orderFrontRegardless()
    }

    func loadWebView() {
        var req = URLRequest(url: daemonURL)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        webView.load(req)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        scheduleReload()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        scheduleReload()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        reloadTimer?.invalidate()
        reloadTimer = nil
        pushHostState()
        if let snap = sensorHub?.snapshot {
            pushSensorSnapshot(snap)
        }
    }

    func scheduleReload() {
        reloadTimer?.invalidate()
        reloadTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: false) { [weak self] _ in
            self?.loadWebView()
        }
    }

    // MARK: - JS Bridge
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        switch type {
        case "hitRects":
            if let arr = body["rects"] as? [[String: Any]] {
                var parsed: [HitRect] = []
                for item in arr {
                    if let x = item["x"] as? Double,
                       let y = item["y"] as? Double,
                       let w = item["w"] as? Double,
                       let h = item["h"] as? Double {
                        parsed.append(HitRect(x: CGFloat(x), y: CGFloat(y), w: CGFloat(w), h: CGFloat(h)))
                    }
                }
                self.hitRects = parsed
            }
        case "setWiggle":
            if let active = body["active"] as? Bool {
                if self.isWiggleMode != active {
                    self.isWiggleMode = active
                    self.updatePanelLevel()
                    self.updateWindowPosition(force: true)
                }
            }
        case "setBarMode":
            if let active = body["active"] as? Bool {
                if self.isBarMode != active {
                    self.isBarMode = active
                    if active {
                        let curScr = self.screenForAppKitPoint(NSEvent.mouseLocation)
                        self.barScreenID = self.displayID(of: curScr)
                    } else {
                        self.barScreenID = nil
                        self.panel.allowKeyInput = false
                    }
                    self.updatePanelLevel()
                    self.updateWindowPosition(force: true)
                    if active {
                        self.panel.ignoresMouseEvents = false
                        self.panel.orderFrontRegardless()
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) { [weak self] in
                            self?.webView.evaluateJavaScript("window.__fanBarReady && window.__fanBarReady();", completionHandler: nil)
                        }
                    }
                } else if active {
                    self.webView.evaluateJavaScript("window.__fanBarReady && window.__fanBarReady();", completionHandler: nil)
                }
            }
        case "setChatSpotlight":
            if let active = body["active"] as? Bool {
                if active {
                    self.enterChatSpotlight(capturePrevApp: true)
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) { [weak self] in
                        self?.webView.evaluateJavaScript("window.__fanChatSpotlightReady && window.__fanChatSpotlightReady();", completionHandler: nil)
                    }
                } else if self.isChatSpotlightMode {
                    self.isChatSpotlightMode = false
                    self.chatSpotlightScreenID = nil
                    self.updatePanelLevel()
                    self.updateWindowPosition(force: true)
                }
            }
        case "barInputFocus":
            let focused = (body["focused"] as? Bool) ?? false
            self.panel.allowKeyInput = focused
            if focused {
                self.panel.ignoresMouseEvents = false
                self.panel.orderFrontRegardless()
                NSApp.activate(ignoringOtherApps: true)
                self.panel.makeKey()
            }
        case "setMode":
            if let raw = body["mode"] as? String, let mode = AnchorMode(rawValue: raw) {
                self.applyMode(mode, persist: true)
            }
        case "setFullscreenPolicy":
            if let raw = body["policy"] as? String, let policy = FullscreenPolicy(rawValue: raw) {
                self.applyFullscreenPolicy(policy, persist: true)
            }
        case "openSettings":
            self.openSettingsWindow()
        case "startWindowDrag":
            if let win = self.settingsWindow, let ev = NSApp.currentEvent {
                win.performDrag(with: ev)
            }
        case "openReceipt":
            self.openReceiptWindow()
        case "openRoulette":
            self.openRouletteWindow()
        case "openGallery":
            self.openGalleryWindow()
        case "orderCocktail":
            if let cid = body["cocktailId"] as? String {
                self.postDaemon(path: "bar/order", payload: ["cocktailId": cid])
            }
        case "showContextMenu":
            self.showNativeContextMenu()
        case "chatClose":
            let restore = (body["restoreFocus"] as? Bool) ?? true
            self.closeQuickChat(restoreFocus: restore)
        case "focusWindow":
            if let target = body["target"] as? [String: Any] {
                let hints = (target["appHints"] as? [String]) ?? []
                let bundleId = target["bundleId"] as? String
                let titleHint = target["titleHint"] as? String
                self.focusTargetWindow(appHints: hints, bundleId: bundleId, titleHint: titleHint)
            }
        case "playSound":
            let soundName = (body["name"] as? String) ?? "Glass"
            if let snd = NSSound(named: NSSound.Name(soundName)) {
                snd.volume = 0.35
                snd.play()
            }
        case "musicPlaying":
            let playing = (body["playing"] as? Bool) ?? false
            self.setAudioMeterActive(playing)
        case "requestAX":
            self.actionRequestAX()
        case "requestScreenCapture":
            _ = CGRequestScreenCaptureAccess()
            if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture") {
                NSWorkspace.shared.open(url)
            }
        case "openAudioPrivacy":
            if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture") {
                NSWorkspace.shared.open(url)
            }
        case "openFdaPrivacy":
            if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles") {
                NSWorkspace.shared.open(url)
            }
        case "revealApp":
            self.actionRevealApp()
        case "openExternalUrl":
            if let raw = body["url"] as? String,
               (raw.hasPrefix("https://") || raw.hasPrefix("http://")),
               let url = URL(string: raw) {
                NSWorkspace.shared.open(url)
            }
        case "updateState":
            let hasUpdate = (body["hasUpdate"] as? Bool) ?? false
            let latest = (body["latestVersion"] as? String) ?? ""
            DispatchQueue.main.async { [weak self] in
                if hasUpdate && !latest.isEmpty {
                    self?.updateMenuItem?.title = "发现新版本 v\(latest)…"
                } else {
                    self?.updateMenuItem?.title = "检查更新…"
                }
            }
        case "restartForUpdate":
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
                self?.quitApp()
            }
        case "applySettings":
            if let s = body["settings"] as? [String: Any] {
                var needsMove = false
                if let rawMode = s["anchorMode"] as? String, let mode = AnchorMode(rawValue: rawMode), mode != self.anchorMode {
                    self.anchorMode = mode
                    self.tempFreeOrigin = nil
                    for (m, item) in self.modeItems { item.state = (m == mode) ? .on : .off }
                    needsMove = true
                }
                if let rawEdge = s["windowEdge"] as? String, let edge = WindowEdge(rawValue: rawEdge), edge != self.windowEdge {
                    self.windowEdge = edge
                    for (e, item) in self.windowEdgeItems { item.state = (e == edge) ? .on : .off }
                    needsMove = true
                }
                if let ry = s["windowRightYRatio"] as? Double {
                    let nextRy = CGFloat(min(0.88, max(0.05, ry)))
                    if abs(nextRy - self.windowRightYRatio) > 0.01 {
                        self.windowRightYRatio = nextRy
                        needsMove = true
                    }
                }
                if let rawFs = s["fullscreenPolicy"] as? String, let policy = FullscreenPolicy(rawValue: rawFs), policy != self.fullscreenPolicy {
                    self.fullscreenPolicy = policy
                    for (p, item) in self.fullscreenItems { item.state = (p == policy) ? .on : .off }
                    needsMove = true
                }
                if let sc = s["scale"] as? Double {
                    let nextSc = CGFloat(min(1.5, max(0.6, sc)))
                    if abs(nextSc - self.scaleFactor) > 0.01 {
                        self.scaleFactor = nextSc
                        self.webView.pageZoom = nextSc
                        for (k, item) in self.scaleItems { item.state = (abs(k - nextSc) < 0.02) ? .on : .off }
                        needsMove = true
                    }
                }
                if let stealth = s["hideFromScreenShare"] as? Bool, stealth != self.hideFromScreenShare {
                    self.hideFromScreenShare = stealth
                    self.applyScreenShareStealth()
                }
                if let physOn = s["physicalSensorsEnabled"] as? Bool, physOn != self.physicalSensorsEnabled {
                    self.physicalSensorsEnabled = physOn
                    self.sensorHub?.setEnabled(physOn)
                    if let snap = self.sensorHub?.snapshot {
                        self.pushSensorSnapshot(snap)
                    }
                }
                if let spotOn = s["chatSpotlight"] as? Bool {
                    self.chatSpotlightEnabled = spotOn
                }
                if let hk = s["bossHotkey"] as? String, hk != self.bossHotkeySpec {
                    self.applyBossHotkey(hk)
                }
                if let chk = s["chatHotkey"] as? String, chk != self.chatHotkeySpec {
                    self.applyChatHotkey(chk)
                }
                if let jhk = s["jumpHotkey"] as? String, jhk != self.jumpHotkeySpec {
                    self.applyJumpHotkey(jhk)
                }
                if needsMove {
                    self.updateWindowPosition(force: true)
                    self.pushHostState()
                }
            }
        case "dragStart":
            self.isDragging = true
            self.dragStartMouse = NSEvent.mouseLocation
            self.lastDragMouse = self.dragStartMouse
            self.lastDragTime = CACurrentMediaTime()
            self.dragStartOrigin = self.panel.frame.origin
            self.dragOriginMode = self.lastEffectiveMode
            self.dragStartedFree = (self.lastEffectiveMode == "free")
            self.dragLifted = self.dragStartedFree
            self.dragSmoothVx = 0
            self.dragSmoothVy = 0
            self.lastDragSlideSent = .nan
            if let gx = body["grabOffsetFromRight"] as? Double, gx.isFinite {
                self.dragGrabOffsetFromRight = CGFloat(min(260, max(20, gx))) * self.scaleFactor
            } else {
                self.dragGrabOffsetFromRight = 105 * self.scaleFactor
            }
            if let gy = body["grabOffsetFromBottom"] as? Double, gy.isFinite {
                self.dragGrabOffsetFromBottom = CGFloat(min(220, max(16, gy))) * self.scaleFactor
            } else {
                self.dragGrabOffsetFromBottom = 78 * self.scaleFactor
            }
            if let pw = body["petWidth"] as? Double, pw.isFinite {
                self.dragPetWidth = CGFloat(min(300, max(120, pw))) * self.scaleFactor
            } else {
                self.dragPetWidth = 200 * self.scaleFactor
            }
            // Cache right-wall window rect once on dragStart so dragging NEVER queries CGWindowList at 60Hz!
            if self.lastSurfaceKind == "window_right_wall" {
                let ctx = self.inspectScreenContext(primaryHeight: self.primaryDisplayHeight())
                self.dragRightWallRect = (self.anchorMode == .kitty ? ctx.kittyBounds : ctx.frontmostBounds)
            } else {
                self.dragRightWallRect = nil
            }
            self.dragLiftOffsetFromMouse = NSPoint(
                x: self.panel.frame.origin.x - self.dragStartMouse.x,
                y: self.panel.frame.origin.y - self.dragStartMouse.y
            )
            self.targetFrame = nil
            self.panel.ignoresMouseEvents = false
            self.webView.evaluateJavaScript("window.__fanDragStart && window.__fanDragStart();", completionHandler: nil)
        case "dragMove":
            // Driven smoothly at fixed 60Hz by animTimer to avoid duplicate IPC / velocity jitter
            break
        case "dragEnd":
            self.finishActiveDrag()
        case "quit":
            NSApp.terminate(nil)
        default:
            break
        }
    }

    func sendSnapToast(_ text: String) {
        let escaped = text.replacingOccurrences(of: "'", with: "\\'")
        webView.evaluateJavaScript("window.__fanSnapToast && window.__fanSnapToast('\(escaped)');", completionHandler: nil)
    }

    func expandAppAliases(_ hints: [String]) -> [String] {
        let aliasMap: [String: [String]] = [
            "微信": ["WeChat", "微信"],
            "飞书": ["Feishu", "Lark", "飞书"],
            "音乐": ["Music", "音乐"],
            "备忘录": ["Notes", "备忘录"],
            "访达": ["Finder", "访达"],
            "终端": ["kitty", "Ghostty", "WezTerm", "iTerm2", "Terminal"],
            "浏览器": ["Google Chrome", "Safari", "Arc"],
            "chrome": ["Google Chrome"],
            "设置": ["System Settings", "系统设置"],
            "t3": ["T3 Code (Beta)", "T3 Code"],
            "t3code": ["T3 Code (Beta)", "T3 Code"],
            "t3 code": ["T3 Code (Beta)", "T3 Code"],
            "t3 code (beta)": ["T3 Code (Beta)", "T3 Code"]
        ]
        var out: [String] = []
        for h in hints {
            out.append(h)
            if let extras = aliasMap[h.lowercased()] {
                out.append(contentsOf: extras)
            }
        }
        return out
    }

    func focusTargetWindow(appHints: [String], bundleId: String?, titleHint: String?) {
        let running = NSWorkspace.shared.runningApplications.filter { !$0.isTerminated && $0.activationPolicy == .regular }
        let expandedHints = expandAppAliases(appHints)
        var matchedApp: NSRunningApplication? = nil

        if let bid = bundleId, !bid.isEmpty {
            matchedApp = running.first { ($0.bundleIdentifier ?? "").lowercased() == bid.lowercased() }
        }

        if matchedApp == nil {
            for hint in expandedHints {
                let low = hint.lowercased()
                if let exact = running.first(where: { ($0.localizedName ?? "").lowercased() == low }) {
                    matchedApp = exact
                    break
                }
                if let partial = running.first(where: {
                    let name = ($0.localizedName ?? "").lowercased()
                    let bid = ($0.bundleIdentifier ?? "").lowercased()
                    return name.contains(low) || bid.contains(low)
                }) {
                    matchedApp = partial
                    break
                }
            }
        }

        guard let app = matchedApp else { return }
        if app.isHidden {
            app.unhide()
        }

        let raiseExactWindow = {
            if AXIsProcessTrusted() {
                let appEl = AXUIElementCreateApplication(app.processIdentifier)
                var winsRef: AnyObject?
                if AXUIElementCopyAttributeValue(appEl, kAXWindowsAttribute as CFString, &winsRef) == .success,
                   let wins = winsRef as? [AXUIElement], !wins.isEmpty {
                    var bestWin: AXUIElement = wins[0]
                    if let th = titleHint?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(), !th.isEmpty {
                        for w in wins {
                            var tRef: AnyObject?
                            if AXUIElementCopyAttributeValue(w, kAXTitleAttribute as CFString, &tRef) == .success,
                               let title = tRef as? String,
                               title.lowercased().contains(th) {
                                bestWin = w
                                break
                            }
                        }
                    }
                    var minRef: AnyObject?
                    if AXUIElementCopyAttributeValue(bestWin, kAXMinimizedAttribute as CFString, &minRef) == .success,
                       let isMin = minRef as? Bool, isMin {
                        AXUIElementSetAttributeValue(bestWin, kAXMinimizedAttribute as CFString, kCFBooleanFalse)
                    }
                    AXUIElementSetAttributeValue(bestWin, kAXMainAttribute as CFString, kCFBooleanTrue)
                    AXUIElementPerformAction(bestWin, kAXRaiseAction as CFString)
                }
            }
            // Let Fan Soule glide right onto the newly focused window with the user
            self.tempFreeOrigin = nil
            self.followAlpha = 0.30
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) { [weak self] in
                self?.updateWindowPosition(force: true)
            }
        }

        // macOS 14+ cooperative activation ignores activateIgnoringOtherApps from inactive accessory apps;
        // NSWorkspace.openApplication goes through LaunchServices and reliably switches Spaces & focuses the app!
        if let bundleURL = app.bundleURL {
            let cfg = NSWorkspace.OpenConfiguration()
            cfg.activates = true
            NSWorkspace.shared.openApplication(at: bundleURL, configuration: cfg) { _, _ in
                DispatchQueue.main.async {
                    raiseExactWindow()
                }
            }
        } else {
            app.activate()
            raiseExactWindow()
        }
    }

    func findSnapWindowEdge(petCenterX: CGFloat, petBottomY: CGFloat, mouse: NSPoint, primaryH: CGFloat) -> (owner: String, rect: CGRect, edge: WindowEdge)? {
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
            return nil
        }
        let selfPid = ProcessInfo.processInfo.processIdentifier
        let snapTol: CGFloat = 88

        for win in list {
            let layer = (win[kCGWindowLayer as String] as? Int) ?? -1
            guard layer == 0 else { continue }
            if let pid = win[kCGWindowOwnerPID as String] as? pid_t, pid == selfPid { continue }
            guard let owner = win[kCGWindowOwnerName as String] as? String else { continue }
            let low = owner.lowercased()
            if low == "fansoule" || low == "梵醺儿桌宠" || low == "window server" || low == "dock" || low == "control center" || low == "systemuiserver" || low == "notification center" || low == "通知中心" {
                continue
            }
            guard let bd = win[kCGWindowBounds as String] as? [String: Any],
                  let r = CGRect(dictionaryRepresentation: bd as CFDictionary),
                  r.width >= 260, r.height >= 160 else { continue }

            let winTopAppKit = primaryH - r.origin.y
            let winBottomAppKit = primaryH - (r.origin.y + r.height)
            let withinX = (petCenterX >= r.minX - 48 && petCenterX <= r.maxX + 48) || (mouse.x >= r.minX - 32 && mouse.x <= r.maxX + 32)
            let withinY = (mouse.y >= winBottomAppKit - 24 && mouse.y <= winTopAppKit + 24)

            if withinX {
                if abs(petBottomY - winTopAppKit) <= snapTol || abs(mouse.y - winTopAppKit) <= snapTol {
                    return (owner, r, .top)
                }
                if abs(petBottomY - winBottomAppKit) <= snapTol || abs(mouse.y - winBottomAppKit) <= snapTol {
                    return (owner, r, .bottom)
                }
            }
            // Right inner edge of the window (vertical sideways wall-peek inside the window!)
            if withinY && (abs(mouse.x - r.maxX) <= 78 || abs(petCenterX - r.maxX) <= 78) {
                return (owner, r, .right)
            }
        }
        return nil
    }

    func stepActiveDrag() {
        guard isDragging else { return }
        if (NSEvent.pressedMouseButtons & 1) == 0 {
            finishActiveDrag()
            return
        }
        let now = NSEvent.mouseLocation
        let nowT = CACurrentMediaTime()
        let dt = max(0.012, min(0.05, nowT - lastDragTime))
        let rawVx = (now.x - lastDragMouse.x) / CGFloat(dt)
        let rawVy = (now.y - lastDragMouse.y) / CGFloat(dt)
        lastDragMouse = now
        lastDragTime = nowT

        // Low-pass filter velocity so drag tilt is silky-smooth instead of oscillating every frame
        dragSmoothVx = dragSmoothVx * 0.68 + rawVx * 0.32
        dragSmoothVy = dragSmoothVy * 0.68 + rawVy * 0.32

        let dx = now.x - dragStartMouse.x
        let dy = now.y - dragStartMouse.y
        let scr = screenForAppKitPoint(now)
        let bounds = isInFullscreen ? scr.frame : scr.visibleFrame

        let isWideBarOrigin = (dragOriginMode == "focused_bar" || dragOriginMode == "kitty_bar" || dragOriginMode == "dock_bottom")

        if !dragLifted && isWideBarOrigin && abs(dy) < 62 {
            // Smooth horizontal slide along window/Dock edge; skip redundant IPC when dx unchanged
            if lastDragSlideSent.isNaN || abs(dx - lastDragSlideSent) >= 0.4 || abs(dragSmoothVx) > 8 {
                lastDragSlideSent = dx
                let js = String(
                    format: "window.__fanSlideOnBar && window.__fanSlideOnBar(%.1f); window.__fanDragVel && window.__fanDragVel(%.1f, %.1f);",
                    Double(dx), Double(dragSmoothVx), Double(dragSmoothVy)
                )
                webView.evaluateJavaScript(js, completionHandler: nil)
            }
            return
        } else if !dragLifted && dragOriginMode == "fullscreen_bottom_peek" && dy < 110 {
            let maxX = max(bounds.minX, bounds.maxX - panel.frame.width)
            let clampedX = min(max(dragStartOrigin.x + dx, bounds.minX), maxX)
            let span = max(1, maxX - bounds.minX)
            bottomXRatio = min(max((clampedX - bounds.minX) / span, 0.0), 1.0)
            panel.setFrameOrigin(NSPoint(x: round(clampedX), y: round(bounds.minY)))
        } else if !dragLifted && (dragOriginMode == "fullscreen_side_peek" || dragOriginMode == "edge_right") && dx > -100 {
            if lastSurfaceKind == "window_right_wall" {
                let clampedY = min(max(dragStartOrigin.y + dy, bounds.minY + 8), bounds.maxY - panel.frame.height - 8)
                if let br = dragRightWallRect {
                    let primaryH = primaryDisplayHeight()
                    let winBottom = primaryH - (br.origin.y + br.height)
                    let span = max(1, br.height - panel.frame.height)
                    let boundedY = min(max(clampedY, winBottom), winBottom + span)
                    windowRightYRatio = min(max((boundedY - winBottom) / span, 0.05), 0.88)
                    panel.setFrameOrigin(NSPoint(x: round(min(bounds.maxX, br.maxX) - panel.frame.width), y: round(boundedY)))
                } else {
                    panel.setFrameOrigin(NSPoint(x: round(panel.frame.origin.x), y: round(clampedY)))
                }
            } else {
                let clampedY = min(max(dragStartOrigin.y + dy, bounds.minY + 12), bounds.maxY - panel.frame.height - 12)
                let span = max(1, bounds.height - panel.frame.height)
                edgeYRatio = min(max((clampedY - bounds.minY) / span, 0.04), 0.88)
                panel.setFrameOrigin(NSPoint(x: round(bounds.maxX - panel.frame.width), y: round(clampedY)))
            }
        } else {
            // Deliberately lifted off the edge: float smoothly under cursor with ZERO patrolX snap-back!
            if !dragLifted {
                dragLifted = true
                let w: CGFloat = round(450 * scaleFactor)
                let h: CGFloat = round(320 * scaleFactor)
                let liftOrigin = NSPoint(
                    x: round(now.x - w + 12 * scaleFactor + dragGrabOffsetFromRight),
                    y: round(now.y - dragGrabOffsetFromBottom)
                )
                dragLiftOffsetFromMouse = NSPoint(x: liftOrigin.x - now.x, y: liftOrigin.y - now.y)
                webView.evaluateJavaScript("window.__fanDragLift && window.__fanDragLift();", completionHandler: nil)
                panel.setFrame(NSRect(origin: liftOrigin, size: NSSize(width: w, height: h)), display: true)
                setEffectiveMode("free", hasSupport: false, surface: "none")
            } else {
                let nextOrigin = NSPoint(
                    x: round(now.x + dragLiftOffsetFromMouse.x),
                    y: round(now.y + dragLiftOffsetFromMouse.y)
                )
                if abs(nextOrigin.x - panel.frame.origin.x) >= 0.5 || abs(nextOrigin.y - panel.frame.origin.y) >= 0.5 {
                    panel.setFrameOrigin(nextOrigin)
                }
            }
        }

        if abs(dragSmoothVx) > 6 || abs(dragSmoothVy) > 6 {
            let js = String(format: "window.__fanDragVel && window.__fanDragVel(%.1f, %.1f);", Double(dragSmoothVx), Double(dragSmoothVy))
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    func finishActiveDrag() {
        guard isDragging else { return }
        isDragging = false
        webView.evaluateJavaScript("window.__fanDragEnd && window.__fanDragEnd();", completionHandler: nil)

        // If user just slid her smoothly along her existing edge/bezel, persist & stay cleanly attached!
        if !dragLifted {
            if lastSurfaceKind == "window_right_wall" {
                postDaemon(path: "settings", payload: ["windowRightYRatio": Double(windowRightYRatio)])
                updateWindowPosition(force: true)
            } else if dragOriginMode == "fullscreen_bottom_peek" || dragOriginMode == "fullscreen_side_peek" || dragOriginMode == "edge_right" {
                updateWindowPosition(force: true)
            }
            return
        }

        let mouse = NSEvent.mouseLocation
        let scr = screenForAppKitPoint(mouse)
        let bounds = isInFullscreen ? scr.frame : scr.visibleFrame
        let pf = panel.frame
        let petCenterX = pf.maxX - 105 * scaleFactor
        let petBottomY = pf.minY

        // 0. Magnetic snap onto ANY visible window's TOP, BOTTOM, or RIGHT edge (checked first so dragging inside a window stays in-window!)
        if !isInFullscreen {
            let primaryH = primaryDisplayHeight()
            if let hit = findSnapWindowEdge(petCenterX: petCenterX, petBottomY: petBottomY, mouse: mouse, primaryH: primaryH) {
                let winBottomAppKit = primaryH - (hit.rect.origin.y + hit.rect.height)
                let nearScreenRight = (hit.edge == .right && mouse.x >= bounds.maxX - 42)
                let nearScreenBottom = (hit.edge == .bottom && mouse.y <= bounds.minY + 34 && winBottomAppKit <= bounds.minY + 24)
                if !nearScreenRight && !nearScreenBottom {
                    tempFreeOrigin = nil
                    pinnedScreenID = nil
                    let isKittyHit = hit.owner.lowercased().contains("kitty")
                    let nextMode: AnchorMode = (anchorMode == .kitty && isKittyHit) ? .kitty : .focused
                    if hit.edge == .right {
                        let span = max(1, hit.rect.height - round(320 * scaleFactor))
                        windowRightYRatio = min(max((pf.minY - winBottomAppKit) / span, 0.05), 0.88)
                        applyWindowEdge(.right, persist: true)
                        postDaemon(path: "settings", payload: ["windowRightYRatio": Double(windowRightYRatio)])
                        applyMode(nextMode, persist: true)
                        sendSnapToast("➡️ 贴到窗口右边探头啦～（上下可拖）")
                    } else {
                        let minW: CGFloat = isKittyHit ? 460 : 420
                        let barW = min(max(hit.rect.width, minW), bounds.width)
                        let clampedX = min(max(hit.rect.origin.x, bounds.minX), bounds.maxX - barW)
                        let padX = 12 * scaleFactor
                        let usable = max(1, barW - dragPetWidth - padX * 2)
                        let petLeftX = petCenterX - dragPetWidth * 0.5
                        let ratio = min(max((petLeftX - (clampedX + padX)) / usable, 0.0), 1.0)
                        // Set JS preferredXRatio BEFORE resizing window so resize handler snaps cleanly without flashing right!
                        let js = String(format: "window.__fanSnapRatio && window.__fanSnapRatio(%.4f);", Double(ratio))
                        webView.evaluateJavaScript(js, completionHandler: nil)
                        applyWindowEdge(hit.edge, persist: true)
                        postDaemon(path: "settings", payload: ["windowXRatio": Double(ratio)])
                        applyMode(nextMode, persist: true)
                        sendSnapToast(hit.edge == .bottom ? "⬇️ 坐到窗口底边啦～（左右可拖）" : "⬆️ 爬回窗口顶沿啦～（左右可拖）")
                    }
                    return
                }
            }
        }

        // 1. Magnetic snap to right screen bezel (90° sideways wall peek)
        if mouse.x >= bounds.maxX - 96 || pf.maxX >= bounds.maxX - 36 {
            tempFreeOrigin = nil
            pinnedScreenID = displayID(of: scr)
            let span = max(1, bounds.height - round(290 * scaleFactor))
            edgeYRatio = min(max((pf.minY - bounds.minY) / span, 0.04), 0.88)
            if isInFullscreen {
                applyFullscreenPolicy(.sidePeek, persist: true)
            } else {
                applyMode(.edgeRight, persist: true)
            }
            sendSnapToast("🧱 贴到右墙边探头啦～")
            return
        }

        // 2. Magnetic snap to bottom screen bezel / Dock
        if mouse.y <= bounds.minY + 90 || petBottomY <= bounds.minY + 64 {
            tempFreeOrigin = nil
            pinnedScreenID = displayID(of: scr)
            if isInFullscreen {
                let w: CGFloat = round(340 * scaleFactor)
                let span = max(1, bounds.width - w)
                bottomXRatio = min(max((pf.minX - bounds.minX) / span, 0.0), 1.0)
                applyFullscreenPolicy(.bottomPeek, persist: true)
            } else {
                let dockW = round(min(920, bounds.width * 0.72))
                let dockMinX = round(bounds.midX - dockW / 2)
                let ratio = min(max((petCenterX - dockMinX) / max(1, dockW), 0.0), 1.0)
                applyMode(.dockBottom, persist: true)
                let js = String(format: "window.__fanSnapRatio && window.__fanSnapRatio(%.3f);", Double(ratio))
                webView.evaluateJavaScript(js, completionHandler: nil)
            }
            sendSnapToast("⚓ 坐回屏幕底边啦～")
            return
        }

        // 3. Fallback: if near a window edge at the screen edge, still snap onto the window cleanly!
        if !isInFullscreen {
            let primaryH = primaryDisplayHeight()
            if let hit = findSnapWindowEdge(petCenterX: petCenterX, petBottomY: petBottomY, mouse: mouse, primaryH: primaryH) {
                tempFreeOrigin = nil
                pinnedScreenID = nil
                let ratio = min(max((petCenterX - hit.rect.minX) / max(1, hit.rect.width), 0.0), 1.0)
                let isKittyHit = hit.owner.lowercased().contains("kitty")
                let nextMode: AnchorMode = (anchorMode == .kitty && isKittyHit) ? .kitty : .focused
                applyWindowEdge(hit.edge, persist: true)
                applyMode(nextMode, persist: true)
                let js = String(format: "window.__fanSnapRatio && window.__fanSnapRatio(%.3f);", Double(ratio))
                webView.evaluateJavaScript(js, completionHandler: nil)
                sendSnapToast("🎯 爬回窗口边边啦～")
                return
            }
        }

        // 4. Dropped in mid-air:
        //    - If user explicitly chose permanent `.free` mode, stay there permanently.
        //    - Otherwise, perch temporarily on the mini bar counter WITHOUT overwriting anchorMode,
        //      and automatically glide back when user switches windows/apps or enters fullscreen!
        if anchorMode == .free {
            freeOrigin = pf.origin
            tempFreeOrigin = nil
            return
        }

        tempFreeOrigin = pf.origin
        tempFreeSetAt = CACurrentMediaTime()
        let ctx = inspectScreenContext(primaryHeight: primaryDisplayHeight())
        tempFreeWindowId = ctx.frontmostWindowId
        sendSnapToast("🍷 先在这小吧台歇会儿，你切窗口我就跟过去～")
    }

    // MARK: - Window Tracking, Smooth Animation & Cursor Sensing
    func startTrackingTimers() {
        // Real-time 25Hz focused-window tracking so moving/switching windows feels instant
        let tTrack = Timer(timeInterval: 0.04, repeats: true) { [weak self] _ in
            self?.updateWindowPosition(force: false)
        }
        RunLoop.main.add(tTrack, forMode: .common)
        trackTimer = tTrack

        let tAnim = Timer(timeInterval: 1.0 / 60.0, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            self.animTickCount &+= 1
            if self.isDragging {
                self.stepActiveDrag()
            } else {
                self.tickSmoothFrame()
            }
            if !self.isDragging && (self.animTickCount & 1) == 0 {
                self.updateHitTestAndCursor()
            }
        }
        RunLoop.main.add(tAnim, forMode: .common)
        animTimer = tAnim

        // Lightweight system idle-time sensor + T3 Code Dock badge watcher (every 2s)
        let tIdle = Timer(timeInterval: 2.0, repeats: true) { [weak self] _ in
            self?.reportUserIdleState()
            self?.pollT3CodeDockBadge()
        }
        RunLoop.main.add(tIdle, forMode: .common)
        idleTimer = tIdle
    }

    func pollT3CodeDockBadge() {
        guard AXIsProcessTrusted() else { return }
        let t3Running = NSWorkspace.shared.runningApplications.contains { app in
            let bid = (app.bundleIdentifier ?? "").lowercased()
            let name = (app.localizedName ?? "").lowercased()
            return !app.isTerminated && (bid == "com.t3tools.t3code" || name.contains("t3 code"))
        }
        guard t3Running else {
            lastT3BadgeSeeded = false
            lastT3BadgeCount = 0
            return
        }
        guard let dockApp = NSWorkspace.shared.runningApplications.first(where: { $0.bundleIdentifier == "com.apple.dock" }) else {
            return
        }
        let dockEl = AXUIElementCreateApplication(dockApp.processIdentifier)
        var childrenRef: AnyObject?
        guard AXUIElementCopyAttributeValue(dockEl, kAXChildrenAttribute as CFString, &childrenRef) == .success,
              let children = childrenRef as? [AXUIElement] else { return }

        var foundBadge = 0
        var foundTile = false
        for child in children {
            var roleRef: AnyObject?
            if AXUIElementCopyAttributeValue(child, kAXRoleAttribute as CFString, &roleRef) == .success,
               (roleRef as? String) == "AXList" {
                var itemsRef: AnyObject?
                if AXUIElementCopyAttributeValue(child, kAXChildrenAttribute as CFString, &itemsRef) == .success,
                   let items = itemsRef as? [AXUIElement] {
                    for item in items {
                        var titleRef: AnyObject?
                        if AXUIElementCopyAttributeValue(item, kAXTitleAttribute as CFString, &titleRef) == .success,
                           let title = titleRef as? String,
                           title.lowercased().contains("t3 code") {
                            foundTile = true
                            var labelRef: AnyObject?
                            if AXUIElementCopyAttributeValue(item, "AXStatusLabel" as CFString, &labelRef) == .success,
                               let statusStr = labelRef as? String {
                                let trimmed = statusStr.trimmingCharacters(in: .whitespacesAndNewlines)
                                if let n = Int(trimmed) {
                                    foundBadge = n
                                } else if !trimmed.isEmpty {
                                    foundBadge = 1
                                }
                            }
                            break
                        }
                    }
                }
            }
            if foundTile { break }
        }
        guard foundTile else { return }

        if !lastT3BadgeSeeded {
            lastT3BadgeSeeded = true
            lastT3BadgeCount = foundBadge
            return
        }
        if foundBadge > lastT3BadgeCount {
            let delta = foundBadge - lastT3BadgeCount
            lastT3BadgeCount = foundBadge
            postDaemon(path: "event", payload: [
                "type": "t3code_badge",
                "source": "macos",
                "badgeCount": foundBadge,
                "delta": delta,
                "app": "T3 Code (Beta)",
                "bundleId": "com.t3tools.t3code"
            ])
        } else if foundBadge < lastT3BadgeCount {
            lastT3BadgeCount = foundBadge
            if foundBadge == 0 {
                postDaemon(path: "event", payload: [
                    "type": "t3code_badge_cleared",
                    "source": "macos"
                ])
            }
        }
    }

    func reportUserIdleState() {
        let anyEvent = CGEventType(rawValue: ~0)!
        let idleSec = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: anyEvent)
        guard idleSec.isFinite && idleSec >= 0 && idleSec < 86400 else { return }
        let prev = lastReportedIdleSec
        lastReportedIdleSec = idleSec
        postDaemon(path: "event", payload: [
            "type": "user_activity",
            "source": "macos",
            "idleSec": round(idleSec * 10) / 10,
            "prevIdleSec": round(prev * 10) / 10
        ])
    }

    func tickSmoothFrame() {
        if isDragging || isHiddenPet || isAutoHiddenForFullscreen { return }
        guard let target = targetFrame else { return }
        let cur = panel.frame
        if framesApproxEqual(cur, target, eps: 0.8) {
            if !framesApproxEqual(cur, target, eps: 0.1) {
                panel.setFrame(target, display: true)
            }
            targetFrame = nil
            return
        }
        let sizeDiff = abs(cur.width - target.width) + abs(cur.height - target.height)
        let curScreen = screenForAppKitPoint(NSPoint(x: cur.midX, y: cur.midY))
        let targetScreen = screenForAppKitPoint(NSPoint(x: target.midX, y: target.midY))
        let switchingMonitors = (displayID(of: curScreen) != displayID(of: targetScreen))
        if sizeDiff > 320 || switchingMonitors {
            panel.setFrame(target, display: true)
            if switchingMonitors && !isHiddenPet && !isAutoHiddenForFullscreen {
                panel.orderFrontRegardless()
            }
            targetFrame = nil
            return
        }
        let alpha = followAlpha
        let next = NSRect(
            x: cur.origin.x + (target.origin.x - cur.origin.x) * alpha,
            y: cur.origin.y + (target.origin.y - cur.origin.y) * alpha,
            width: cur.size.width + (target.size.width - cur.size.width) * alpha,
            height: cur.size.height + (target.size.height - cur.size.height) * alpha
        )
        panel.setFrame(next, display: true)
    }

    func updateHitTestAndCursor() {
        if isHiddenPet || isAutoHiddenForFullscreen {
            if !panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = true
            }
            return
        }
        if isDragging {
            if panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = false
            }
            return
        }
        let mouse = NSEvent.mouseLocation
        let frame = panel.frame

        let localX = mouse.x - frame.origin.x
        let localY = frame.size.height - (mouse.y - frame.origin.y)
        let inside = frame.contains(mouse)

        if !inside {
            if !panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = true
            }
        } else if isBarMode || isChatSpotlightMode {
            // Keep the bar or center chat spotlight seamlessly interactive (zero hover/click flicker!)
            if panel.ignoresMouseEvents {
                panel.ignoresMouseEvents = false
            }
        } else {
            var hit = false
            for r in hitRects {
                if localX >= r.x && localX <= (r.x + r.w) && localY >= r.y && localY <= (r.y + r.h) {
                    hit = true
                    break
                }
            }
            if panel.ignoresMouseEvents == hit {
                panel.ignoresMouseEvents = !hit
            }
        }

        let movedDist = hypot(mouse.x - lastCursorSent.x, mouse.y - lastCursorSent.y)
        if movedDist >= 2.0 || inside != cursorInsidePanel {
            let nowT = CACurrentMediaTime()
            let dt = max(0.016, nowT - lastCursorTime)
            let vx = (mouse.x - lastCursorSent.x) / CGFloat(dt)
            let vy = -(mouse.y - lastCursorSent.y) / CGFloat(dt)
            lastCursorSent = mouse
            lastCursorTime = nowT
            cursorInsidePanel = inside

            let js = String(
                format: "window.__fanCursor && window.__fanCursor(%.1f, %.1f, %.0f, %.0f, %@);",
                Double(localX), Double(localY), Double(vx), Double(vy), inside ? "true" : "false"
            )
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    func displayID(of screen: NSScreen) -> CGDirectDisplayID {
        if let num = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber {
            return CGDirectDisplayID(num.uint32Value)
        }
        return CGMainDisplayID()
    }

    func screen(forDisplayID id: CGDirectDisplayID?) -> NSScreen? {
        guard let id = id else { return nil }
        return NSScreen.screens.first { displayID(of: $0) == id }
    }

    func primaryDisplayHeight() -> CGFloat {
        // CoreGraphics / AX coordinates are ALWAYS relative to the display whose AppKit origin is (0, 0).
        if let primary = NSScreen.screens.first(where: { abs($0.frame.origin.x) < 0.5 && abs($0.frame.origin.y) < 0.5 }) {
            return primary.frame.height
        }
        let cgH = CGDisplayBounds(CGMainDisplayID()).height
        if cgH > 0 { return cgH }
        return NSScreen.screens.first?.frame.height ?? 900
    }

    func nearestScreen(toAppKitPoint pt: NSPoint) -> NSScreen {
        let screens = NSScreen.screens
        guard let first = screens.first else {
            return NSScreen.main!
        }
        var best = first
        var bestDistSq = CGFloat.greatestFiniteMagnitude
        for s in screens {
            if s.frame.contains(pt) {
                return s
            }
            let cx = min(max(pt.x, s.frame.minX), s.frame.maxX)
            let cy = min(max(pt.y, s.frame.minY), s.frame.maxY)
            let dSq = (pt.x - cx) * (pt.x - cx) + (pt.y - cy) * (pt.y - cy)
            if dSq < bestDistSq {
                bestDistSq = dSq
                best = s
            }
        }
        return best
    }

    func screenContaining(cgPoint: CGPoint, primaryHeight: CGFloat) -> NSScreen {
        let appKitPoint = NSPoint(x: cgPoint.x, y: primaryHeight - cgPoint.y)
        return nearestScreen(toAppKitPoint: appKitPoint)
    }

    func screenContaining(cgRect: CGRect, primaryHeight: CGFloat) -> NSScreen {
        let appKitRect = NSRect(
            x: cgRect.origin.x,
            y: primaryHeight - (cgRect.origin.y + cgRect.height),
            width: cgRect.width,
            height: cgRect.height
        )
        var bestScreen: NSScreen? = nil
        var bestArea: CGFloat = 0
        for s in NSScreen.screens {
            let inter = s.frame.intersection(appKitRect)
            if !inter.isNull && !inter.isEmpty {
                let area = inter.width * inter.height
                if area > bestArea {
                    bestArea = area
                    bestScreen = s
                }
            }
        }
        if let best = bestScreen {
            return best
        }
        return nearestScreen(toAppKitPoint: NSPoint(x: appKitRect.midX, y: appKitRect.midY))
    }

    func isCGPointOnAnyScreen(_ cgPoint: CGPoint, primaryHeight: CGFloat) -> Bool {
        let appKitPoint = NSPoint(x: cgPoint.x, y: primaryHeight - cgPoint.y)
        return NSScreen.screens.contains { $0.frame.insetBy(dx: -4, dy: -4).contains(appKitPoint) }
    }

    func screenForAppKitPoint(_ pt: NSPoint) -> NSScreen {
        return nearestScreen(toAppKitPoint: pt)
    }

    func axFocusedWindowInfo(pid: pid_t) -> (rect: CGRect, title: String)? {
        guard AXIsProcessTrusted() else { return nil }
        let appEl = AXUIElementCreateApplication(pid)

        func readWindow(_ attr: String) -> (rect: CGRect, title: String)? {
            var winRef: AnyObject?
            guard AXUIElementCopyAttributeValue(appEl, attr as CFString, &winRef) == .success,
                  let winObj = winRef else { return nil }
            let winEl = winObj as! AXUIElement
            var posRef: AnyObject?
            var sizeRef: AnyObject?
            guard AXUIElementCopyAttributeValue(winEl, kAXPositionAttribute as CFString, &posRef) == .success,
                  AXUIElementCopyAttributeValue(winEl, kAXSizeAttribute as CFString, &sizeRef) == .success,
                  let pVal = posRef, let sVal = sizeRef else { return nil }
            var pt = CGPoint.zero
            var sz = CGSize.zero
            guard AXValueGetValue(pVal as! AXValue, .cgPoint, &pt),
                  AXValueGetValue(sVal as! AXValue, .cgSize, &sz),
                  sz.width >= 180, sz.height >= 120 else { return nil }
            var titleStr = ""
            var titleRef: AnyObject?
            if AXUIElementCopyAttributeValue(winEl, kAXTitleAttribute as CFString, &titleRef) == .success,
               let t = titleRef as? String {
                titleStr = t
            }
            return (CGRect(origin: pt, size: sz), titleStr)
        }

        return readWindow(kAXFocusedWindowAttribute) ?? readWindow(kAXMainWindowAttribute)
    }

    func inspectScreenContext(primaryHeight: CGFloat) -> ScreenContext {
        let cursorScreen = screenForAppKitPoint(NSEvent.mouseLocation)
        var ctx = ScreenContext(frontmostScreen: cursorScreen)

        let frontApp = NSWorkspace.shared.frontmostApplication
        let frontAppPid = frontApp?.processIdentifier
        let frontAppName = frontApp?.localizedName ?? ""
        ctx.frontmostOwner = frontAppName
        ctx.frontmostBundleId = frontApp?.bundleIdentifier ?? ""

        // 1. If Accessibility is granted, read exact focused/main window rect & title for multi-monitor precision
        var axWinInfo: (rect: CGRect, title: String)? = nil
        if let pid = frontAppPid, pid != ProcessInfo.processInfo.processIdentifier {
            axWinInfo = axFocusedWindowInfo(pid: pid)
        }

        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
            if let ax = axWinInfo {
                let finalScr = screenContaining(cgRect: ax.rect, primaryHeight: primaryHeight)
                ctx.frontmostBounds = ax.rect
                ctx.frontmostTitle = ax.title
                ctx.frontmostScreen = finalScr
            }
            return ctx
        }

        struct CandidateWin {
            let id: Int
            let owner: String
            let title: String
            let rect: CGRect
            let scr: NSScreen
        }

        var frontCandidates: [CandidateWin] = []
        var firstRealWindow: CandidateWin? = nil
        var largeOccludingRect: CGRect? = nil

        let selfPid = ProcessInfo.processInfo.processIdentifier
        for win in list {
            let layer = (win[kCGWindowLayer as String] as? Int) ?? -1
            guard layer == 0 else { continue }
            let winPid = win[kCGWindowOwnerPID as String] as? pid_t
            if winPid == selfPid { continue }
            guard let owner = win[kCGWindowOwnerName as String] as? String else { continue }
            let lowerOwner = owner.lowercased()
            if lowerOwner == "fansoule" || lowerOwner == "梵醺儿桌宠" || lowerOwner == "window server" || lowerOwner == "dock" || lowerOwner == "control center" || lowerOwner == "systemuiserver" || lowerOwner == "notification center" || lowerOwner == "通知中心" {
                continue
            }
            let alpha = (win[kCGWindowAlpha as String] as? Double) ?? 1.0
            if alpha < 0.05 { continue }

            guard let boundsDict = win[kCGWindowBounds as String] as? [String: Any],
                  let x = boundsDict["X"] as? CGFloat,
                  let y = boundsDict["Y"] as? CGFloat,
                  let w = boundsDict["Width"] as? CGFloat,
                  let h = boundsDict["Height"] as? CGFloat else { continue }
            if w < 180 || h < 120 { continue }

            let winId = (win[kCGWindowNumber as String] as? Int) ?? 0
            let title = (win[kCGWindowName as String] as? String) ?? ""
            let rect = CGRect(x: x, y: y, width: w, height: h)
            let scr = screenContaining(cgRect: rect, primaryHeight: primaryHeight)
            let cand = CandidateWin(id: winId, owner: owner, title: title, rect: rect, scr: scr)

            if firstRealWindow == nil {
                firstRealWindow = cand
            }

            let pidMatches = (frontAppPid != nil && winPid == frontAppPid)
            let nameMatches = (!frontAppName.isEmpty && lowerOwner == frontAppName.lowercased())
            if frontAppPid == nil || pidMatches || nameMatches {
                frontCandidates.append(cand)
            }

            if lowerOwner == "kitty" && ctx.kittyBounds == nil {
                if let occ = largeOccludingRect {
                    let kittyTopStrip = CGRect(x: rect.minX + 20, y: rect.minY, width: max(40, rect.width - 40), height: 40)
                    if occ.intersects(kittyTopStrip) && occ.width >= rect.width * 0.85 {
                        ctx.kittyOccluded = true
                    }
                }
                if !ctx.kittyOccluded {
                    ctx.kittyBounds = rect
                    ctx.kittyScreen = scr
                }
            } else if largeOccludingRect == nil && (w >= scr.visibleFrame.width * 0.82 && h >= scr.visibleFrame.height * 0.78) {
                largeOccludingRect = rect
            }
        }

        // Choose the EXACT active window across multiple monitors (even when same app has windows on 2+ screens!)
        var chosen: CandidateWin? = nil
        if !frontCandidates.isEmpty {
            if let ax = axWinInfo {
                // Match the CGWindowList entry geometrically closest to the AX focused/main window!
                chosen = frontCandidates.min(by: { a, b in
                    let da = abs(a.rect.origin.x - ax.rect.origin.x) + abs(a.rect.origin.y - ax.rect.origin.y) + abs(a.rect.width - ax.rect.width) + abs(a.rect.height - ax.rect.height)
                    let db = abs(b.rect.origin.x - ax.rect.origin.x) + abs(b.rect.origin.y - ax.rect.origin.y) + abs(b.rect.width - ax.rect.width) + abs(b.rect.height - ax.rect.height)
                    return da < db
                })
            } else if frontCandidates.count > 1 {
                // Without AX: if this app spans multiple monitors, prefer the frontmost window on the monitor under the cursor
                let cursorDisp = displayID(of: cursorScreen)
                let spansMonitors = Set(frontCandidates.map { displayID(of: $0.scr) }).count > 1
                if spansMonitors, let onCursorScr = frontCandidates.first(where: { displayID(of: $0.scr) == cursorDisp }) {
                    chosen = onCursorScr
                } else {
                    chosen = frontCandidates.first
                }
            } else {
                chosen = frontCandidates.first
            }
        } else {
            chosen = firstRealWindow
        }

        if let c = chosen {
            // Only override CG rect with AX rect if AX agrees reasonably (or if no CG match existed)
            let finalRect = axWinInfo?.rect ?? c.rect
            let finalScr = screenContaining(cgRect: finalRect, primaryHeight: primaryHeight)
            ctx.frontmostWindowId = c.id
            ctx.frontmostBounds = finalRect
            if ctx.frontmostOwner.isEmpty || !frontCandidates.isEmpty {
                ctx.frontmostOwner = c.owner
            }
            ctx.frontmostTitle = (!c.title.isEmpty) ? c.title : (axWinInfo?.title ?? "")
            ctx.frontmostScreen = finalScr

            let full = finalScr.frame
            let vis = finalScr.visibleFrame
            let coversFullFrame = (finalRect.width >= full.width - 8 && finalRect.height >= full.height - 8)
            let menuBarHidden = (vis.height >= full.height - 2) && (finalRect.width >= full.width - 20 && finalRect.height >= full.height - 48)
            ctx.isNativeFullscreen = coversFullFrame || menuBarHidden
            ctx.isMaximized = (finalRect.width >= vis.width - 20 && finalRect.height >= vis.height - 28)
        } else if let ax = axWinInfo {
            let finalScr = screenContaining(cgRect: ax.rect, primaryHeight: primaryHeight)
            ctx.frontmostBounds = ax.rect
            ctx.frontmostTitle = ax.title
            ctx.frontmostScreen = finalScr
        }

        return ctx
    }

    func updatePanelLevel() {
        // Keep panel at .floating (level 3) whenever accepting keyboard input so macOS IME candidate
        // windows (~level 19-20) ALWAYS render cleanly on top of the dialog box!
        if panel.allowKeyInput || isChatSpotlightMode {
            panel.level = .floating
        } else if isWiggleMode || isBarMode || isInFullscreen {
            panel.level = .statusBar
        } else {
            panel.level = .floating
        }
    }

    func setAutoHiddenForFullscreen(_ shouldHide: Bool) {
        if isAutoHiddenForFullscreen == shouldHide { return }
        isAutoHiddenForFullscreen = shouldHide
        if isHiddenPet { return }
        if shouldHide {
            panel.orderOut(nil)
        } else {
            panel.orderFrontRegardless()
        }
    }

    func scheduleFrame(_ target: NSRect, force: Bool) {
        let cur = panel.frame
        let curScr = screenForAppKitPoint(NSPoint(x: cur.midX, y: cur.midY))
        let dstScr = screenForAppKitPoint(NSPoint(x: target.midX, y: target.midY))
        let switchingMonitors = (displayID(of: curScr) != displayID(of: dstScr))
        if force || switchingMonitors {
            if !framesApproxEqual(cur, target, eps: 1.0) {
                panel.setFrame(target, display: true)
            }
            if switchingMonitors && !isHiddenPet && !isAutoHiddenForFullscreen {
                panel.orderFrontRegardless()
            }
            targetFrame = nil
        } else if !framesApproxEqual(targetFrame ?? cur, target, eps: 1.2) {
            targetFrame = target
        }
    }

    func applyFullscreenLayout(bounds: NSRect, force: Bool) {
        switch fullscreenPolicy {
        case .hide:
            setAutoHiddenForFullscreen(true)
            setEffectiveMode("fullscreen_hidden", hasSupport: false, surface: "none")
        case .sidePeek:
            setAutoHiddenForFullscreen(false)
            // Sideways -90deg peek with flat-cut waist flush against physical RIGHT bezel!
            let w: CGFloat = round(440 * scaleFactor)
            let h: CGFloat = round(320 * scaleFactor)
            let clampedY = round(bounds.minY + (bounds.height - h) * edgeYRatio)
            let target = NSRect(x: round(bounds.maxX - w), y: clampedY, width: w, height: h)
            scheduleFrame(target, force: force)
            setEffectiveMode("fullscreen_side_peek", hasSupport: false, surface: "side_wall")
        case .bottomPeek:
            setAutoHiddenForFullscreen(false)
            // Upright peek with flat-cut waist flush against physical BOTTOM bezel (window inner bottom)!
            let w: CGFloat = round(450 * scaleFactor)
            let h: CGFloat = round(320 * scaleFactor)
            let span = max(0, bounds.width - w)
            let x = round(bounds.minX + span * bottomXRatio)
            let target = NSRect(x: x, y: round(bounds.minY), width: w, height: h)
            scheduleFrame(target, force: force)
            setEffectiveMode("fullscreen_bottom_peek", hasSupport: true, surface: "window_inner_bottom")
        }
    }

    // Query exact focused text input / dialog box via Accessibility API (if user granted Accessibility)
    func focusedAXBoxBounds(primaryHeight: CGFloat, containerWindow: CGRect?) -> CGRect? {
        guard AXIsProcessTrusted() else { return nil }
        let systemWide = AXUIElementCreateSystemWide()
        var focusedRef: AnyObject?
        let err = AXUIElementCopyAttributeValue(systemWide, kAXFocusedUIElementAttribute as CFString, &focusedRef)
        guard err == .success, let elObj = focusedRef else { return nil }
        let el = elObj as! AXUIElement

        func rectOf(_ elem: AXUIElement) -> CGRect? {
            var posRef: AnyObject?
            var sizeRef: AnyObject?
            guard AXUIElementCopyAttributeValue(elem, kAXPositionAttribute as CFString, &posRef) == .success,
                  AXUIElementCopyAttributeValue(elem, kAXSizeAttribute as CFString, &sizeRef) == .success,
                  let pVal = posRef, let sVal = sizeRef else { return nil }
            var pt = CGPoint.zero
            var sz = CGSize.zero
            guard AXValueGetValue(pVal as! AXValue, .cgPoint, &pt),
                  AXValueGetValue(sVal as! AXValue, .cgSize, &sz) else { return nil }
            return CGRect(origin: pt, size: sz)
        }

        func roleOf(_ elem: AXUIElement) -> String {
            var r: AnyObject?
            if AXUIElementCopyAttributeValue(elem, kAXRoleAttribute as CFString, &r) == .success,
               let s = r as? String { return s }
            return ""
        }

        var current = el
        for _ in 0..<5 {
            let role = roleOf(current)
            let isRealDialogOrInput =
                role == "AXTextArea" ||
                role == "AXTextField" ||
                role == "AXComboBox" ||
                role == "AXSheet" ||
                role == "AXDialog" ||
                role == "AXPopover"
            if isRealDialogOrInput, let r = rectOf(current), r.width >= 200, r.height >= 24, r.height <= 520 {
                // Verify the box lies on a connected monitor (supports left/right AND top/bottom multi-screen!)
                let onAnyMonitor = isCGPointOnAnyScreen(CGPoint(x: r.midX, y: r.midY), primaryHeight: primaryHeight)
                if let win = containerWindow {
                    let expandedWin = win.insetBy(dx: -16, dy: -16)
                    if expandedWin.intersects(r) && onAnyMonitor {
                        return r
                    }
                } else if onAnyMonitor {
                    return r
                }
            }
            var parentRef: AnyObject?
            if AXUIElementCopyAttributeValue(current, kAXParentAttribute as CFString, &parentRef) == .success,
               let p = parentRef {
                current = p as! AXUIElement
            } else {
                break
            }
        }
        return nil
    }

    func updateWindowPosition(force: Bool) {
        if isHiddenPet || isDragging { return }
        guard !NSScreen.screens.isEmpty else { return }
        let primaryH = primaryDisplayHeight()
        let ctx = inspectScreenContext(primaryHeight: primaryH)
        let activeScreen = ctx.frontmostScreen

        // Grounded anti-sedentary wiggle mode: ALWAYS anchored flush on a real horizontal rim
        // (active window bottom/top edge or screen physical bottom bezel — NEVER floating in mid-air!)
        if isWiggleMode {
            setAutoHiddenForFullscreen(false)
            isInFullscreen = ctx.isNativeFullscreen
            updatePanelLevel()
            let bounds = ctx.isNativeFullscreen ? activeScreen.frame : activeScreen.visibleFrame
            let wiggleH: CGFloat = round(280 * scaleFactor)
            var target = NSRect(x: round(bounds.minX), y: round(bounds.minY), width: round(bounds.width), height: wiggleH)
            if !ctx.isNativeFullscreen, let fb = ctx.frontmostBounds {
                let winScr = ctx.frontmostScreen
                let vis = winScr.visibleFrame
                let winTopAppKit = primaryH - fb.origin.y
                let winBottomAppKit = primaryH - (fb.origin.y + fb.height)
                let w = min(max(fb.width, 460), vis.width)
                let x = min(max(fb.origin.x, vis.minX), vis.maxX - w)
                if winTopAppKit + wiggleH * 0.72 <= vis.maxY + 8 {
                    // Crawl along the outer top border of the active window
                    target = NSRect(x: round(x), y: round(winTopAppKit - 3), width: round(w), height: wiggleH)
                } else {
                    // Crawl along the inner bottom border of the active window
                    target = NSRect(x: round(x), y: round(max(vis.minY, winBottomAppKit)), width: round(w), height: wiggleH)
                }
            }
            scheduleFrame(target, force: force)
            setEffectiveMode("wiggle_break", hasSupport: true, surface: "window_inner_bottom")
            return
        }

        // Center-screen Full-Body Chat Spotlight mode (opt-in via Settings, off by default)
        if isChatSpotlightMode {
            setAutoHiddenForFullscreen(false)
            isInFullscreen = ctx.isNativeFullscreen
            updatePanelLevel()
            let spotScr = screen(forDisplayID: chatSpotlightScreenID) ?? activeScreen
            let bounds = ctx.isNativeFullscreen ? spotScr.frame : spotScr.visibleFrame
            let spotScale = max(0.92, min(1.18, scaleFactor))
            let spotW = min(round(540 * spotScale), bounds.width - 32)
            let spotH = min(round(560 * spotScale), bounds.height - 32)
            let x = round(bounds.midX - spotW * 0.5)
            let y = round(bounds.midY - spotH * 0.5)
            let target = NSRect(x: x, y: y, width: spotW, height: spotH)
            scheduleFrame(target, force: true)
            setEffectiveMode("chat_spotlight", hasSupport: true, surface: "center_spotlight")
            return
        }

        // In-overlay Pandemonium Bar Counter mode (live floating drinking roulette right in front of Fan Soule!)
        if isBarMode {
            setAutoHiddenForFullscreen(false)
            isInFullscreen = ctx.isNativeFullscreen
            updatePanelLevel()
            let barScr = screen(forDisplayID: barScreenID) ?? activeScreen
            let bounds = ctx.isNativeFullscreen ? barScr.frame : barScr.visibleFrame
            let barW = min(round(620 * max(0.92, min(1.15, scaleFactor))), bounds.width - 20)
            let barH = min(round(500 * max(0.92, min(1.15, scaleFactor))), bounds.height - 20)
            let x = round(bounds.midX - barW * 0.5)
            let y = round(bounds.minY + 12)
            let target = NSRect(x: x, y: y, width: barW, height: barH)
            scheduleFrame(target, force: force)
            setEffectiveMode("bar_table", hasSupport: true, surface: "bar_counter")
            return
        }

        let wasFullscreen = isInFullscreen
        isInFullscreen = ctx.isNativeFullscreen
        if wasFullscreen != isInFullscreen {
            updatePanelLevel()
        }

        // Detect real-time window switch (including switching between windows of the same app!)
        let switchedWindow = (ctx.frontmostWindowId != 0 && ctx.frontmostWindowId != lastTrackedWindowId)
        if switchedWindow {
            lastTrackedWindowId = ctx.frontmostWindowId
            followAlpha = 0.34 // Smooth glide onto newly focused window
            if !isHiddenPet && !isAutoHiddenForFullscreen {
                panel.orderFrontRegardless()
            }
        } else {
            followAlpha = 0.65 // Tight, zero-lag tracking while moving/resizing the same window
        }

        // Report focused app changes (debounced 180ms) so Fan Soule adapts her scene/mood immediately!
        if !ctx.frontmostOwner.isEmpty && ctx.frontmostOwner.lowercased() != "fansoule" && ctx.frontmostOwner != "梵醺儿桌宠" {
            let focusKey = "\(ctx.frontmostWindowId)|\(ctx.frontmostOwner)|\(ctx.frontmostBundleId)|\(ctx.frontmostTitle.prefix(40))"
            if focusKey != lastFocusedKey {
                lastFocusedKey = focusKey
                if ctx.frontmostOwner != lastFocusedOwner {
                    lastFocusedOwner = ctx.frontmostOwner
                    let escaped = ctx.frontmostOwner.replacingOccurrences(of: "'", with: "")
                    webView.evaluateJavaScript("window.__fanFocusChanged && window.__fanFocusChanged('\(escaped)');", completionHandler: nil)
                }
                let appName = ctx.frontmostOwner
                let bundleId = ctx.frontmostBundleId
                let winTitle = ctx.frontmostTitle
                let inFs = ctx.isNativeFullscreen
                focusDebounceTimer?.invalidate()
                focusDebounceTimer = Timer.scheduledTimer(withTimeInterval: 0.18, repeats: false) { [weak self] _ in
                    self?.postDaemon(path: "event", payload: [
                        "type": "app_focus",
                        "source": "macos",
                        "app": appName,
                        "bundleId": bundleId,
                        "title": winTitle,
                        "isFullscreen": inFs
                    ])
                }
            }
        }

    func isImmersiveMediaOrGame(_ ctx: ScreenContext) -> Bool {
        let hay = "\(ctx.frontmostOwner) \(ctx.frontmostBundleId)".lowercased()
        let titleLow = ctx.frontmostTitle.lowercased()
        let videoPlayers = ["iina", "vlc", "quicktime", "infuse", "potplayer", "apple tv", "mpv", "plex", "bilibili", "douyin", "steam", "genshin", "honkai", "minecraft", "league of legends", "balatro", "factorio", "hollow knight"]
        if videoPlayers.contains(where: { hay.contains($0) }) { return true }
        let videoSites = ["bilibili", "哔哩哔哩", "youtube", "netflix", "twitch", "爱奇艺", "腾讯视频", "斗鱼", "虎牙"]
        if videoSites.contains(where: { titleLow.contains($0) }) { return true }
        return false
    }

    // Fullscreen smart handling (auto-hides for fullscreen video/games; otherwise applies bezel policy!)
        if ctx.isNativeFullscreen && anchorMode != .free {
            tempFreeOrigin = nil
            if isImmersiveMediaOrGame(ctx) {
                setAutoHiddenForFullscreen(true)
                setEffectiveMode("fullscreen_hidden", hasSupport: false, surface: "none")
                return
            }
            applyFullscreenLayout(bounds: activeScreen.frame, force: force)
            return
        }

        setAutoHiddenForFullscreen(false)

        // Temporary mid-air perch after dragging: stay put briefly, then intelligently re-attach when user switches windows!
        if let tempOrigin = tempFreeOrigin, anchorMode != .free {
            let elapsed = CACurrentMediaTime() - tempFreeSetAt
            let switchedAway = (ctx.frontmostWindowId != 0 && tempFreeWindowId != 0 && ctx.frontmostWindowId != tempFreeWindowId)
            if switchedAway && elapsed >= 3.0 {
                tempFreeOrigin = nil
                followAlpha = 0.28
            } else {
                let w: CGFloat = round(450 * scaleFactor)
                let target = NSRect(x: tempOrigin.x, y: tempOrigin.y, width: w, height: round(320 * scaleFactor))
                scheduleFrame(target, force: force)
                setEffectiveMode("free", hasSupport: false, surface: "none")
                return
            }
        }

        let barHeight: CGFloat = round(320 * scaleFactor)

        func placeOnWindowRect(
            _ rect: CGRect,
            screen: NSScreen,
            minWidth: CGFloat,
            effectiveBarMode: String
        ) {
            let vis = screen.visibleFrame
            let winTopAppKit = primaryH - rect.origin.y
            let winBottomAppKit = primaryH - (rect.origin.y + rect.height)

            if windowEdge == .right {
                // 90° sideways peek flush against the window's inner right border!
                let w: CGFloat = round(440 * scaleFactor)
                let h: CGFloat = round(320 * scaleFactor)
                let rightEdge = min(vis.maxX, rect.maxX)
                let x = round(max(vis.minX, rightEdge - w))
                let minY = max(vis.minY, winBottomAppKit)
                let maxY = max(minY, min(vis.maxY - h, winTopAppKit - h))
                let y = round(minY + (maxY - minY) * windowRightYRatio)
                let target = NSRect(x: x, y: y, width: w, height: h)
                scheduleFrame(target, force: force)
                setEffectiveMode("edge_right", hasSupport: false, surface: "window_right_wall")
                return
            }

            let desiredW = min(max(rect.width, minWidth), vis.width)
            let clampedX = min(max(rect.origin.x, vis.minX), vis.maxX - desiredW)

            if windowEdge == .bottom {
                let bottomY = max(vis.minY, winBottomAppKit)
                let target = NSRect(x: round(clampedX), y: round(bottomY), width: round(desiredW), height: barHeight)
                scheduleFrame(target, force: force)
                setEffectiveMode(effectiveBarMode, hasSupport: true, surface: "window_inner_bottom")
                return
            }

            let topY = winTopAppKit - 3
            let headroom = vis.maxY - topY
            let minHeadroom = round((windowEdge == .top ? 115 : 150) * scaleFactor)
            if headroom >= minHeadroom {
                let clampedH = min(barHeight, round(headroom))
                let target = NSRect(x: round(clampedX), y: round(topY), width: round(desiredW), height: clampedH)
                scheduleFrame(target, force: force)
                setEffectiveMode(effectiveBarMode, hasSupport: true, surface: "window_outer_top")
                return
            }

            let bottomY = max(vis.minY, winBottomAppKit)
            let target = NSRect(x: round(clampedX), y: round(bottomY), width: round(desiredW), height: barHeight)
            scheduleFrame(target, force: force)
            setEffectiveMode(effectiveBarMode, hasSupport: true, surface: "window_inner_bottom")
        }

        switch anchorMode {
        case .focused:
            if windowEdge == .auto, let axBox = focusedAXBoxBounds(primaryHeight: primaryH, containerWindow: ctx.frontmostBounds) {
                let scr = screenContaining(cgRect: axBox, primaryHeight: primaryH)
                let vis = scr.visibleFrame
                let boxTopAppKit = primaryH - axBox.origin.y
                let boxBottomAppKit = primaryH - (axBox.origin.y + axBox.height)
                let desiredW = min(max(axBox.width, 380), vis.width)
                let clampedX = min(max(axBox.origin.x, vis.minX), vis.maxX - desiredW)

                let boxTopY = boxTopAppKit - 3
                let boxHeadroom = vis.maxY - boxTopY
                if boxHeadroom >= round(140 * scaleFactor) {
                    // Sit flush on the dialog/input box outer top edge!
                    let clampedH = min(barHeight, round(boxHeadroom))
                    let target = NSRect(x: round(clampedX), y: round(boxTopY), width: round(desiredW), height: clampedH)
                    scheduleFrame(target, force: force)
                    setEffectiveMode("focused_bar", hasSupport: true, surface: "dialog_outer_top")
                    return
                } else if axBox.height >= 150 {
                    // Sit flush on the dialog/input box inner bottom edge!
                    let target = NSRect(x: round(clampedX), y: round(max(vis.minY, boxBottomAppKit)), width: round(desiredW), height: barHeight)
                    scheduleFrame(target, force: force)
                    setEffectiveMode("focused_bar", hasSupport: true, surface: "dialog_inner_bottom")
                    return
                }
            }

            if let fb = ctx.frontmostBounds {
                placeOnWindowRect(fb, screen: ctx.frontmostScreen, minWidth: 420, effectiveBarMode: "focused_bar")
                return
            }

            // Empty desktop with no active window -> sit flush on Dock/screen bottom edge
            let vis = activeScreen.visibleFrame
            let w = round(min(920, vis.width * 0.72))
            let target = NSRect(x: round(vis.midX - w / 2), y: round(vis.minY), width: w, height: barHeight)
            scheduleFrame(target, force: force)
            setEffectiveMode("dock_bottom", hasSupport: true, surface: "dock_bottom")

        case .kitty:
            if let kb = ctx.kittyBounds, let targetScreen = ctx.kittyScreen {
                placeOnWindowRect(kb, screen: targetScreen, minWidth: 460, effectiveBarMode: "kitty_bar")
                return
            }
            let vis = activeScreen.visibleFrame
            let w: CGFloat = round(440 * scaleFactor)
            let h: CGFloat = round(320 * scaleFactor)
            let clampedY = round(vis.minY + (vis.height - h) * edgeYRatio)
            let target = NSRect(x: round(vis.maxX - w), y: clampedY, width: w, height: h)
            scheduleFrame(target, force: force)
            setEffectiveMode("edge_right", hasSupport: false, surface: "side_wall")

        case .edgeRight:
            let edgeScr = screen(forDisplayID: pinnedScreenID) ?? activeScreen
            let vis = edgeScr.visibleFrame
            let w: CGFloat = round(440 * scaleFactor)
            let h: CGFloat = round(320 * scaleFactor)
            let clampedY = round(vis.minY + (vis.height - h) * edgeYRatio)
            let target = NSRect(x: round(vis.maxX - w), y: clampedY, width: w, height: h)
            scheduleFrame(target, force: force)
            setEffectiveMode("edge_right", hasSupport: false, surface: "side_wall")

        case .dockBottom:
            let dockScr = screen(forDisplayID: pinnedScreenID) ?? activeScreen
            let vis = dockScr.visibleFrame
            let w = round(min(920, vis.width * 0.72))
            let target = NSRect(x: round(vis.midX - w / 2), y: round(vis.minY), width: w, height: barHeight)
            scheduleFrame(target, force: force)
            setEffectiveMode("dock_bottom", hasSupport: true, surface: "dock_bottom")

        case .free:
            let vis = activeScreen.visibleFrame
            let w: CGFloat = round(450 * scaleFactor)
            let origin = freeOrigin ?? NSPoint(x: round(vis.maxX - w - 40), y: round(vis.minY + 120))
            freeOrigin = origin
            let target = NSRect(x: origin.x, y: origin.y, width: w, height: round(320 * scaleFactor))
            scheduleFrame(target, force: force)
            // Floating freely with no real window/dialog support -> strictly NO wiggling!
            setEffectiveMode("free", hasSupport: false, surface: "none")
        }
    }

    func framesApproxEqual(_ a: NSRect, _ b: NSRect, eps: CGFloat = 1.5) -> Bool {
        return abs(a.origin.x - b.origin.x) < eps &&
               abs(a.origin.y - b.origin.y) < eps &&
               abs(a.size.width - b.size.width) < eps &&
               abs(a.size.height - b.size.height) < eps
    }

    func setEffectiveMode(_ mode: String, hasSupport: Bool = false, surface: String = "none") {
        if lastEffectiveMode != mode || lastHasSupport != hasSupport || lastSurfaceKind != surface {
            lastEffectiveMode = mode
            lastHasSupport = hasSupport
            lastSurfaceKind = surface
            pushHostState()
        }
    }

    func pushHostState() {
        let sup = lastHasSupport ? "true" : "false"
        let js = "window.__fanHostUpdate && window.__fanHostUpdate({ effectiveMode: '\(lastEffectiveMode)', anchorMode: '\(anchorMode.rawValue)', fullscreenPolicy: '\(fullscreenPolicy.rawValue)', scale: \(scaleFactor), hasSupport: \(sup), surface: '\(lastSurfaceKind)' });"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func postDaemon(path: String, payload: [String: Any] = [:]) {
        var req = URLRequest(url: daemonURL.appendingPathComponent(path))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        URLSession.shared.dataTask(with: req).resume()
    }

    func applyMode(_ mode: AnchorMode, persist: Bool = false) {
        anchorMode = mode
        tempFreeOrigin = nil
        if mode != .edgeRight && mode != .dockBottom {
            pinnedScreenID = nil
        }
        for (m, item) in modeItems {
            item.state = (m == mode) ? .on : .off
        }
        updateWindowPosition(force: true)
        pushHostState()
        if persist {
            postDaemon(path: "settings", payload: ["anchorMode": mode.rawValue])
        }
    }

    func applyWindowEdge(_ edge: WindowEdge, persist: Bool = false) {
        windowEdge = edge
        for (e, item) in windowEdgeItems {
            item.state = (e == edge) ? .on : .off
        }
        updateWindowPosition(force: true)
        pushHostState()
        if persist {
            postDaemon(path: "settings", payload: ["windowEdge": edge.rawValue])
        }
    }

    func buildWindowEdgeSubmenu(trackItems: Bool) -> NSMenu {
        let sub = NSMenu()
        let edgeList: [(WindowEdge, String)] = [
            (.auto, "自动"),
            (.top, "窗口顶沿"),
            (.bottom, "窗口底沿"),
            (.right, "窗口右侧")
        ]
        for (edge, label) in edgeList {
            let item = NSMenuItem(title: label, action: #selector(selectWindowEdge(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = edge.rawValue
            item.state = (edge == windowEdge) ? .on : .off
            sub.addItem(item)
            if trackItems {
                windowEdgeItems[edge] = item
            }
        }
        sub.addItem(.separator())
        let hPos: [(Double, String, String)] = [
            (0.05, "水平靠左", "align.horizontal.left"),
            (0.50, "水平居中", "align.horizontal.center"),
            (0.95, "水平靠右", "align.horizontal.right")
        ]
        for (ratio, label, sym) in hPos {
            let item = NSMenuItem(title: label, action: #selector(selectWindowXRatio(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = ratio
            item.image = sfSymbol(sym)
            sub.addItem(item)
        }
        return sub
    }

    @objc func selectWindowEdge(_ sender: NSMenuItem) {
        if let raw = sender.representedObject as? String, let edge = WindowEdge(rawValue: raw) {
            applyWindowEdge(edge, persist: true)
            if anchorMode != .focused && anchorMode != .kitty {
                applyMode(.focused, persist: true)
            }
        }
    }

    @objc func selectWindowXRatio(_ sender: NSMenuItem) {
        if let ratio = sender.representedObject as? Double {
            if windowEdge == .right {
                applyWindowEdge(.auto, persist: true)
            }
            postDaemon(path: "settings", payload: ["windowXRatio": ratio])
            let js = String(format: "window.__fanSnapRatio && window.__fanSnapRatio(%.3f);", ratio)
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    func applyFullscreenPolicy(_ policy: FullscreenPolicy, persist: Bool = false) {
        fullscreenPolicy = policy
        for (p, item) in fullscreenItems {
            item.state = (p == policy) ? .on : .off
        }
        updateWindowPosition(force: true)
        pushHostState()
        if persist {
            postDaemon(path: "settings", payload: ["fullscreenPolicy": policy.rawValue])
        }
    }

    @objc func openSettingsWindow() {
        openSettingsWindowWithOptions(initialPane: nil, autoCheckUpdate: false)
    }

    @objc func actionCheckForUpdates() {
        openSettingsWindowWithOptions(initialPane: "about", autoCheckUpdate: true)
    }

    @objc func actionOpenGitHubStar() {
        if let url = URL(string: "https://github.com/wakaka6/fan-soule") {
            NSWorkspace.shared.open(url)
        }
    }

    func openSettingsWindowWithOptions(initialPane: String?, autoCheckUpdate: Bool) {
        if let win = settingsWindow {
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            pushAXStatusToSettings()
            pushAudioStatusToSettings()
            if let snap = sensorHub?.snapshot {
                pushSensorSnapshot(snap)
            }
            if let pane = initialPane {
                let flag = autoCheckUpdate ? "true" : "false"
                settingsWebView?.evaluateJavaScript(
                    "window.__fanOpenSettingsTab && window.__fanOpenSettingsTab('\(pane)', \(flag));",
                    completionHandler: nil
                )
            }
            startAXPolling()
            return
        }

        let rect = NSRect(x: 0, y: 0, width: 780, height: 580)
        let win = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        win.title = "设置"
        win.titlebarAppearsTransparent = true
        win.titleVisibility = .hidden
        win.isMovableByWindowBackground = true
        win.minSize = NSSize(width: 680, height: 500)
        win.isReleasedWhenClosed = false
        win.appearance = nil
        win.backgroundColor = .clear
        win.center()

        let fx = NSVisualEffectView(frame: rect)
        fx.material = .sidebar
        fx.blendingMode = .behindWindow
        fx.state = .followsWindowActiveState
        fx.autoresizingMask = [.width, .height]

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "fanBridge")
        let wv = WKWebView(frame: rect, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")

        var comps = URLComponents(url: daemonURL.appendingPathComponent("settings.html"), resolvingAgainstBaseURL: false)
        var qItems: [URLQueryItem] = []
        if let pane = initialPane {
            qItems.append(URLQueryItem(name: "pane", value: pane))
        }
        if autoCheckUpdate {
            qItems.append(URLQueryItem(name: "checkUpdate", value: "1"))
        }
        if !qItems.isEmpty {
            comps?.queryItems = qItems
        }
        let url = comps?.url ?? daemonURL.appendingPathComponent("settings.html")
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        wv.load(req)

        fx.addSubview(wv)

        // Native transparent titlebar drag strip above WKWebView (leaves traffic lights at x: 0..76 clear)
        let dragStrip = WindowDragStripView(frame: NSRect(x: 76, y: rect.height - 46, width: rect.width - 76, height: 46))
        dragStrip.autoresizingMask = [.width, .minYMargin]
        fx.addSubview(dragStrip)

        win.contentView = fx
        settingsWindow = win
        settingsWebView = wv

        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            self?.pushAXStatusToSettings()
            self?.pushAudioStatusToSettings()
            if let snap = self?.sensorHub?.snapshot {
                self?.pushSensorSnapshot(snap)
            }
            self?.startAXPolling()
        }
    }

    func pushAXStatusToSettings() {
        let trusted = AXIsProcessTrusted()
        let prev = lastKnownAXTrusted
        lastKnownAXTrusted = trusted
        let jsBool = trusted ? "true" : "false"
        settingsWebView?.evaluateJavaScript("window.__fanAXStatus && window.__fanAXStatus(\(jsBool));", completionHandler: nil)
        if trusted && !prev {
            updateWindowPosition(force: true)
        }
    }

    func startAXPolling() {
        axPollTicks = 0
        axPollTimer?.invalidate()
        axPollTimer = Timer.scheduledTimer(withTimeInterval: 1.2, repeats: true) { [weak self] timer in
            guard let self = self else { timer.invalidate(); return }
            self.axPollTicks += 1
            self.pushAXStatusToSettings()
            let visible = self.settingsWindow?.isVisible ?? false
            if self.lastKnownAXTrusted || (!visible && self.axPollTicks >= 45) {
                timer.invalidate()
                self.axPollTimer = nil
            }
        }
    }

    // MARK: - Menu Actions
    @objc func selectMode(_ sender: NSMenuItem) {
        if let raw = sender.representedObject as? String, let mode = AnchorMode(rawValue: raw) {
            applyMode(mode, persist: true)
        }
    }

    @objc func selectFullscreenPolicy(_ sender: NSMenuItem) {
        if let raw = sender.representedObject as? String, let policy = FullscreenPolicy(rawValue: raw) {
            applyFullscreenPolicy(policy, persist: true)
        }
    }

    @objc func selectScale(_ sender: NSMenuItem) {
        if let sc = sender.representedObject as? CGFloat {
            scaleFactor = sc
            webView.pageZoom = sc
            for (k, item) in scaleItems {
                item.state = (k == sc) ? .on : .off
            }
            updateWindowPosition(force: true)
            pushHostState()
            postDaemon(path: "settings", payload: ["scale": Double(sc)])
        }
    }

    @objc func actionDrink() {
        postDaemon(path: "event", payload: ["type": "drink", "source": "menu"])
    }

    @objc func actionEthanol() {
        postDaemon(path: "event", payload: ["type": "ethanol_shot", "source": "menu"])
    }

    @objc func actionWiggle() {
        postDaemon(path: "event", payload: ["type": "wiggle_break", "source": "menu"])
    }

    @objc func actionDanceTv() {
        postDaemon(path: "event", payload: ["type": "dance_tv", "source": "menu"])
    }

    @objc func actionSober() {
        postDaemon(path: "event", payload: ["type": "sober_up", "source": "menu"])
    }

    @objc func actionChatRandom() {
        postDaemon(path: "llm/test", payload: [:])
    }

    func showNativeContextMenu() {
        let menu = NSMenu(title: "梵醺儿")

        func addItem(
            _ title: String,
            _ action: Selector,
            symbol: String? = nil,
            obj: Any? = nil,
            checked: Bool = false,
            keyEq: String = "",
            mods: NSEvent.ModifierFlags = []
        ) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: keyEq)
            item.keyEquivalentModifierMask = mods
            item.target = self
            item.representedObject = obj
            item.state = checked ? .on : .off
            if let symbol = symbol {
                item.image = sfSymbol(symbol)
            }
            return item
        }

        // Primary quick actions
        let chatItem = addItem("与醺儿对话…", #selector(openQuickChat), symbol: "bubble.left")
        applyNativeKeyEquivalent(to: chatItem, spec: chatHotkeySpec)
        menu.addItem(chatItem)

        menu.addItem(addItem("倒一杯", #selector(actionDrink), symbol: "wineglass.fill"))

        let barRoot = NSMenuItem(title: "特调酒单", action: nil, keyEquivalent: "")
        barRoot.image = sfSymbol("wineglass")
        barRoot.submenu = buildCocktailSubmenu()
        menu.addItem(barRoot)

        menu.addItem(.separator())

        // Consolidated tools & interactions submenu
        let toolsSub = NSMenu()
        toolsSub.addItem(addItem("让醺儿说一句", #selector(actionChatRandom), symbol: "sparkles"))
        toolsSub.addItem(addItem("防久坐蠕动", #selector(actionWiggle), symbol: "figure.walk"))

        let timerRoot = NSMenuItem(title: "倒计时", action: nil, keyEquivalent: "")
        timerRoot.image = sfSymbol("timer")
        timerRoot.submenu = buildTimerSubmenu()
        toolsSub.addItem(timerRoot)

        let musicSub = NSMenu()
        musicSub.addItem(addItem("播放 / 暂停", #selector(actionMusicPlayPause), symbol: "playpause"))
        musicSub.addItem(addItem("下一首", #selector(actionMusicNext), symbol: "forward.end"))
        musicSub.addItem(.separator())
        musicSub.addItem(addItem("切换音乐联动", #selector(actionMusicToggle), symbol: "music.note"))
        let musicRoot = NSMenuItem(title: "音乐", action: nil, keyEquivalent: "")
        musicRoot.image = sfSymbol("music.note")
        musicRoot.submenu = musicSub
        toolsSub.addItem(musicRoot)

        toolsSub.addItem(.separator())
        toolsSub.addItem(addItem("表情图鉴与成就", #selector(openGalleryWindow), symbol: "photo.on.rectangle.angled"))
        toolsSub.addItem(addItem("今日收工账单", #selector(openReceiptWindow), symbol: "doc.text"))

        let toolsRoot = NSMenuItem(title: "互动与工具", action: nil, keyEquivalent: "")
        toolsRoot.image = sfSymbol("square.grid.2x2")
        toolsRoot.submenu = toolsSub
        menu.addItem(toolsRoot)

        // Consolidated placement submenu (anchor mode + in-window position)
        let placeSub = NSMenu()
        let modeList: [(AnchorMode, String)] = [
            (.focused, "跟随聚焦窗口"),
            (.kitty, "仅贴 Kitty 窗口"),
            (.edgeRight, "屏幕右侧边缘"),
            (.dockBottom, "屏幕底部 Dock 上沿"),
            (.free, "自由拖拽")
        ]
        for (m, label) in modeList {
            placeSub.addItem(addItem(label, #selector(selectMode(_:)), obj: m.rawValue, checked: m == anchorMode))
        }
        placeSub.addItem(.separator())
        let edgeRoot = NSMenuItem(title: "窗口内位置", action: nil, keyEquivalent: "")
        edgeRoot.image = sfSymbol("rectangle.inset.filled")
        edgeRoot.submenu = buildWindowEdgeSubmenu(trackItems: false)
        placeSub.addItem(edgeRoot)

        let placeRoot = NSMenuItem(title: "位置与停靠", action: nil, keyEquivalent: "")
        placeRoot.image = sfSymbol("macwindow")
        placeRoot.submenu = placeSub
        menu.addItem(placeRoot)

        menu.addItem(.separator())

        menu.addItem(addItem("设置…", #selector(openSettingsWindow), symbol: "gearshape", keyEq: ",", mods: [.command]))
        let hideItem = addItem(isHiddenPet ? "显示梵醺儿" : "隐藏梵醺儿", #selector(toggleHide), symbol: isHiddenPet ? "eye" : "eye.slash")
        applyNativeKeyEquivalent(to: hideItem, spec: bossHotkeySpec)
        menu.addItem(hideItem)

        let loc = NSEvent.mouseLocation
        menu.popUp(positioning: nil, at: loc, in: nil)
    }

    @objc func openReceiptWindow() {
        if let win = receiptWindow {
            let url = daemonURL.appendingPathComponent("receipt.html")
            var req = URLRequest(url: url)
            req.cachePolicy = .reloadIgnoringLocalCacheData
            receiptWebView?.load(req)
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }

        let rect = NSRect(x: 0, y: 0, width: 450, height: 660)
        let win = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        win.title = "📜 梵醺儿 · 今日酒馆收工账单"
        win.isReleasedWhenClosed = false
        win.appearance = NSAppearance(named: .darkAqua)
        win.backgroundColor = NSColor(red: 0.11, green: 0.09, blue: 0.16, alpha: 1.0)
        win.center()

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "fanBridge")
        let wv = WKWebView(frame: rect, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")

        let url = daemonURL.appendingPathComponent("receipt.html")
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        wv.load(req)

        win.contentView = wv
        receiptWindow = win
        receiptWebView = wv

        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func buildCocktailSubmenu() -> NSMenu {
        let sub = NSMenu()
        let drinks: [(String, String)] = [
            ("house_wine", "万魔殿招牌红酒"),
            ("cola_mix", "禁忌双可乐特调"),
            ("iced_tea", "长岛冰红茶"),
            ("hell_martini", "地狱粉红马提尼"),
            ("life_water", "99.5% 生命之水")
        ]
        for (cid, label) in drinks {
            let item = NSMenuItem(title: label, action: #selector(actionOrderCocktail(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = cid
            sub.addItem(item)
        }
        sub.addItem(.separator())
        let sober = NSMenuItem(title: "冰水醒酒", action: #selector(actionOrderCocktail(_:)), keyEquivalent: "")
        sober.target = self
        sober.representedObject = "ice_water"
        sober.image = sfSymbol("drop")
        sub.addItem(sober)
        return sub
    }

    @objc func actionOrderCocktail(_ sender: NSMenuItem) {
        guard let cid = sender.representedObject as? String else { return }
        postDaemon(path: "bar/order", payload: ["cocktailId": cid])
    }

    @objc func openRouletteWindow() {
        if isHiddenPet {
            toggleHide()
        }
        if isAutoHiddenForFullscreen {
            setAutoHiddenForFullscreen(false)
        }
        panel.orderFrontRegardless()
        webView.evaluateJavaScript("window.__fanOpenBar && window.__fanOpenBar();", completionHandler: nil)
    }

    @objc func openGalleryWindow() {
        if let win = galleryWindow {
            let url = daemonURL.appendingPathComponent("gallery.html")
            var req = URLRequest(url: url)
            req.cachePolicy = .reloadIgnoringLocalCacheData
            galleryWebView?.load(req)
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }

        let rect = NSRect(x: 0, y: 0, width: 690, height: 730)
        let win = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        win.title = "🖼️ 梵醺儿 · 63张表情图鉴与万魔殿酒单"
        win.isReleasedWhenClosed = false
        win.appearance = NSAppearance(named: .darkAqua)
        win.backgroundColor = NSColor(red: 0.11, green: 0.08, blue: 0.16, alpha: 1.0)
        win.center()

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "fanBridge")
        let wv = WKWebView(frame: rect, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")

        let url = daemonURL.appendingPathComponent("gallery.html")
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        wv.load(req)

        win.contentView = wv
        galleryWindow = win
        galleryWebView = wv

        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc func toggleScreenShareStealth() {
        hideFromScreenShare.toggle()
        applyScreenShareStealth()
        postDaemon(path: "settings", payload: ["hideFromScreenShare": hideFromScreenShare])
        let msg = hideFromScreenShare
            ? "🛡️ 已开启录屏/共享屏幕防社死隐身（你自己仍可见）"
            : "👀 已关闭录屏隐身（现在录屏和共享屏幕都能看到梵醺儿啦）"
        postDaemon(path: "event", payload: ["type": "bubble", "text": msg, "tone": "normal", "durationMs": 3600])
    }

    @objc func actionStartPresetTimer(_ sender: NSMenuItem) {
        guard let info = sender.representedObject as? [String: Any],
              let seconds = info["seconds"] as? Int else { return }
        let label = (info["label"] as? String) ?? "倒计时"
        postDaemon(path: "timer", payload: ["action": "start", "seconds": seconds, "label": label])
    }

    @objc func actionCustomTimer() {
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = "⏱ 新建气泡倒计时"
        alert.informativeText = "输入时长（如 15m / 90s / 1h）和备注："
        alert.addButton(withTitle: "开始计时")
        alert.addButton(withTitle: "取消")

        let stack = NSView(frame: NSRect(x: 0, y: 0, width: 260, height: 58))
        let durField = NSTextField(frame: NSRect(x: 0, y: 32, width: 110, height: 24))
        durField.placeholderString = "如 15m"
        durField.stringValue = "15m"
        let labelField = NSTextField(frame: NSRect(x: 118, y: 32, width: 142, height: 24))
        labelField.placeholderString = "备注（可选）"
        labelField.stringValue = "取外卖"
        let hint = NSTextField(labelWithString: "支持秒(s)、分(m)、时(h)，纯数字默认分钟")
        hint.frame = NSRect(x: 0, y: 6, width: 260, height: 18)
        hint.font = NSFont.systemFont(ofSize: 11)
        hint.textColor = .secondaryLabelColor
        stack.addSubview(durField)
        stack.addSubview(labelField)
        stack.addSubview(hint)
        alert.accessoryView = stack

        let resp = alert.runModal()
        guard resp == .alertFirstButtonReturn else { return }
        let raw = durField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let label = labelField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        var sec = 0
        if raw.hasSuffix("h"), let n = Double(raw.dropLast()) {
            sec = Int(round(n * 3600))
        } else if raw.hasSuffix("m"), let n = Double(raw.dropLast()) {
            sec = Int(round(n * 60))
        } else if raw.hasSuffix("s"), let n = Double(raw.dropLast()) {
            sec = Int(round(n))
        } else if let n = Double(raw) {
            sec = Int(round(n * 60))
        }
        guard sec > 0 else { return }
        postDaemon(path: "timer", payload: [
            "action": "start",
            "seconds": sec,
            "label": label.isEmpty ? "倒计时" : label
        ])
    }

    @objc func actionCancelTimer() {
        postDaemon(path: "timer", payload: ["action": "cancel"])
    }

    @objc func actionMusicPlayPause() {
        postDaemon(path: "music/control", payload: ["action": "playpause"])
    }

    @objc func actionMusicNext() {
        postDaemon(path: "music/control", payload: ["action": "next"])
    }

    @objc func actionMusicToggle() {
        postDaemon(path: "event", payload: ["type": "music_toggle", "source": "menu"])
    }

    @objc func actionRequestAX() {
        if AXIsProcessTrusted() {
            pushAXStatusToSettings()
            return
        }
        NSApp.activate(ignoringOtherApps: true)
        let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        let trustedNow = AXIsProcessTrustedWithOptions(opts)
        if !trustedNow {
            // Trigger an actual AX read so macOS TCC registers FanSoule.app into the Accessibility list
            var ref: AnyObject?
            _ = AXUIElementCopyAttributeValue(AXUIElementCreateSystemWide(), kAXFocusedUIElementAttribute as CFString, &ref)
            // Also jump straight to System Settings -> Privacy & Security -> Accessibility
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                if !AXIsProcessTrusted(),
                   let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
                    NSWorkspace.shared.open(url)
                }
            }
        }
        pushAXStatusToSettings()
        startAXPolling()
    }

    @objc func actionRevealApp() {
        NSWorkspace.shared.activateFileViewerSelecting([Bundle.main.bundleURL])
    }

    @objc func toggleHide() {
        isHiddenPet.toggle()
        if isHiddenPet {
            panel.orderOut(nil)
        } else {
            if !isAutoHiddenForFullscreen {
                panel.orderFrontRegardless()
            }
            updateWindowPosition(force: true)
        }
        updateHideMenuTitle()
    }

    @objc func reloadUI() {
        loadWebView()
    }

    func pushAudioStatusToSettings() {
        settingsWebView?.evaluateJavaScript("window.__fanAudioStatus && window.__fanAudioStatus('\(audioMeterStatus)');", completionHandler: nil)
    }

    func setAudioMeterActive(_ playing: Bool) {
        audioStopTimer?.invalidate()
        audioStopTimer = nil
        if playing {
            if audioMeter == nil {
                audioMeter = SystemAudioMeter(
                    onReading: { [weak self] level, bass, beat, phase, bpm, conf, b0, b1, b2 in
                        guard let self = self, !self.isHiddenPet, !self.isAutoHiddenForFullscreen else { return }
                        let js = String(
                            format: "window.__fanAudioMeter && window.__fanAudioMeter(%.3f, %.3f, %.3f, %.4f, %.1f, %.3f, %.3f, %.3f, %.3f);",
                            level, bass, beat, phase, bpm, conf, b0, b1, b2
                        )
                        self.webView.evaluateJavaScript(js, completionHandler: nil)
                    },
                    onStatus: { [weak self] st in
                        self?.audioMeterStatus = st
                        self?.pushAudioStatusToSettings()
                    }
                )
            }
            audioMeter?.start()
        } else {
            audioStopTimer = Timer.scheduledTimer(withTimeInterval: 3.5, repeats: false) { [weak self] _ in
                self?.audioMeter?.stop()
                self?.audioMeterStatus = "idle"
                self?.pushAudioStatusToSettings()
            }
        }
    }

    @objc func quitApp() {
        audioMeter?.stop()
        stopManagedDaemon()
        NSApp.terminate(nil)
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
