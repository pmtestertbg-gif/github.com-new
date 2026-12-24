package studio.miker.dsp

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.exoplayer.ExoPlayer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.sharedobjects.SharedRef
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * Uzupełnia expo-audio o to, czego samo nie ma: korektor, wzmocnienie, widmo i płynne zmiany głośności.
 * `AudioPlaylist` z expo-audio dziedziczy po `SharedRef<ExoPlayer>`, więc dostajemy prawdziwy odtwarzacz.
 *
 * Cały stan jest używany wyłącznie w wątku głównym (tam, gdzie żyje ExoPlayer).
 */
class MikerDspModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val effects = mutableMapOf<ExoPlayer, PlayerEffects>()
  private val fades = mutableMapOf<ExoPlayer, Runnable>()
  private var settings = EqualizerSettings()
  private var visualized: PlayerEffects? = null

  @Volatile
  private var spectrum: List<Double> = emptyList()

  override fun definition() = ModuleDefinition {
    Name("MikerDsp")

    Events("onFadeEnd", "onEffectError")

    Function("getCapabilities") {
      mapOf(
        "engine" to if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) "dynamics" else "legacy",
        "bands" to EqualizerSettings.BANDS,
        "visualizer" to true,
        "visualizerNeedsPermission" to true
      )
    }

    Function("attach") { player: SharedRef<ExoPlayer> ->
      val exo = player.ref
      main.post {
        if (exo !in effects) {
          val created = PlayerEffects(exo.audioSessionId)
          effects[exo] = created
          apply(created)
        }
      }
      Unit
    }

    Function("detach") { player: SharedRef<ExoPlayer> ->
      val exo = player.ref
      main.post { release(exo) }
      Unit
    }

    Function("setEqualizer") { enabled: Boolean, gains: List<Double>, bass: Double, treble: Double, boost: Double ->
      main.post {
        settings = EqualizerSettings(enabled, gains, bass, treble, boost)
        effects.values.forEach { apply(it) }
      }
      Unit
    }

    Function("setVisualizerEnabled") { player: SharedRef<ExoPlayer>, enabled: Boolean ->
      val granted = appContext.reactContext?.checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
        PackageManager.PERMISSION_GRANTED
      val exo = player.ref
      main.post { switchVisualizer(if (enabled && granted) effects[exo] else null) }
      granted
    }

    // Zwraca ostatni odczyt od razu, a nowy zleca wątkowi głównemu. Dzięki temu interfejs nigdy nie czeka.
    Function("getSpectrum") { bands: Int ->
      main.post {
        spectrum = try {
          visualized?.spectrum(bands.coerceIn(1, 64)) ?: emptyList()
        } catch (e: IllegalStateException) {
          emptyList()
        }
      }
      spectrum
    }

    Function("fade") { player: SharedRef<ExoPlayer>, target: Double, durationMs: Double, token: Int ->
      val exo = player.ref
      main.post { fade(exo, target.toFloat(), durationMs, token) }
      Unit
    }

    Function("cancelFade") { player: SharedRef<ExoPlayer> ->
      val exo = player.ref
      main.post { fades.remove(exo)?.let { main.removeCallbacks(it) } }
      Unit
    }

    OnDestroy {
      main.post { effects.keys.toList().forEach { release(it) } }
    }
  }

  private fun apply(target: PlayerEffects) {
    try {
      target.apply(settings)
    } catch (e: RuntimeException) {
      sendEvent("onEffectError", mapOf("message" to (e.message ?: "Nieznany błąd korektora")))
    }
  }

  private fun switchVisualizer(next: PlayerEffects?) {
    if (visualized !== next) {
      visualized?.setVisualizerEnabled(false)
    }
    spectrum = emptyList()
    visualized = next
    try {
      next?.setVisualizerEnabled(true)
    } catch (e: RuntimeException) {
      visualized = null
    }
  }

  // Krzywa równej mocy: w połowie crossfade głośność nie „siada”.
  private fun fade(player: ExoPlayer, target: Float, durationMs: Double, token: Int) {
    fades.remove(player)?.let { main.removeCallbacks(it) }
    val start = player.volume
    val startedAt = SystemClock.elapsedRealtime()
    val step = object : Runnable {
      override fun run() {
        val progress = if (durationMs <= 0) 1.0 else ((SystemClock.elapsedRealtime() - startedAt) / durationMs).coerceAtMost(1.0)
        val angle = progress * PI / 2
        player.volume = if (target > start) {
          start + (target - start) * sin(angle).toFloat()
        } else {
          target + (start - target) * cos(angle).toFloat()
        }.coerceIn(0f, 1f)
        if (progress < 1.0) {
          main.postDelayed(this, 20)
        } else {
          fades.remove(player)
          sendEvent("onFadeEnd", mapOf("token" to token))
        }
      }
    }
    fades[player] = step
    step.run()
  }

  private fun release(player: ExoPlayer) {
    fades.remove(player)?.let { main.removeCallbacks(it) }
    val removed = effects.remove(player) ?: return
    if (visualized === removed) {
      visualized = null
    }
    removed.release()
  }
}
