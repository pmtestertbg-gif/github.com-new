import { createAudioPlaylist, setAudioModeAsync, type AudioPlaylist, type AudioPlaylistStatus } from 'expo-audio';
import { AppState } from 'react-native';
import { fileExists, resolveUri } from '../data/files';
import { beforeRemove, correctDuration, library, recordPlay } from '../data/library';
import { flushSettings, readValue, settings, writeValue } from '../data/settings';
import type { Track } from '../data/types';
import { createStore } from '../lib/store';
import { cancelFade, dsp, fade } from './dsp';
import * as q from './queue';

/*
 * SILNIK ODTWARZANIA
 *
 * Dźwięk gra expo-audio. Używamy AudioPlaylist zamiast AudioPlayer, bo tylko ona obsługuje
 * przyciski „następny/poprzedni” na ekranie blokady i w słuchawkach oraz przejścia bez przerwy.
 *
 * Są dwa „decki”, jak u DJ-a. Zwykle gra jeden, a w trakcie crossfade przez chwilę oba.
 * Deck dostaje tylko okno kolejki: poprzedni, bieżący i następny utwór. Dzięki temu
 * system potrafi przełączyć utwór sam, nawet gdy telefon uśpił JavaScript, a kolejka
 * z tysiącami utworów nie zajmuje pamięci.
 *
 * Logika reaguje na zdarzenia odtwarzacza, a nie na zegary JS, bo te w tle stają.
 */

interface Deck {
  playlist: AudioPlaylist;
  /** Klucze pozycji kolejki odpowiadające utworom w odtwarzaczu. */
  keys: string[];
  index: number;
  /** Po przeładowaniu przez moment przychodzą jeszcze zdarzenia starej listy. Pomijamy je. */
  stale: { until: number; sawEmpty: boolean } | null;
  loaded: boolean;
  seekOnLoad: number | null;
  onLockScreen: boolean;
  subscription: { remove(): void };
}

export type SleepTimer = { mode: 'time'; endsAt: number } | { mode: 'track' };

interface PlayerState {
  queue: q.Queue;
  track: Track | null;
  playing: boolean;
  sleep: SleepTimer | null;
  message: string | null;
}

export const player = createStore<PlayerState>({ queue: q.emptyQueue, track: null, playing: false, sleep: null, message: null });
/** Osobno, bo zmienia się 4 razy na sekundę i nie powinno odświeżać list. */
export const progress = createStore({ position: 0, duration: 0 });

const STATUS_INTERVAL = 250;
const SLEEP_FADE = 8;
const LOCK_SCREEN = { showNextTrack: true, showPreviousTrack: true };

let active: Deck | null = null;
let idle: Deck | null = null;
let fadingOut: Deck | null = null;
let finished = false;
let lastCommand = 0;
let failures = 0;
let savedAt = 0;
let playedKey: string | null = null;
let watchdog: ReturnType<typeof setTimeout> | null = null;
let sleepTimeout: ReturnType<typeof setTimeout> | null = null;
let sleepFading = false;

const trackOf = (item: q.QueueItem | undefined) => (item ? (library.get().byId.get(item.trackId) ?? null) : null);
const say = (message: string) => player.set({ message });

// ---------- Decki ----------

function createDeck(): Deck {
  const playlist = createAudioPlaylist({ sources: [], updateInterval: STATUS_INTERVAL, loop: 'none' });
  const deck: Deck = {
    playlist, keys: [], index: 0, stale: null, loaded: false, seekOnLoad: null, onLockScreen: false,
    subscription: playlist.addListener('playlistStatusUpdate', (status) => onStatus(deck, status)),
  };
  return deck;
}

function destroyDeck(deck: Deck) {
  cancelFade(deck.playlist);
  dsp?.detach(deck.playlist);
  deck.subscription.remove();
  deck.playlist.destroy();
}

