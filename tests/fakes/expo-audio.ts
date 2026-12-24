/*
 * Symulacja AudioPlaylist na podstawie kodu źródłowego expo-audio 58
 * (ios/AudioPlaylist.swift, android/.../AudioPlaylist.kt): kolejność i opóźnienie zdarzeń,
 * przebudowa listy na iOS oraz stan ENDED po wyczyszczeniu na Androidzie.
 */
type Source = { uri: string; name?: string };
const ios = process.env.FAKE_OS === 'ios';

/** Czas trwania w sekundach; „zly” w adresie oznacza uszkodzony plik. */
export const durations = new Map<string, number>();
export const alive = new Set<FakePlaylist>();
export const lockScreen = { owner: null as FakePlaylist | null, title: '' };

export class FakePlaylist {
  sources: Source[] = [];
  index = 0;
  time = 0;
  playing = false;
  loaded = false;
  ended = true;
  broken = false;
  volume = 1;
  loop: 'none' | 'single' = 'none';
  private listeners = new Set<(s: unknown) => void>();
  private timer: NodeJS.Timeout;
  private last = Date.now();
  private sinceStatus = 0;
  private reported = 0;
  private generation = 0;

  constructor() {
    alive.add(this);
    this.timer = setInterval(() => this.tick(), 10);
  }
  get name() {
    return this.sources[this.index]?.name;
  }
  private status(extra: object = {}) {
    // Na iOS, gdy nic nie jest załadowane, indeks pokazuje ostatnio zgłoszoną pozycję.
    const currentIndex = ios && this.ended ? Math.min(this.reported, Math.max(0, this.sources.length - 1)) : this.index;
    const payload = {
      currentIndex, trackCount: this.sources.length, currentTime: this.time, duration: this.loaded ? this.duration : 0,
      playing: this.playing && this.loaded && !this.ended, isBuffering: this.playing && !this.loaded && !this.ended, isLoaded: this.loaded,
      volume: this.volume, didJustFinish: false, ...extra,
    };
    setTimeout(() => this.listeners.forEach((l) => l(payload)), 5); // zdarzenia natywne docierają do JS z opóźnieniem
  }
  private get duration() {
    return durations.get(this.sources[this.index]?.uri) ?? 0;
  }
  private become(index: number) {
    this.index = index;
    this.time = 0;
    this.ended = false;
    this.loaded = false;
    const generation = ++this.generation;
    this.status();
    this.reported = index;
    const bad = this.sources[index]?.uri.includes('zly');
    setTimeout(() => {
      if (generation !== this.generation) return;
      if (bad) {
        this.broken = true;
        this.playing = false;
        if (!ios) this.status({ error: { message: 'Source error', code: 3003 } });
        return; // iOS milczy
      }
      this.loaded = true;
      this.status();
    }, 30);
  }
  private tick() {
    const now = Date.now();
    const delta = (now - this.last) / 1000;
    this.last = now;
    if (!this.playing || !this.loaded || this.ended) return;
    this.time += delta;
    this.sinceStatus += delta;
    if (this.time >= this.duration) {
      if (this.loop === 'single') this.time = 0;
      else if (this.index + 1 < this.sources.length) this.become(this.index + 1);
      else {
        this.playing = false;
        this.status({ didJustFinish: true, playing: false });
        if (ios) this.loaded = false;
        this.ended = true;
      }
    } else if (this.sinceStatus >= 0.05) {
      this.sinceStatus = 0;
      this.status();
    }
  }
  play() {
    if (this.sources.length && !this.ended && !this.broken) this.playing = true;
    this.status();
  }
  pause() {
    this.playing = false;
    this.status();
  }
  next() {
    if (this.index + 1 < this.sources.length) this.become(this.index + 1);
  }
  previous() {
    if (this.index > 0) this.become(this.index - 1);
  }
  skipTo(index: number) {
    if (index < this.sources.length && !this.broken) {
      if (ios) {
        this.ended = true;
        this.status();
      }
      this.become(index);
    }
  }
  async seekTo(seconds: number) {
    this.time = seconds;
    this.status();
  }
  add(source: Source) {
    this.sources.push(source);
    if (ios && this.ended) this.become(this.sources.length - 1);
    this.status();
  }
  remove(index: number) {
    if (index === this.index) throw new Error('Silnik nie powinien usuwać grającego utworu');
    if (ios && index < this.index) throw new Error('Na iOS przerwałoby to muzykę');
    this.sources.splice(index, 1);
    this.status();
  }
  clear() {
    this.playing = false;
    this.sources = [];
    this.index = 0;
    this.reported = 0;
    this.time = 0;
    this.loaded = false;
    this.ended = true;
    this.generation++;
    this.status(ios ? {} : { didJustFinish: true });
  }
  setActiveForLockScreen(_: boolean, meta: { title: string }) {
    lockScreen.owner = this;
    lockScreen.title = meta.title;
  }
  updateLockScreenMetadata(meta: { title: string }) {
    if (lockScreen.owner === this) lockScreen.title = meta.title;
  }
  clearLockScreenControls() {
    if (lockScreen.owner === this) lockScreen.owner = null;
  }
  destroy() {
    clearInterval(this.timer);
    this.playing = false;
    this.listeners.clear();
    alive.delete(this);
    this.clearLockScreenControls();
  }
  addListener(_: string, listener: (s: unknown) => void) {
    this.listeners.add(listener);
    return { remove: () => void this.listeners.delete(listener) };
  }
}
export type AudioPlaylist = FakePlaylist;
export const createAudioPlaylist = () => new FakePlaylist();
export const setAudioModeAsync = async () => {};
