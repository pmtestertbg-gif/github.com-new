/*
 * Test całej logiki (import → baza → kolejka → silnik) na symulowanym odtwarzaczu.
 * Uruchamiany dwa razy: FAKE_OS=android i FAKE_OS=ios.
 */
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { alive, durations, lockScreen, type FakePlaylist } from './fakes/expo-audio';
import { picker } from './fakes/expo-document-picker';
import { Directory, File } from './fakes/expo-file-system';
import { native } from './fakes/expo';
import { resolveUri } from '../src/data/files';
import * as lib from '../src/data/library';
import { flushSettings, loadSettings, settings } from '../src/data/settings';
import type { Track } from '../src/data/types';
import * as engine from '../src/player/engine';

const OS = process.env.FAKE_OS ?? 'android';
const fixture = (name: string) => join(import.meta.dirname, '.fixtures', name);
const music = mkdtempSync(join(tmpdir(), 'muzyka-'));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, check: () => unknown, ms = 4000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (check()) return;
  assert.fail(`Nie doczekano się: ${what}. Stan: ${title()}, gra=${engine.player.get().playing}, poz=${engine.progress.get().position.toFixed(2)}`);
}
const title = () => engine.player.get().track?.title;
const sounding = () => [...alive].filter((p) => p.playing && p.loaded && !p.ended);
const audible = (): FakePlaylist => {
  assert.equal(sounding().length, 1, 'gra dokładnie jeden odtwarzacz');
  return sounding()[0];
};
let tracks: Track[] = [];
const named = (...names: string[]) => names.map((n) => lib.library.get().tracks.find((t) => t.title === n)!);
/** Interfejs, dźwięk i ekran blokady mówią o tym samym utworze. */
async function playsTogether(name: string, ms?: number) {
  await until(`gra ${name}`, () => title() === name && sounding().length === 1 && sounding()[0].name === name, ms);
  assert.equal(lockScreen.title, name);
  assert.equal(engine.player.get().playing, true);
}

before(async () => {
  for (const n of ['A', 'B', 'C', 'D', 'zly']) copyFileSync(fixture('cbr.mp3'), join(music, `${n}.mp3`));
  // Różny rozmiar, żeby nie uznać ich za powtórzenia.
  ['A', 'B', 'C', 'D', 'zly'].forEach((n, i) => writeFileSync(join(music, `${n}.mp3`), new Uint8Array(i + 1), { flag: 'a' }));
  await loadSettings();
  await lib.loadLibrary();
  await engine.startEngine();
});
after(() => [...alive].forEach((p) => p.destroy()));
beforeEach(() => {
  engine.clearQueue();
  engine.setSleepTimer(null);
  settings.set({ shuffle: false, repeat: 'off', crossfade: 0, volume: 1 });
});

test('import plików: tagi, okładka, kopia w aplikacji, pomijanie powtórzeń', async () => {
  picker.files = [...['A', 'B', 'C', 'D', 'zly'].map((n) => join(music, `${n}.mp3`)), fixture('v23.mp3')];
  assert.deepEqual(await lib.importFiles(), { added: 6, skipped: 0, failed: [] });
  assert.deepEqual(await lib.importFiles(), { added: 0, skipped: 6, failed: [] });
  tracks = lib.library.get().tracks;
  tracks.forEach((t) => {
    assert.ok(t.uri.startsWith('doc:Muzyka/'), t.uri);
    assert.ok(new File(resolveUri(t.uri)).exists);
    durations.set(resolveUri(t.uri), 1);
  });
  const tagged = named('Żółta_łódź')[0];
  assert.equal(tagged.artist, 'Zażółć');
  assert.ok(new File(resolveUri(tagged.artwork!)).exists);
});

test('przechodzi do następnego utworu, a na końcu kolejki się zatrzymuje', async () => {
  engine.playTracks(named('A', 'B', 'C'));
  await playsTogether('A');
  await playsTogether('B');
  await playsTogether('C');
  await until('koniec', () => !engine.player.get().playing);
  assert.equal(sounding().length, 0);
  engine.play(); // po końcu startuje od początku kolejki
  await playsTogether('A');
});

test('przyciski w aplikacji i na ekranie blokady', async () => {
  engine.playTracks(named('A', 'B', 'C', 'D'), 1);
  await playsTogether('B');
  engine.next();
  await playsTogether('C');
  audible().previous(); // słuchawki albo ekran blokady
  await playsTogether('B');
  await sleep(60);
  audible().previous(); // kolejne cofnięcie też musi działać
  await playsTogether('A');
  audible().next();
  await playsTogether('B');
  audible().next();
  await playsTogether('C');
  engine.previous();
  await playsTogether('B');
});

test('szybkie klikanie „następny” nie rozjeżdża stanu', async () => {
  engine.playTracks(named('A', 'B', 'C', 'D'));
  engine.next();
  engine.next();
  engine.previous();
  engine.next();
  await playsTogether('C');
  await sleep(200);
  await playsTogether('C');
});