/** Zdarzenia sprzed wyczyszczenia przychodzą jeszcze przez chwilę, więc trzeba je odsiać. */
function empty(deck: Deck) {
  deck.stale = { until: Date.now() + 1500, sawEmpty: false };
  deck.playlist.clear();
}

function stopDeck(deck: Deck) {
  cancelFade(deck.playlist);
  deck.playlist.pause();
  if (deck.keys.length) empty(deck);
  deck.keys = [];
  deck.onLockScreen = false;
}

const metadata = (track: Track) => ({
  title: track.title,
  artist: track.artist,
  albumTitle: track.album,
  artworkUrl: track.artwork ? resolveUri(track.artwork) : undefined,
});

function showOnLockScreen(deck: Deck, track: Track) {
  if (deck.onLockScreen) {
    deck.playlist.updateLockScreenMetadata(metadata(track));
  } else {
    // Na Androidzie uruchamia to usługę pierwszoplanową, bez której system uciszyłby muzykę w tle.
    deck.playlist.setActiveForLockScreen(true, metadata(track), LOCK_SCREEN);
    deck.onLockScreen = true;
  }
}

const source = (track: Track) => ({ uri: resolveUri(track.uri), name: track.title });

/** Utwór, który ma zagrać po bieżącym, albo null. */
function upcoming(): number | null {
  if (player.get().sleep?.mode === 'track') return null;
  return q.nextIndex(player.get().queue, settings.get().repeat);
}

function fill(deck: Deck, queueIndex: number, volume: number, position: number) {
  const { queue } = player.get();
  const { repeat } = settings.get();
  const before = q.previousIndex({ ...queue, index: queueIndex }, repeat);
  const window = [before === queueIndex ? null : before, queueIndex].filter((i): i is number => i !== null && !!trackOf(queue.items[i]));

  deck.playlist.pause();
  if (deck.keys.length) empty(deck);
  deck.keys = window.map((i) => queue.items[i].key);
  deck.index = window.length - 1;
  deck.loaded = false;
  deck.seekOnLoad = position > 0 ? position : null;
  window.forEach((i) => deck.playlist.add(source(trackOf(queue.items[i])!)));
  deck.playlist.volume = volume;
  deck.playlist.skipTo(deck.index);
}

/** Dopasowuje utwór czekający za bieżącym do aktualnej kolejki. Nie przerywa grania. */
function syncUpcoming() {
  const deck = active;
  if (!deck || deck.keys.length === 0) return;
  const { queue, sleep } = player.get();
  const loop = settings.get().repeat === 'one' && sleep?.mode !== 'track' ? 'single' : 'none';
  if (deck.playlist.loop !== loop) deck.playlist.loop = loop;
  const next = upcoming();
  const item = next === null ? undefined : queue.items[next];
  const track = trackOf(item);
  const wanted = item && track ? item.key : undefined;
  if (deck.keys.length === deck.index + (wanted ? 2 : 1) && deck.keys[deck.index + 1] === wanted) return;
  while (deck.keys.length > deck.index + 1) {
    deck.playlist.remove(deck.keys.length - 1);
    deck.keys.pop();
  }
  if (wanted) {
    deck.playlist.add(source(track!));
    deck.keys.push(wanted);
  }
  dsp?.attach(deck.playlist);
}

// ---------- Uruchamianie utworów ----------

function load(index: number, options: { play: boolean; position?: number }) {
  const { queue } = player.get();
  const track = trackOf(queue.items[index]);
  if (!track) return;
  endCrossfade();
  endSleepFade();
  if (!fileExists(track.uri)) {
    player.set({ queue: { ...queue, index }, track });
    fail(track, 'Nie ma pliku');
    return;
  }
  active ??= createDeck();
  finished = false;
  player.set({ queue: { ...queue, index }, track, playing: options.play });
  progress.set({ position: options.position ?? 0, duration: track.duration });
  fill(active, index, settings.get().volume, options.position ?? 0);
  syncUpcoming();
  if (options.play) start();
}

