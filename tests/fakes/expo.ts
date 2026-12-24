import type { FakePlaylist } from './expo-audio';

/** Atrapa modułu natywnego: fade działa jak na telefonie, korektor tylko zapamiętuje ustawienia. */
const listeners: ((e: { token: number }) => void)[] = [];
const timers = new Map<FakePlaylist, NodeJS.Timeout>();
export const native = { equalizer: null as unknown };
const MikerDsp = {
  getCapabilities: () => ({ engine: 'tap', bands: 10, visualizer: true, visualizerNeedsPermission: false }),
  attach() {},
  detach() {},
  setEqualizer: (...args: unknown[]) => void (native.equalizer = args),
  fade(p: FakePlaylist, target: number, ms: number, token: number) {
    MikerDsp.cancelFade(p);
    const [from, start] = [p.volume, Date.now()];
    timers.set(p, setInterval(() => {
      const k = Math.min(1, (Date.now() - start) / ms);
      p.volume = from + (target - from) * k;
      if (k < 1) return;
      MikerDsp.cancelFade(p);
      setImmediate(() => listeners.forEach((l) => l({ token })));
    }, 10));
  },
  cancelFade(p: FakePlaylist) {
    clearInterval(timers.get(p));
    timers.delete(p);
  },
  addListener(name: string, listener: (e: { token: number }) => void) {
    if (name === 'onFadeEnd') listeners.push(listener);
    return { remove() {} };
  },
};
export const requireOptionalNativeModule = () => MikerDsp;
