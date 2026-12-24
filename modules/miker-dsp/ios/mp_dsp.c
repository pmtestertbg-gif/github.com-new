#include "mp_dsp.h"

#include <math.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define FILTERS (MP_BANDS + 2) // 10 pasm + półka basowa + półka wysokotonowa
#define FFT_SIZE 1024
#define RING_SIZE 4096
#define LIMIT 0.98f

static const float kFrequencies[MP_BANDS] = {31.25f, 62.5f, 125.f, 250.f, 500.f, 1000.f, 2000.f, 4000.f, 8000.f, 16000.f};

typedef struct { float b0, b1, b2, a1, a2; } coef;
typedef struct { float z1, z2; } state;

struct mp_dsp {
  double rate;
  unsigned serial;
  float gain[FILTERS]; // aktualne (wygładzane) wzmocnienie w dB
  coef coefs[FILTERS];
  state states[FILTERS][MP_MAX_CHANNELS];
  float boost;   // aktualne wzmocnienie w dB
  float reduction; // limiter, 1 = brak redukcji
};

// --- Wspólne ustawienia. Atomiki zamiast blokad, bo czyta je wątek audio. ---
static _Atomic float g_target[FILTERS];
static _Atomic float g_boost;
static atomic_int g_capture;
static atomic_uint g_serial;

// --- Bufor dla wizualizacji. ---
static _Atomic float g_ring[RING_SIZE];
static atomic_uint g_ring_pos;
static atomic_uint g_ring_owner; // najnowszy grający utwór; ważne w trakcie crossfade
static _Atomic double g_ring_rate;

static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

void mp_set_equalizer(int enabled, const float *gains, float bass, float treble, float boost) {
  for (int i = 0; i < MP_BANDS; i++) {
    atomic_store(&g_target[i], enabled ? clampf(gains[i], -15.f, 15.f) : 0.f);
  }
  atomic_store(&g_target[MP_BANDS], enabled ? clampf(bass, -12.f, 12.f) : 0.f);
  atomic_store(&g_target[MP_BANDS + 1], enabled ? clampf(treble, -12.f, 12.f) : 0.f);
  atomic_store(&g_boost, enabled ? clampf(boost, 0.f, 12.f) : 0.f);
}

void mp_set_capture(int enabled) { atomic_store(&g_capture, enabled); }

// Wzory: Robert Bristow-Johnson, „Audio EQ Cookbook”.
static void compute(mp_dsp *d, int i) {
  const double db = d->gain[i];
  coef *c = &d->coefs[i];
  double f = i < MP_BANDS ? kFrequencies[i] : (i == MP_BANDS ? 110.0 : 7000.0);
  if (fabs(db) < 0.01 || f > d->rate * 0.45) {
    *c = (coef){1.f, 0.f, 0.f, 0.f, 0.f};
    return;
  }
  const double A = pow(10.0, db / 40.0);
  const double w = 2.0 * M_PI * f / d->rate;
  const double cs = cos(w), sn = sin(w);
  double b0, b1, b2, a0, a1, a2;
  if (i < MP_BANDS) {
    const double alpha = sn / (2.0 * 1.41); // szerokość jednej oktawy
    b0 = 1 + alpha * A; b1 = -2 * cs; b2 = 1 - alpha * A;
    a0 = 1 + alpha / A; a1 = -2 * cs; a2 = 1 - alpha / A;
  } else {
    const double k = 2.0 * sqrt(A) * (sn / 2.0 * sqrt(2.0));
    const double s = i == MP_BANDS ? 1.0 : -1.0; // półka niska / wysoka
    b0 = A * ((A + 1) - s * (A - 1) * cs + k);
    b1 = s * 2 * A * ((A - 1) - s * (A + 1) * cs);
    b2 = A * ((A + 1) - s * (A - 1) * cs - k);
    a0 = (A + 1) + s * (A - 1) * cs + k;
    a1 = -s * 2 * ((A - 1) + s * (A + 1) * cs);
    a2 = (A + 1) + s * (A - 1) * cs - k;
  }
  *c = (coef){(float)(b0 / a0), (float)(b1 / a0), (float)(b2 / a0), (float)(a1 / a0), (float)(a2 / a0)};
}

mp_dsp *mp_dsp_create(void) {
  mp_dsp *d = calloc(1, sizeof(mp_dsp));
  if (!d) return NULL;
  d->serial = atomic_fetch_add(&g_serial, 1) + 1;
  mp_dsp_prepare(d, 44100);
  return d;
}

void mp_dsp_destroy(mp_dsp *d) {
  if (!d) return;
  unsigned mine = d->serial;
  atomic_compare_exchange_strong(&g_ring_owner, &mine, 0);
  free(d);
}

void mp_dsp_prepare(mp_dsp *d, double rate) {
  d->rate = rate > 0 ? rate : 44100;
  d->reduction = 1.f;
  d->boost = atomic_load(&g_boost);
  memset(d->states, 0, sizeof(d->states));
  for (int i = 0; i < FILTERS; i++) {
    d->gain[i] = atomic_load(&g_target[i]);
    compute(d, i);
  }
}

static void capture(mp_dsp *d, float *const *ch, int count, int stride, int frames) {
  if (!atomic_load(&g_capture)) return;
  if (d->serial < atomic_load(&g_ring_owner)) return;
  atomic_store(&g_ring_owner, d->serial);
  atomic_store(&g_ring_rate, d->rate);
  unsigned pos = atomic_load(&g_ring_pos);
  for (int n = 0; n < frames; n++) {
    float v = ch[0][n * stride];
    if (count > 1) v = 0.5f * (v + ch[1][n * stride]);
    atomic_store_explicit(&g_ring[pos++ % RING_SIZE], v, memory_order_relaxed);
  }
  atomic_store(&g_ring_pos, pos);
}