function start() {
  if (!active) return;
  const { track, queue } = player.get();
  if (!track) return;
  lastCommand = Date.now();
  player.set({ playing: true });
  active.playlist.play();
  showOnLockScreen(active, track);
  started(queue.items[queue.index].key, track);
  armWatchdog();
}

/** Zapis do historii: raz na każde rozpoczęcie utworu, nie przy wznowieniu po pauzie. */
function started(key: string, track: Track) {
  if (playedKey === key) return;
  playedKey = key;
  recordPlay(track.id).catch((e) => console.warn('Historia', e));
}

/** iOS nie zgłasza uszkodzonych plików, więc sprawdzamy, czy utwór faktycznie się wczytał. */
function armWatchdog() {
  if (watchdog) clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    const { track, playing } = player.get();
    if (playing && track && active && !active.loaded) fail(track, 'Nie da się odtworzyć');
  }, 8000);
}

function fail(track: Track, reason: string) {
  say(`${reason}: ${track.title}`);
  failures++;
  if (active) {
    // Po błędzie odtwarzacz zostaje w stanie nie do użycia, dlatego bierzemy nowy.
    destroyDeck(active);
    active = null;
  }
  const next = q.nextIndex(player.get().queue, settings.get().repeat);
  if (next !== null && failures < 5) load(next, { play: true });
  else player.set({ playing: false });
}

// ---------- Zdarzenia odtwarzacza ----------

function onStatus(deck: Deck, status: AudioPlaylistStatus) {
  if (deck.stale && status.trackCount === 0) deck.stale.sawEmpty = true;
  if (deck !== active || status.trackCount === 0) return;
  if (deck.stale) {
    if (!deck.stale.sawEmpty && Date.now() < deck.stale.until) return;
    // Lista już nowa, ale odtwarzacz mógł jeszcze nie przeskoczyć na właściwą pozycję.
    if (status.currentIndex !== deck.index) return;
    deck.stale = null;
  }

  const { track } = player.get();
  const error = (status as { error?: unknown }).error;
  if (error && track) {
    console.warn('Błąd odtwarzania', error);
    fail(track, 'Nie da się odtworzyć');
    return;
  }

  if (status.currentIndex !== deck.index && deck.keys[status.currentIndex]) {
    // Zmiana z systemu: koniec utworu, ekran blokady albo przycisk na słuchawkach.
    if (!deck.loaded && status.currentIndex < deck.index) return;
    onNativeChange(deck, status.currentIndex);
    return;
  }

  if (status.isLoaded && !deck.loaded) {
    deck.loaded = true;
    failures = 0;
    if (deck.seekOnLoad !== null) {
      const target = deck.seekOnLoad;
      deck.seekOnLoad = null;
      deck.playlist.seekTo(target).catch(() => {});
      return;
    }
  }

  syncPlaying(status);
  if (!deck.loaded || deck.seekOnLoad !== null) return;

  progress.set({ position: status.currentTime, duration: status.duration || track?.duration || 0 });
  if (track && status.duration > 0 && Math.abs(status.duration - track.duration) > 1.5) {
    player.set({ track: { ...track, duration: status.duration } });
    correctDuration(track.id, status.duration).catch(() => {});
  }
  if (status.didJustFinish) {
    onQueueEnd();
    return;
  }
  if (status.playing) {
    checkSleep();
    checkCrossfade(status);
    if (Date.now() - savedAt > 5000) saveSession();
  }
}

/** Pauza spoza aplikacji: telefon, odłączone słuchawki, ekran blokady. */
function syncPlaying(status: AudioPlaylistStatus) {
  const { playing } = player.get();
  if (status.playing === playing || status.isBuffering || !status.isLoaded) return;
  if (Date.now() - lastCommand < 700) return;
  player.set({ playing: status.playing });
  if (!status.playing) saveSession();
}