test('pauza z zewnątrz (telefon, wyjęte słuchawki) i wznowienie', async () => {
  durations.set(resolveUri(named('A')[0].uri), 30);
  engine.playTracks(named('A', 'B'));
  await playsTogether('A');
  await sleep(800);
  const deck = audible();
  deck.pause();
  await until('pauza widoczna w aplikacji', () => !engine.player.get().playing);
  deck.play();
  await until('wznowienie widoczne w aplikacji', () => engine.player.get().playing);
  engine.pause();
  assert.equal(sounding().length, 0);
  const place = engine.progress.get().position;
  engine.play();
  await playsTogether('A');
  assert.ok(audible().time >= place - 0.1);
  engine.seek(20);
  await until('przewinięcie', () => audible().time >= 20 && engine.progress.get().position >= 20);
  durations.set(resolveUri(named('A')[0].uri), 1);
});

test('powtarzanie utworu i kolejki', async () => {
  settings.set({ repeat: 'one' });
  engine.playTracks(named('A', 'B'));
  await playsTogether('A');
  await sleep(1500);
  await playsTogether('A');
  engine.cycleRepeat(); // one → off
  await playsTogether('B');
  engine.cycleRepeat(); // off → all
  await playsTogether('A');
  await playsTogether('B');
  await playsTogether('A');
});

test('zmiany kolejki w trakcie grania nie przerywają muzyki', async () => {
  durations.set(resolveUri(named('A')[0].uri), 2);
  engine.playTracks(named('A', 'B', 'C'));
  await playsTogether('A');
  await sleep(50);
  const deck = audible();
  engine.addToQueue(named('D'), 'next');
  engine.moveInQueue(3, 2); // A D C B
  engine.toggleShuffle();
  engine.toggleShuffle();
  engine.removeFromQueue(1); // bez D
  engine.addToQueue(named('D'), 'next');
  assert.equal(audible(), deck);
  assert.ok(deck.time > 0);
  await playsTogether('D');
  engine.removeFromQueue(engine.player.get().queue.index); // usunięcie grającego włącza kolejny
  await playsTogether('B');
  durations.set(resolveUri(named('A')[0].uri), 1);
});

test('crossfade: oba utwory słychać naraz, głośność wraca do pełnej', async () => {
  for (const t of named('A', 'B', 'C')) durations.set(resolveUri(t.uri), 6);
  settings.set({ crossfade: 2, volume: 0.8 });
  engine.playTracks(named('A', 'B', 'C'));
  await playsTogether('A');
  engine.seek(3.6);
  await until('oba grają', () => sounding().length === 2);
  assert.equal(title(), 'B');
  assert.equal(lockScreen.title, 'B');
  await sleep(900);
  const volumes = sounding().map((p) => p.volume);
  assert.ok(volumes.every((v) => v > 0.1 && v < 0.75), `${volumes}`);
  await until('przejście zakończone', () => sounding().length === 1);
  await sleep(150);
  assert.equal(audible().name, 'B');
  assert.equal(audible().volume, 0.8);
  // Drugie przejście używa pierwszego decka ponownie. Przerywamy je pauzą.
  engine.seek(4.2);
  await until('drugie przejście', () => sounding().length === 2);
  assert.equal(title(), 'C');
  engine.pause();
  assert.equal(sounding().length, 0);
  engine.play();
  await playsTogether('C');
  assert.equal(audible().volume, 0.8);
  assert.ok(alive.size <= 2, 'odtwarzacze nie przeciekają');
  for (const t of named('A', 'B', 'C')) durations.set(resolveUri(t.uri), 1);
});

test('uszkodzony lub skasowany plik jest pomijany', async () => {
  engine.playTracks(named('zly', 'B'));
  await playsTogether('B', OS === 'ios' ? 9500 : 3000);
  engine.playTracks(named('A', 'zly', 'C'));
  await playsTogether('A');
  await playsTogether('C', OS === 'ios' ? 11000 : 3000);
  engine.playTracks(named('zly'));
  await until('zatrzymanie', () => !engine.player.get().playing, 9500);
});

test('wyłącznik czasowy i zatrzymanie po utworze', async () => {
  durations.set(resolveUri(named('A')[0].uri), 30);
  engine.playTracks(named('A', 'B'));
  await playsTogether('A');
  engine.setSleepTimer(1.2 / 60);
  await until('cisza', () => !engine.player.get().playing, 3000);
  assert.equal(engine.player.get().sleep, null);
  assert.equal(sounding().length, 0);
  engine.play();
  await playsTogether('A');
  assert.equal(audible().volume, 1);
  durations.set(resolveUri(named('A')[0].uri), 1);
  settings.set({ repeat: 'one' });
  engine.playTracks(named('A', 'B'));
  await playsTogether('A');
  engine.setSleepTimer('track');
  await until('stop po utworze', () => !engine.player.get().playing);
  assert.equal(title(), 'A');
});

