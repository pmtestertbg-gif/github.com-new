package studio.miker.dsp

import android.media.audiofx.DynamicsProcessing
import android.media.audiofx.Equalizer
import android.media.audiofx.LoudnessEnhancer
import android.media.audiofx.Visualizer
import android.os.Build
import android.util.Log
import androidx.annotation.RequiresApi
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.hypot
import kotlin.math.pow
import kotlin.math.sqrt

/** Ustawienia korektora, wszystkie wartości w dB. */
data class EqualizerSettings(
  val enabled: Boolean = false,
  val gains: List<Double> = List(BANDS) { 0.0 },
  val bass: Double = 0.0,
  val treble: Double = 0.0,
  val boost: Double = 0.0
) {
  /** Pasma po doliczeniu regulacji basów i wysokich tonów. */
  fun combined(): FloatArray = FloatArray(BANDS) { i ->
    ((gains.getOrNull(i) ?: 0.0) + bass * BASS_SHAPE[i] + treble * TREBLE_SHAPE[i]).coerceIn(-18.0, 18.0).toFloat()
  }

  companion object {
    const val BANDS = 10
    val FREQUENCIES = floatArrayOf(31.25f, 62.5f, 125f, 250f, 500f, 1000f, 2000f, 4000f, 8000f, 16000f)
    private val BASS_SHAPE = doubleArrayOf(1.0, 1.0, 0.7, 0.25, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    private val TREBLE_SHAPE = doubleArrayOf(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1, 0.35, 0.8, 1.0)
  }
}

/** Efekty podpięte do sesji audio jednego odtwarzacza ExoPlayer. */
class PlayerEffects(private val sessionId: Int) {
  private var dynamics: DynamicsProcessing? = null
  private var equalizer: Equalizer? = null
  private var loudness: LoudnessEnhancer? = null
  private var visualizer: Visualizer? = null
  private var fft = ByteArray(0)

  fun apply(settings: EqualizerSettings) {
    // Wyłączony korektor nie tworzy żadnych efektów, więc nie zużywa baterii.
    if (!settings.enabled) {
      releaseEqualizer()
      return
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        applyDynamics(settings)
      } else {
        applyLegacy(settings)
      }
    } catch (e: RuntimeException) {
      // Niektóre telefony odmawiają utworzenia efektu, muzyka musi grać dalej.
      Log.w(TAG, "Korektor niedostępny na tym urządzeniu", e)
      releaseEqualizer()
      throw e
    }
  }

  /** Android 9+: prawdziwe 10 pasm i limiter chroniący przed przesterowaniem. */
  @RequiresApi(Build.VERSION_CODES.P)
  private fun applyDynamics(settings: EqualizerSettings) {
    val gains = settings.combined()
    val effect = dynamics ?: DynamicsProcessing(
      0,
      sessionId,
      DynamicsProcessing.Config.Builder(
        DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION,
        2,
        true,
        EqualizerSettings.BANDS,
        false,
        0,
        false,
        0,
        true
      ).setPreferredFrameDuration(10f).build()
    ).also {
      it.setLimiterAllChannelsTo(DynamicsProcessing.Limiter(true, true, 0, 1f, 60f, 10f, -1f, 0f))
      dynamics = it
    }
    for (i in 0 until EqualizerSettings.BANDS) {
      // API oczekuje górnej granicy pasma, a nie jego środka.
      val cutoff = if (i == EqualizerSettings.BANDS - 1) 20000f else EqualizerSettings.FREQUENCIES[i] * sqrt(2f)
      effect.setPreEqBandAllChannelsTo(i, DynamicsProcessing.EqBand(true, cutoff, gains[i]))
    }
    effect.setInputGainAllChannelsTo(settings.boost.toFloat())
    effect.enabled = true
  }

  /** Starsze Androidy: systemowy korektor (zwykle 5 pasm), wartości interpolowane z naszych 10. */
  private fun applyLegacy(settings: EqualizerSettings) {
    val gains = settings.combined()
    val effect = equalizer ?: Equalizer(0, sessionId).also { equalizer = it }
    val (min, max) = effect.bandLevelRange.let { it[0].toInt() to it[1].toInt() }
    for (band in 0 until effect.numberOfBands) {
      val hertz = effect.getCenterFreq(band.toShort()) / 1000f
      val level = (interpolate(gains, hertz) * 100).toInt().coerceIn(min, max)
      effect.setBandLevel(band.toShort(), level.toShort())
    }
    effect.enabled = true
    val enhancer = loudness ?: LoudnessEnhancer(sessionId).also { loudness = it }
    enhancer.setTargetGain((settings.boost * 100).toInt())
    enhancer.enabled = settings.boost > 0
  }

  private fun interpolate(gains: FloatArray, hertz: Float): Float {
    val position = (ln(hertz.coerceAtLeast(1f) / EqualizerSettings.FREQUENCIES[0]) / ln(2f))
      .coerceIn(0f, (EqualizerSettings.BANDS - 1).toFloat())
    val index = position.toInt().coerceAtMost(EqualizerSettings.BANDS - 2)
    val fraction = position - index
    return gains[index] * (1 - fraction) + gains[index + 1] * fraction
  }

  /** Wymaga uprawnienia RECORD_AUDIO: tak Android traktuje podgląd odtwarzanego dźwięku. */
  fun setVisualizerEnabled(enabled: Boolean) {
    if (!enabled) {
      releaseVisualizer()
      return
    }
    if (visualizer != null) {
      return
    }
    visualizer = Visualizer(sessionId).apply {
      this.enabled = false
      captureSize = 1024.coerceIn(Visualizer.getCaptureSizeRange()[0], Visualizer.getCaptureSizeRange()[1])
      scalingMode = Visualizer.SCALING_MODE_NORMALIZED
      fft = ByteArray(captureSize)
      this.enabled = true
    }
  }

  /** Widmo 0..1 w pasmach logarytmicznych 40 Hz–16 kHz. */
  fun spectrum(bands: Int): List<Double> {
    val source = visualizer ?: return emptyList()
    if (source.getFft(fft) != Visualizer.SUCCESS) {
      return emptyList()
    }
    val rate = source.samplingRate / 1000.0
    val size = fft.size
    return List(bands) { band ->
      val from = (40 * 400.0.pow(band.toDouble() / bands) * size / rate).toInt().coerceIn(1, size / 2 - 1)
      val to = (40 * 400.0.pow((band + 1.0) / bands) * size / rate).toInt().coerceIn(from + 1, size / 2)
      var peak = 0.0
      for (i in from until to) {
        peak = maxOf(peak, hypot(fft[2 * i].toDouble(), fft[2 * i + 1].toDouble()))
      }
      ((20 * log10(peak / 181.0 + 1e-6) + 45) / 45).coerceIn(0.0, 1.0)
    }
  }

  private fun releaseEqualizer() {
    dynamics?.release()
    dynamics = null
    equalizer?.release()
    equalizer = null
    loudness?.release()
    loudness = null
  }

  private fun releaseVisualizer() {
    visualizer?.let {
      it.enabled = false
      it.release()
    }
    visualizer = null
  }

  fun release() {
    releaseEqualizer()
    releaseVisualizer()
  }

  private companion object {
    const val TAG = "MikerDsp"
  }
}