function onNativeChange(deck: Deck, index: number) {
  const { queue } = player.get();
  const position = queue.items.findIndex((i) => i.key === deck.keys[index]);
  const track = trackOf(queue.items[position]);
  if (!track) return;
  if (index < deck.index) {
    // Cofnięcie: przeładowujemy okno, żeby „poprzedni” działał też kolejny raz.
    load(position, { play: player.get().playing });
    return;
  }
  deck.index = index;
  deck.loaded = false;
  player.set({ queue: { ...queue, index: position }, track });
  progress.set({ position: 0, duration: track.duration });
  showOnLockScreen(deck, track);
  playedKey = null;
  started(queue.items[position].key, track);
  syncUpcoming();
  armWatchdog();
  saveSession();
}

function onQueueEnd() {
  finished = true;
  player.set({ playing: false, sleep: null });
  playedKey = null;
  saveSession();
}

// ---------- Crossfade ----------

function checkCrossfade(status: AudioPlaylistStatus) {
  const { crossfade, repeat, volume } = settings.get();
  const next = upcoming();
  if (!crossfade || fadingOut || sleepFading || repeat === 'one' || next === null || !active) return;
  const remaining = status.duration - status.currentTime;
  // Bardzo krótkie nagrania (dżingle, sygnały) przechodzą zwyczajnie.
  if (status.duration < crossfade * 3 || remaining > crossfade || remaining < 1) return;
  const { queue } = player.get();
  const track = trackOf(queue.items[next]);
  if (!track || !fileExists(track.uri)) return;

  const outgoing = active;
  // Stary deck nie może sam przejść dalej, bo ten utwór gra już na drugim.
  while (outgoing.keys.length > outgoing.index + 1) {
    outgoing.playlist.remove(outgoing.keys.length - 1);
    outgoing.keys.pop();
  }
  const incoming = idle ?? createDeck();
  idle = null;
  active = incoming;
  fadingOut = outgoing;
  outgoing.onLockScreen = false;

  player.set({ queue: { ...queue, index: next }, track });
  progress.set({ position: 0, duration: track.duration });
  fill(incoming, next, 0, 0);
  syncUpcoming();
  playedKey = null;
  start();

  const time = (remaining - 0.15) * 1000;
  fade(outgoing.playlist, 0, time, () => {
    if (fadingOut !== outgoing) return;
    fadingOut = null;
    stopDeck(outgoing);
    idle = outgoing;
  });
  fade(incoming.playlist, volume, time, () => {
    incoming.playlist.volume = settings.get().volume;
  });
}

/** Kończy przejście natychmiast: pauza, przewinięcie albo zmiana utworu w jego trakcie. */
function endCrossfade() {
  if (!fadingOut) return;
  const deck = fadingOut;
  fadingOut = null;
  stopDeck(deck);
  idle = deck;
  if (active) {
    cancelFade(active.playlist);
    active.playlist.volume = settings.get().volume;
  }
}

// ---------- Wyłącznik czasowy ----------

function checkSleep() {
  const { sleep } = player.get();
  if (sleep?.mode !== 'time' || sleepFading || !active) return;
  const left = sleep.endsAt - Date.now();
  if (left > SLEEP_FADE * 1000) return;
  endCrossfade();
  sleepFading = true;
  fade(active.playlist, 0, Math.max(500, left), () => {
    pause();
    say('Wyłącznik czasowy zatrzymał muzykę');
    player.set({ sleep: null });
  });
}

function endSleepFade() {
  if (!sleepFading || !active) return;
  sleepFading = false;
  cancelFade(active.playlist);
  active.playlist.volume = settings.get().volume;
}

/** null wyłącza, 'track' zatrzymuje po bieżącym utworze, liczba oznacza minuty. */
export function setSleepTimer(value: number | 'track' | null) {
  if (sleepTimeout) clearTimeout(sleepTimeout);
  sleepTimeout = null;
  endSleepFade();
  player.set({ sleep: value === null ? null : value === 'track' ? { mode: 'track' } : { mode: 'time', endsAt: Date.now() + value * 60_000 } });
  if (typeof value === 'number') {
    // Podczas grania pilnują tego zdarzenia odtwarzacza. Zegar sprząta, gdy muzyka jest zatrzymana.
    sleepTimeout = setTimeout(() => {
      if (!player.get().playing) player.set({ sleep: null });
    }, value * 60_000);
  }
  syncUpcoming();
}