test('usunięcie grającego utworu z biblioteki', async () => {
  picker.files = [fixture('v24.mp3')];
  await lib.importFiles();
  const extra = lib.library.get().tracks.at(-1)!;
  durations.set(resolveUri(extra.uri), 30);
  engine.playTracks([extra, ...named('B')]);
  await until('gra', () => sounding().length === 1);
  await lib.removeTracks([extra.id]);
  await playsTogether('B');
  assert.ok(!new File(resolveUri(extra.uri)).exists);
  assert.ok(named('B')[0]);
});

test('folder: Android czyta na miejscu, iOS kopiuje; okładka z cover.jpg; usunięte znikają', async () => {
  const folder = join(music, 'Płyta');
  mkdirSync(join(folder, 'CD1'), { recursive: true });
  copyFileSync(fixture('a.flac'), join(folder, 'CD1', '01 - Utwór ze spacją.flac'));
  writeFileSync(join(folder, 'CD1', 'Bez okładki.mp3'), Buffer.concat([new File(fixture('mpeg2.mp3')).bytesSync(), Buffer.from('x')]));
  copyFileSync(fixture('cover.jpg'), join(folder, 'CD1', 'Cover.jpg'));
  Directory.next = folder;
  const result = await lib.importFolder();
  assert.equal(result!.added, 2);
  const track = lib.library.get().tracks.find((t) => t.fileName === 'Bez okładki.mp3')!;
  assert.ok(track.artwork);
  assert.equal(lib.library.get().folders.length, OS === 'android' ? 1 : 0);
  assert.equal(track.uri.startsWith('doc:'), OS === 'ios');
  rmSync(OS === 'android' ? join(folder, 'CD1', 'Bez okładki.mp3') : new File(resolveUri(track.uri)).path);
  const scan = await lib.rescan();
  assert.equal(scan.removed, 1);
  assert.equal(scan.added, 0);
  if (OS === 'android') {
    await lib.removeFolder(lib.library.get().folders[0].uri);
    assert.ok(existsSync(join(folder, 'CD1', '01 - Utwór ze spacją.flac')), 'pliki użytkownika zostają');
  }
});

test('playlisty, ulubione, edycja i korektor przetrwają ponowne uruchomienie', async () => {
  const [a, b, c] = named('A', 'B', 'C');
  const id = await lib.createPlaylist('Do auta', [c.id, a.id]);
  assert.equal(await lib.addToPlaylist(id, [a.id, b.id]), 1);
  await Promise.all([lib.savePlaylistTracks(id, [b.id, c.id, a.id]), lib.editTracks([a.id], { artist: 'Zmieniony' }), lib.toggleFavorite(b.id)]);
  settings.set({ eqEnabled: true, eqGains: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], accent: '#4FB3FF' });
  engine.applyEqualizer();
  assert.deepEqual((native.equalizer as unknown[])[1], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  flushSettings();
  await sleep(20);
  const played = lib.library.get().recent.slice();
  assert.ok(played.length >= 3);
  lib.library.set({ tracks: [], playlists: [], recent: [] });
  settings.set({ accent: '#000000' });
  await lib.loadLibrary();
  await loadSettings();
  assert.deepEqual(lib.library.get().playlists[0].trackIds, [b.id, c.id, a.id]);
  assert.equal(lib.library.get().byId.get(a.id)!.artist, 'Zmieniony');
  assert.equal(lib.library.get().byId.get(b.id)!.favorite, 1);
  assert.deepEqual(lib.library.get().recent, played);
  assert.equal(settings.get().accent, '#4FB3FF');
});

test('po restarcie wraca kolejka i miejsce w utworze', async () => {
  for (const t of named('A', 'B', 'C')) durations.set(resolveUri(t.uri), 30);
  settings.set({ shuffle: false });
  engine.playTracks(named('A', 'B', 'C'), 1);
  await playsTogether('B');
  await until('czas z odtwarzacza', () => engine.progress.get().duration === 30);
  engine.seek(12);
  await until('przewinięcie', () => audible().time >= 12);
  engine.pause();
  await sleep(50);
  engine.player.set({ queue: { items: [], original: null, index: -1 }, track: null });
  engine.progress.set({ position: 0, duration: 0 });
  await engine.startEngine();
  assert.equal(title(), 'B');
  assert.equal(engine.player.get().queue.items.length, 3);
  assert.equal(engine.player.get().playing, false);
  assert.ok(engine.progress.get().position >= 12);
  engine.play();
  await playsTogether('B');
  await until('gra od zapamiętanego miejsca', () => audible().time >= 12 && engine.progress.get().position >= 12);
});