void mp_dsp_process(mp_dsp *d, float *const *ch, int count, int stride, int frames) {
  if (count > MP_MAX_CHANNELS) count = MP_MAX_CHANNELS;
  if (count < 1 || frames < 1) return;

  int active[FILTERS], n_active = 0;
  for (int i = 0; i < FILTERS; i++) {
    // Przesuwamy suwak najwyżej o 1 dB na blok, żeby zmiana nie trzeszczała.
    const float target = atomic_load_explicit(&g_target[i], memory_order_relaxed);
    if (d->gain[i] != target) {
      d->gain[i] += clampf(target - d->gain[i], -1.f, 1.f);
      compute(d, i);
      if (d->gain[i] == 0.f) memset(d->states[i], 0, sizeof(d->states[i]));
    }
    if (fabsf(d->gain[i]) >= 0.01f) active[n_active++] = i;
  }
  const float boost_target = atomic_load_explicit(&g_boost, memory_order_relaxed);
  d->boost += clampf(boost_target - d->boost, -1.f, 1.f);

  if (n_active > 0 || d->boost > 0.f || d->reduction < 1.f) {
    for (int k = 0; k < n_active; k++) {
      const coef c = d->coefs[active[k]];
      for (int j = 0; j < count; j++) {
        state s = d->states[active[k]][j];
        float *p = ch[j];
        for (int n = 0; n < frames; n++, p += stride) {
          const float x = *p;
          const float y = c.b0 * x + s.z1;
          s.z1 = c.b1 * x - c.a1 * y + s.z2;
          s.z2 = c.b2 * x - c.a2 * y;
          *p = y;
        }
        // Liczby zdenormalizowane potrafią zatkać procesor na cichych fragmentach.
        if (fabsf(s.z1) < 1e-15f) s.z1 = 0.f;
        if (fabsf(s.z2) < 1e-15f) s.z2 = 0.f;
        d->states[active[k]][j] = s;
      }
    }
    // Wzmocnienie i limiter: głośniej, ale bez przesterowania.
    const float boost = powf(10.f, d->boost / 20.f);
    const float release = 1.f - expf(-1.f / (float)(0.15 * d->rate));
    float r = d->reduction;
    for (int n = 0; n < frames; n++) {
      float peak = 0.f;
      for (int j = 0; j < count; j++) {
        const float v = fabsf(ch[j][n * stride] * boost);
        if (v > peak) peak = v;
      }
      r += (1.f - r) * release;
      if (peak * r > LIMIT) r = LIMIT / peak;
      for (int j = 0; j < count; j++) ch[j][n * stride] *= boost * r;
    }
    d->reduction = r > 0.9999f ? 1.f : r;
  }
  capture(d, ch, count, stride, frames);
}

static void fft(float *re, float *im) {
  for (int i = 1, j = 0; i < FFT_SIZE; i++) {
    int bit = FFT_SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      float t = re[i]; re[i] = re[j]; re[j] = t;
    }
  }
  for (int len = 2; len <= FFT_SIZE; len <<= 1) {
    const double a = -2.0 * M_PI / len;
    for (int k = 0; k < len / 2; k++) {
      const float wr = (float)cos(a * k), wi = (float)sin(a * k);
      for (int i = k; i < FFT_SIZE; i += len) {
        const int o = i + len / 2;
        const float tr = re[o] * wr - im[o] * wi, ti = re[o] * wi + im[o] * wr;
        re[o] = re[i] - tr; im[o] = im[i] - ti;
        re[i] += tr; im[i] += ti;
      }
    }
  }
}

int mp_get_spectrum(float *out, int bands) {
  static atomic_uint last_pos;
  for (int b = 0; b < bands; b++) out[b] = 0.f;
  const unsigned pos = atomic_load(&g_ring_pos);
  const double rate = atomic_load(&g_ring_rate);
  if (pos < FFT_SIZE || rate <= 0 || atomic_exchange(&last_pos, pos) == pos) return 0;

  float re[FFT_SIZE], im[FFT_SIZE];
  for (int i = 0; i < FFT_SIZE; i++) {
    const float hann = 0.5f - 0.5f * (float)cos(2.0 * M_PI * i / (FFT_SIZE - 1));
    re[i] = atomic_load_explicit(&g_ring[(pos - FFT_SIZE + i) % RING_SIZE], memory_order_relaxed) * hann;
    im[i] = 0.f;
  }
  fft(re, im);
  for (int b = 0; b < bands; b++) {
    const double lo = 40.0 * pow(400.0, (double)b / bands), hi = 40.0 * pow(400.0, (double)(b + 1) / bands);
    int from = (int)(lo * FFT_SIZE / rate), to = (int)(hi * FFT_SIZE / rate);
    if (from < 1) from = 1;
    if (to <= from) to = from + 1;
    if (to > FFT_SIZE / 2) to = FFT_SIZE / 2;
    float peak = 0.f;
    for (int i = from; i < to; i++) {
      const float m = sqrtf(re[i] * re[i] + im[i] * im[i]) * 4.f / FFT_SIZE;
      if (m > peak) peak = m;
    }
    out[b] = clampf((20.f * log10f(peak + 1e-6f) + 60.f) / 60.f, 0.f, 1.f);
  }
  return 1;
}