// ---------- Sterowanie z interfejsu ----------

/** `start` = null oznacza „od losowego”, gdy losowanie jest włączone. */
export function playTracks(tracks: Track[], start: number | null = 0, shuffle?: boolean) {
  if (tracks.length === 0) return;
  if (shuffle !== undefined) settings.set({ shuffle });
  const queue = q.createQueue(tracks.map((t) => t.id), start, settings.get().shuffle);
  failures = 0;
  playedKey = null;
  player.set({ queue });
  load(queue.index, { play: true });
}

export function play() {
  const { queue, track } = player.get();
  if (!track || queue.index < 0) return;
  failures = 0;
  if (finished || !active || active.keys.length === 0) {
    const again = finished ? (q.nextIndex(queue, 'off') ?? (queue.items.length > 1 ? 0 : queue.index)) : queue.index;
    load(again, { play: true, position: finished ? 0 : progress.get().position });
  } else start();
}

export function pause() {
  lastCommand = Date.now();
  endCrossfade();
  active?.playlist.pause();
  endSleepFade();
  player.set({ playing: false });
  saveSession();
}

export const toggle = () => (player.get().playing ? pause() : play());

export function next() {
  const index = q.nextIndex(player.get().queue, settings.get().repeat);
  if (index === null) {
    say('To ostatni utwór w kolejce');
    return;
  }
  failures = 0;
  playedKey = null;
  load(index, { play: true });
}

/** Jak w każdym odtwarzaczu: po 3 sekundach cofa na początek, wcześniej do poprzedniego utworu. */
export function previous() {
  const index = q.previousIndex(player.get().queue, settings.get().repeat);
  if (progress.get().position > 3 || index === null) {
    seek(0);
    return;
  }
  failures = 0;
  playedKey = null;
  load(index, { play: true });
}

export function jumpTo(index: number) {
  failures = 0;
  playedKey = null;
  load(index, { play: true });
}

export function seek(seconds: number) {
  const { duration } = progress.get();
  const target = Math.max(0, duration > 0 ? Math.min(seconds, duration - 0.3) : seconds);
  progress.set({ position: target });
  if (!active || active.keys.length === 0 || finished) return;
  endCrossfade();
  if (active.loaded) active.playlist.seekTo(target).catch(() => {});
  else active.seekOnLoad = target;
}

export function setVolume(volume: number) {
  settings.set({ volume });
  if (!active || sleepFading) return;
  endCrossfade();
  active.playlist.volume = volume;
}

export function toggleShuffle() {
  const shuffle = !settings.get().shuffle;
  settings.set({ shuffle });
  player.set({ queue: q.setShuffle(player.get().queue, shuffle) });
  syncUpcoming();
}

export function cycleRepeat() {
  const order: q.RepeatMode[] = ['off', 'all', 'one'];
  const repeat = order[(order.indexOf(settings.get().repeat) + 1) % order.length];
  settings.set({ repeat });
  syncUpcoming();
}

export function addToQueue(tracks: Track[], where: 'next' | 'end') {
  const { queue } = player.get();
  if (queue.items.length === 0) {
    player.set({ queue: q.createQueue(tracks.map((t) => t.id), 0, false) });
    load(0, { play: false });
  } else {
    player.set({ queue: q.enqueue(queue, tracks.map((t) => t.id), where) });
    syncUpcoming();
  }
  saveSession();
}

function changeQueue(change: (queue: q.Queue) => q.Queue) {
  const before = player.get();
  const queue = change(before.queue);
  if (queue === before.queue) return;
  const currentKey = before.queue.items[before.queue.index]?.key;
  const item = queue.items[queue.index];
  if (!item) {
    clearQueue();
    return;
  }
  player.set({ queue });
  if (item.key === currentKey) syncUpcoming();
  else {
    playedKey = null;
    load(queue.index, { play: before.playing });
  }
  saveSession();
}

