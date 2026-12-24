// gcc -O2 -I../ios dsp_test.c ../ios/mp_dsp.c -lm -o dsp_test && ./dsp_test
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include "mp_dsp.h"

#define N 48000
static float L[N], R[N];

static void sine(double f, double amp) {
  for (int i = 0; i < N; i++) L[i] = R[i] = (float)(amp * sin(2 * 3.14159265358979 * f * i / 48000.0));
}
static double run(double f, double amp, float *peak) {
  mp_dsp *d = mp_dsp_create();
  mp_dsp_prepare(d, 48000);
  sine(f, amp);
  for (int i = 0; i + 512 <= N; i += 512) { float *c[2] = {L + i, R + i}; mp_dsp_process(d, c, 2, 1, 512); }
  double e = 0; *peak = 0;
  for (int i = N / 2; i < N - 512; i++) { e += L[i] * L[i]; assert(L[i] == R[i]); }
  for (int i = 0; i < N; i++) if (fabsf(L[i]) > *peak) *peak = fabsf(L[i]);
  mp_dsp_destroy(d);
  return 20 * log10(sqrt(e / (N / 2 - 512)) / (amp / sqrt(2)));
}
static void near(const char *what, double got, double want, double tol) {
  printf("%-46s %7.2f dB (oczekiwane %.1f)\n", what, got, want);
  assert(fabs(got - want) <= tol);
}
int main(void) {
  float g[10] = {0}, p;
  mp_set_equalizer(1, g, 0, 0, 0);
  near("plasko, 1 kHz", run(1000, .1, &p), 0, .01);
  const double f[10] = {31.25, 62.5, 125, 250, 500, 1000, 2000, 4000, 8000, 16000};
  for (int b = 0; b < 10; b++) {
    char s[64]; for (int i = 0; i < 10; i++) g[i] = i == b ? 9 : 0;
    mp_set_equalizer(1, g, 0, 0, 0);
    snprintf(s, 64, "pasmo %.0f Hz +9", f[b]); near(s, run(f[b], .1, &p), 9, .3);
    if (b >= 3) near("  ...a 31 Hz bez zmian", run(31.25, .1, &p), 0, .3);
  }
  for (int i = 0; i < 10; i++) g[i] = 0;
  mp_set_equalizer(1, g, 8, 0, 0);  near("bas +8, 40 Hz", run(40, .1, &p), 8, .6); near("bas +8, 5 kHz", run(5000, .1, &p), 0, .1);
  mp_set_equalizer(1, g, 0, -8, 0); near("wysokie -8, 18 kHz", run(18000, .1, &p), -8, .6); near("wysokie -8, 200 Hz", run(200, .1, &p), 0, .1);
  mp_set_equalizer(1, g, 0, 0, 6);  near("wzmocnienie +6, cicho", run(1000, .1, &p), 6, .05);
  mp_set_equalizer(1, g, 0, 0, 12); run(1000, .9, &p); printf("wzmocnienie +12 glosno: szczyt %.3f\n", p); assert(p <= .981f);
  for (int i = 0; i < 10; i++) g[i] = 15;
  mp_set_equalizer(1, g, 12, 12, 12); run(60, .9, &p); printf("wszystko na maksa: szczyt %.3f\n", p); assert(p <= .981f);
  mp_set_equalizer(0, g, 12, 12, 12); near("wylaczony", run(1000, .5, &p), 0, .001);
  // Przeplecione stereo daje ten sam wynik co osobne kanaly.
  float inter[2048], a[1024], b2[1024]; mp_set_equalizer(1, g, 0, 0, 0);
  for (int i = 0; i < 1024; i++) { a[i] = inter[2*i] = (rand() % 1000) / 9999.f; b2[i] = inter[2*i+1] = (rand() % 1000) / 9999.f; }
  mp_dsp *x = mp_dsp_create(), *y = mp_dsp_create(); mp_dsp_prepare(x, 44100); mp_dsp_prepare(y, 44100);
  float *c1[2] = {a, b2}, *c2[2] = {inter, inter + 1};
  mp_dsp_process(x, c1, 2, 1, 1024); mp_dsp_process(y, c2, 2, 2, 1024);
  for (int i = 0; i < 1024; i++) assert(a[i] == inter[2*i] && b2[i] == inter[2*i+1]);
  mp_dsp_destroy(x); mp_dsp_destroy(y);
  // Widmo: szczyt wypada w pasmie z sinusem.
  mp_set_equalizer(0, g, 0, 0, 0); mp_set_capture(1);
  float sp[24]; const double tones[3] = {100, 1000, 8000};
  for (int t = 0; t < 3; t++) {
    run(tones[t], .8, &p); assert(mp_get_spectrum(sp, 24)); int m = 0; for (int i = 1; i < 24; i++) if (sp[i] > sp[m]) m = i;
    int want = (int)(24 * log(tones[t] / 40) / log(400)); printf("widmo %.0f Hz: pasmo %d (oczekiwane %d), poziom %.2f\n", tones[t], m, want, sp[m]);
    assert(abs(m - want) <= 1 && sp[m] > .8);
  }
  assert(!mp_get_spectrum(sp, 24));
  puts("OK"); return 0;
}
