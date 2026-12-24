import type { AudioPlaylist } from 'expo-audio';
import { type NativeModule, requireOptionalNativeModule } from 'expo';

type DspEvents = {
  onFadeEnd(event: { token: number }): void;
  onEffectError(event: { message: string }): void;
};

/** Lokalny moduł natywny z katalogu modules/miker-dsp. W Expo Go i przeglądarce go nie ma. */
declare class MikerDsp extends NativeModule<DspEvents> {
  getCapabilities(): { engine: 'tap' | 'dynamics' | 'legacy'; bands: number; visualizer: boolean; visualizerNeedsPermission: boolean };
  attach(player: AudioPlaylist): void;
  detach(player: AudioPlaylist): void;
  setEqualizer(enabled: boolean, gains: number[], bass: number, treble: number, boost: number): void;
  setVisualizerEnabled(player: AudioPlaylist, enabled: boolean): boolean;
  getSpectrum(bands: number): number[];
  fade(player: AudioPlaylist, target: number, durationMs: number, token: number): void;
  cancelFade(player: AudioPlaylist): void;
}

export const dsp = requireOptionalNativeModule<MikerDsp>('MikerDsp');
export const capabilities = dsp?.getCapabilities() ?? null;

let nextToken = 1;
const running = new Map<number, { player: AudioPlaylist; done: () => void; timer?: ReturnType<typeof setInterval> }>();

function finish(token: number) {
  const fade = running.get(token);
  if (!fade) return;
  running.delete(token);
  if (fade.timer) clearInterval(fade.timer);
  fade.done();
}
dsp?.addListener('onFadeEnd', ({ token }) => finish(token));

/**
 * Płynna zmiana głośności. Liczy ją kod natywny, bo Android wstrzymuje
 * zegary JavaScriptu, gdy aplikacja działa w tle.
 */
export function fade(player: AudioPlaylist, target: number, durationMs: number, done: () => void) {
  cancelFade(player);
  const token = nextToken++;
  if (dsp) {
    running.set(token, { player, done });
    dsp.fade(player, target, durationMs, token);
    return;
  }
  const start = player.volume;
  const startedAt = Date.now();
  const timer = setInterval(() => {
    const progress = Math.min(1, (Date.now() - startedAt) / durationMs);
    const angle = (progress * Math.PI) / 2;
    player.volume = target > start ? start + (target - start) * Math.sin(angle) : target + (start - target) * Math.cos(angle);
    if (progress >= 1) finish(token);
  }, 40);
  running.set(token, { player, done, timer });
}

export function cancelFade(player: AudioPlaylist) {
  for (const [token, entry] of running) {
    if (entry.player !== player) continue;
    running.delete(token);
    if (entry.timer) clearInterval(entry.timer);
    dsp?.cancelFade(player);
  }
}