export const removeFromQueue = (index: number) => changeQueue((queue) => q.removeAt(queue, index));
export const moveInQueue = (from: number, to: number) => changeQueue((queue) => q.move(queue, from, to));

export function clearQueue() {
  endCrossfade();
  if (active) stopDeck(active);
  active?.playlist.clearLockScreenControls();
  playedKey = null;
  finished = false;
  player.set({ queue: q.emptyQueue, track: null, playing: false, sleep: null });
  progress.set({ position: 0, duration: 0 });
  saveSession();
}

export function applyEqualizer() {
  const { eqEnabled, eqGains, bass, treble, boost } = settings.get();
  dsp?.setEqualizer(eqEnabled, eqGains, bass, treble, boost);
}

export const activePlaylist = () => active?.playlist ?? null;

// ---------- Zapamiętywanie miejsca ----------

interface SavedQueue {
  items: number[];
  original: number[] | null;
}
interface SavedPlace {
  index: number;
  position: number;
}
let savedItems: q.QueueItem[] | null = null;

function saveSession() {
  savedAt = Date.now();
  const { queue } = player.get();
  const report = (e: unknown) => console.warn('Zapis sesji', e);
  // Kolejka bywa długa, więc zapisujemy ją tylko po zmianie. Co kilka sekund trafia do bazy samo miejsce.
  if (queue.items !== savedItems) {
    savedItems = queue.items;
    const positions = new Map(queue.items.map((item, i) => [item.key, i]));
    const saved: SavedQueue = {
      items: queue.items.map((i) => i.trackId),
      original: queue.original?.map((i) => positions.get(i.key)!) ?? null,
    };
    writeValue('queue', saved).catch(report);
  }
  const place: SavedPlace = { index: queue.index, position: finished ? 0 : progress.get().position };
  writeValue('place', place).catch(report);
}

async function restoreSession() {
  const session = await readValue<SavedQueue>('queue');
  const place = await readValue<SavedPlace>('place');
  if (!session?.items.length || !place || !settings.get().resume) return;
  const { byId } = library.get();
  let queue = q.createQueue(session.items, place.index, false);
  if (session.original) queue = { ...queue, original: session.original.map((i) => queue.items[i]).filter(Boolean) };
  const currentKey = queue.items[queue.index]?.key;
  queue = q.withoutTracks(queue, new Set(session.items.filter((id) => !byId.has(id))));
  if (queue.index < 0) return;
  player.set({ queue });
  const same = queue.items[queue.index].key === currentKey;
  load(queue.index, { play: settings.get().autoplay, position: same ? place.position : 0 });
}

export async function startEngine() {
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
    allowsRecording: false,
    shouldRouteThroughEarpiece: false,
  });
  applyEqualizer();
  dsp?.addListener('onEffectError', () => {
    settings.set({ eqEnabled: false });
    say('Ten telefon nie pozwala włączyć korektora');
  });
  beforeRemove.current = (ids) => changeQueue((queue) => q.withoutTracks(queue, ids));
  // Po edycji tagów odświeżamy tytuł w odtwarzaczu i na ekranie blokady.
  library.subscribe(() => {
    const { track } = player.get();
    const fresh = track && library.get().byId.get(track.id);
    if (!fresh || fresh === track) return;
    player.set({ track: fresh });
    const changed = fresh.title !== track.title || fresh.artist !== track.artist || fresh.album !== track.album || fresh.artwork !== track.artwork;
    if (changed && active?.onLockScreen) active.playlist.updateLockScreenMetadata(metadata(fresh));
  });
  AppState.addEventListener('change', (state) => {
    if (state === 'active') return;
    saveSession();
    flushSettings();
  });
  await restoreSession();
}
