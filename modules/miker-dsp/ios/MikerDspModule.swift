import AVFoundation
import ExpoModulesCore
import QuartzCore

/// Uzupełnia expo-audio o to, czego samo nie ma: korektor, wzmocnienie, widmo i płynne zmiany głośności.
/// `AudioPlaylist` z expo-audio dziedziczy po `SharedRef<AVQueuePlayer>`, więc dostajemy prawdziwy odtwarzacz.
public class MikerDspModule: Module {
  private var observers: [ObjectIdentifier: NSKeyValueObservation] = [:]
  private var fades: [ObjectIdentifier: Timer] = [:]

  public func definition() -> ModuleDefinition {
    Name("MikerDsp")

    Events("onFadeEnd")

    Function("getCapabilities") { () -> [String: Any] in
      return ["engine": "tap", "bands": 10, "visualizer": true, "visualizerNeedsPermission": false]
    }

    // Można wołać wielokrotnie: podpina korektor także do utworów dodanych później.
    Function("attach") { (player: SharedRef<AVQueuePlayer>) in
      let queue = player.ref
      DispatchQueue.main.async {
        self.attach(queue)
      }
    }

    Function("detach") { (player: SharedRef<AVQueuePlayer>) in
      let key = ObjectIdentifier(player.ref)
      DispatchQueue.main.async {
        self.observers.removeValue(forKey: key)?.invalidate()
        self.fades.removeValue(forKey: key)?.invalidate()
      }
    }

    Function("setEqualizer") { (enabled: Bool, gains: [Double], bass: Double, treble: Double, boost: Double) in
      MikerTap.setEqualizerEnabled(
        enabled,
        gains: gains.map { NSNumber(value: $0) },
        bass: Float(bass),
        treble: Float(treble),
        boost: Float(boost)
      )
    }

    Function("setVisualizerEnabled") { (_: SharedRef<AVQueuePlayer>, enabled: Bool) -> Bool in
      MikerTap.setCaptureEnabled(enabled)
      return true
    }

    Function("getSpectrum") { (bands: Int) -> [Double] in
      return MikerTap.spectrum(withBands: bands).map { $0.doubleValue }
    }

    Function("fade") { (player: SharedRef<AVQueuePlayer>, target: Double, durationMs: Double, token: Int) in
      let queue = player.ref
      DispatchQueue.main.async {
        self.fade(queue, to: Float(target), duration: durationMs / 1000, token: token)
      }
    }

    Function("cancelFade") { (player: SharedRef<AVQueuePlayer>) in
      let key = ObjectIdentifier(player.ref)
      DispatchQueue.main.async {
        self.fades.removeValue(forKey: key)?.invalidate()
      }
    }

    OnDestroy {
      let observers = self.observers
      let fades = self.fades
      DispatchQueue.main.async {
        observers.values.forEach { $0.invalidate() }
        fades.values.forEach { $0.invalidate() }
      }
    }
  }

  private func attach(_ queue: AVQueuePlayer) {
    queue.items().forEach { MikerTap.attach(to: $0) }
    let key = ObjectIdentifier(queue)
    guard observers[key] == nil else {
      return
    }
    observers[key] = queue.observe(\.currentItem, options: [.new]) { player, _ in
      DispatchQueue.main.async {
        (player as AVQueuePlayer).items().forEach { MikerTap.attach(to: $0) }
      }
    }
  }

  // Krzywa równej mocy: w połowie crossfade głośność nie „siada”.
  private func fade(_ queue: AVQueuePlayer, to target: Float, duration: Double, token: Int) {
    let key = ObjectIdentifier(queue)
    fades.removeValue(forKey: key)?.invalidate()
    let start = queue.volume
    let startedAt = CACurrentMediaTime()
    let timer = Timer(timeInterval: 0.02, repeats: true) { [weak self, weak queue] timer in
      guard let queue else {
        timer.invalidate()
        return
      }
      let progress = duration <= 0 ? 1 : min(1, (CACurrentMediaTime() - startedAt) / duration)
      let angle = Float(progress * Double.pi / 2)
      queue.volume = target > start
        ? start + (target - start) * sin(angle)
        : target + (start - target) * cos(angle)
      if progress >= 1 {
        queue.volume = target
        timer.invalidate()
        self?.fades.removeValue(forKey: key)
        self?.sendEvent("onFadeEnd", ["token": token])
      }
    }
    RunLoop.main.add(timer, forMode: .common)
    fades[key] = timer
  }
}
