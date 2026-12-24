// Czyste C: bez zależności od iOS, dzięki czemu algorytm testujemy na komputerze (tests/).
#ifndef MP_DSP_H
#define MP_DSP_H

#ifdef __cplusplus
extern "C" {
#endif

#define MP_BANDS 10
#define MP_MAX_CHANNELS 2

/// Stan korektora dla jednego odtwarzanego utworu (własne filtry, wspólne ustawienia).
typedef struct mp_dsp mp_dsp;

mp_dsp *mp_dsp_create(void);
void mp_dsp_destroy(mp_dsp *dsp);
void mp_dsp_prepare(mp_dsp *dsp, double sample_rate);

/// Przetwarza dźwięk w miejscu. `stride` = 1 dla kanałów osobnych, 2 dla przeplecionego stereo.
/// Bezpieczne dla wątku audio: bez alokacji i bez blokad.
void mp_dsp_process(mp_dsp *dsp, float *const *channels, int channel_count, int stride, int frames);

/// Ustawienia globalne (wołane z wątku interfejsu). Wszystkie wartości w dB.
void mp_set_equalizer(int enabled, const float *gains_db, float bass_db, float treble_db, float boost_db);
void mp_set_capture(int enabled);

/// Widmo 0..1 w `bands` pasmach logarytmicznych. Zwraca 0, gdy nie ma świeżych danych.
int mp_get_spectrum(float *out, int bands);

#ifdef __cplusplus
}
#endif
#endif
