import { createStore } from '../lib/store';
import { readTags, tagsFromFileName } from '../tags';
import { database, transaction } from './db';
import * as files from './files';
import type { Candidate } from './files.types';
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST, type Folder, type Playlist, type Track } from './types';

export interface ImportProgress {
  total: number;
  done: number;
  name: string;
}
export interface ImportResult {
  added: number;
  skipped: number;
  failed: string[];
}

interface LibraryState {
  ready: boolean;
  tracks: Track[];
  byId: ReadonlyMap<number, Track>;
  playlists: Playlist[];
  /** Ostatnio odtwarzane, najnowsze pierwsze, bez powtórzeń. */
  recent: number[];
  folders: Folder[];
  importing: ImportProgress | null;
}

export const library = createStore<LibraryState>({
  ready: false,
  tracks: [],
  byId: new Map(),
  playlists: [],
  recent: [],
  folders: [],
  importing: null,
});

const setTracks = (tracks: Track[]) => library.set({ tracks, byId: new Map(tracks.map((t) => [t.id, t])) });
const patchTracks = (ids: Set<number>, patch: Partial<Track>) =>
  setTracks(library.get().tracks.map((t) => (ids.has(t.id) ? { ...t, ...patch } : t)));

export async function loadLibrary() {
  const db = await database();
  const tracks = await db.getAllAsync<Track>('SELECT * FROM tracks');
  const playlists = await db.getAllAsync<Omit<Playlist, 'trackIds'>>('SELECT * FROM playlists ORDER BY createdAt DESC');
  const links = await db.getAllAsync<{ playlistId: number; trackId: number }>(
    'SELECT playlistId, trackId FROM playlist_tracks ORDER BY position'
  );
  const recent = await db.getAllAsync<{ trackId: number }>(
    'SELECT trackId FROM history GROUP BY trackId ORDER BY MAX(playedAt) DESC LIMIT 100'
  );
  const folders = await db.getAllAsync<Folder>('SELECT * FROM folders ORDER BY addedAt');
  setTracks(tracks);
  library.set({
    ready: true,
    playlists: playlists.map((p) => ({ ...p, trackIds: links.filter((l) => l.playlistId === p.id).map((l) => l.trackId) })),
    recent: recent.map((r) => r.trackId),
    folders,
  });
}

// ---------- Import ----------

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const COLUMNS = [
  'uri', 'fileName', 'title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNo', 'discNo',
  'duration', 'size', 'artwork', 'folder', 'addedAt',
] as const;

async function importCandidates(candidates: Candidate[]): Promise<ImportResult> {
  const result: ImportResult = { added: 0, skipped: 0, failed: [] };
  if (library.get().importing) throw new Error('Import już trwa. Poczekaj, aż się skończy.');
  const db = await database();
  const known = new Set<string>();
  for (const track of library.get().tracks) {
    known.add(track.uri);
    known.add(`${track.fileName}|${track.size}`);
  }
  library.set({ importing: { total: candidates.length, done: 0, name: '' } });
  const added: Track[] = [];
  try {
    for (const [index, candidate] of candidates.entries()) {
      library.set({ importing: { total: candidates.length, done: index, name: candidate.name } });
      await pause(); // oddaje sterowanie, żeby interfejs i muzyka działały płynnie
      const signature = `${candidate.name}|${candidate.size}`;
      if ((candidate.uri && known.has(candidate.uri)) || known.has(signature)) {
        result.skipped++;
        candidate.discard();
        continue;
      }
      try {
        const track = await importOne(db, candidate);
        added.push(track);
        known.add(signature).add(track.uri);
        result.added++;
      } catch (error) {
        console.warn('Import nieudany:', candidate.name, error);
        result.failed.push(candidate.name);
        candidate.discard();
      }
      // Pokazujemy postęp partiami. Odświeżanie po każdym pliku spowalniałoby duże biblioteki.
      if (added.length >= 40) setTracks([...library.get().tracks, ...added.splice(0)]);
    }
  } finally {
    setTracks([...library.get().tracks, ...added]);
    library.set({ importing: null });
  }
  return result;
}

async function importOne(db: Awaited<ReturnType<typeof database>>, candidate: Candidate): Promise<Track> {
  const opened = candidate.open();
  let tags: ReturnType<typeof readTags>;
  try {
    tags = readTags(opened.source);
  } finally {
    opened.close();
  }
  const fallback = tagsFromFileName(candidate.name);
  let artwork: string | null = null;
  try {
    const image = tags.picture?.data ?? candidate.sidecar?.();
    if (image) artwork = files.saveCover(image, tags.picture?.mime ?? 'image/jpeg');
  } catch {
    // Brak okładki nie blokuje importu.
  }
  const uri = await candidate.store();
  const row = {
    uri,
    fileName: candidate.name,
    title: tags.title ?? fallback.title,
    artist: tags.artist ?? tags.albumArtist ?? fallback.artist ?? UNKNOWN_ARTIST,
    album: tags.album ?? UNKNOWN_ALBUM,
    albumArtist: tags.albumArtist ?? null,
    genre: tags.genre ?? null,
    year: tags.year ?? null,
    trackNo: tags.trackNo ?? fallback.trackNo ?? null,
    discNo: tags.discNo ?? null,
    duration: tags.duration ?? 0,
    size: candidate.size,
    artwork,
    folder: candidate.folder,
    addedAt: Date.now(),
  };
  const inserted = await db.runAsync(
    `INSERT INTO tracks (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`,
    COLUMNS.map((column) => row[column])
  );
  return { ...row, id: inserted.lastInsertRowId, favorite: 0, playCount: 0, lastPlayedAt: null, edited: 0 };
}

export async function importFiles(): Promise<ImportResult | null> {
  const picked = await files.pickFiles();
  return picked && importCandidates(picked);
}

export async function importFolder(): Promise<ImportResult | null> {
  const picked = await files.pickFolder();
  if (!picked) return null;
  if (picked.uri) {
    const folder: Folder = { uri: picked.uri, name: picked.name, addedAt: Date.now() };
    const db = await database();
    await db.runAsync('INSERT OR IGNORE INTO folders (uri, name, addedAt) VALUES (?, ?, ?)', folder.uri, folder.name, folder.addedAt);
    if (!library.get().folders.some((f) => f.uri === folder.uri)) library.set({ folders: [...library.get().folders, folder] });
  }
  return importCandidates(picked.candidates);
}

/** Szuka nowych plików we wskazanych folderach i usuwa z biblioteki te, które zniknęły. */
export async function rescan(): Promise<ImportResult & { removed: number }> {
  const candidates = files.listShared();
  const unavailable: string[] = [];
  const present = new Set(candidates.map((c) => c.uri));
  const readable = new Set<string>();
  for (const folder of library.get().folders) {
    try {
      const listed = files.listFolder(folder.uri);
      listed.forEach((c) => present.add(c.uri));
      candidates.push(...listed);
      readable.add(folder.uri);
    } catch {
      unavailable.push(folder.name); // np. wyjęta karta SD: utworów nie usuwamy
    }
  }
  const gone = library
    .get()
    .tracks.filter((t) => (t.folder ? readable.has(t.folder) && !present.has(t.uri) : !files.fileExists(t.uri)))
    .map((t) => t.id);
  if (gone.length) await removeTracks(gone);
  const result = await importCandidates(candidates);
  return { ...result, failed: [...unavailable, ...result.failed], removed: gone.length };
}

export async function removeFolder(uri: string) {
  await removeTracks(library.get().tracks.filter((t) => t.folder === uri).map((t) => t.id));
  await (await database()).runAsync('DELETE FROM folders WHERE uri = ?', uri);
  library.set({ folders: library.get().folders.filter((f) => f.uri !== uri) });
}

// ---------- Utwory ----------

/** Silnik odtwarzania podpina się tutaj, żeby usunąć skasowane utwory z kolejki, zanim zniknie plik. */
export const beforeRemove: { current: ((ids: Set<number>) => void) | null } = { current: null };

export async function removeTracks(ids: number[]) {
  if (ids.length === 0) return;
  const removed = new Set(ids);
  beforeRemove.current?.(removed);
  await transaction(async (db) => {
    for (const id of ids) await db.runAsync('DELETE FROM tracks WHERE id = ?', id);
  });
  const { tracks, playlists, recent } = library.get();
  const left = tracks.filter((t) => !removed.has(t.id));
  tracks.filter((t) => removed.has(t.id)).forEach((t) => files.deleteStored(t.uri));
  removeUnusedCovers(tracks, left);
  setTracks(left);
  library.set({
    playlists: playlists.map((p) => ({ ...p, trackIds: p.trackIds.filter((id) => !removed.has(id)) })),
    recent: recent.filter((id) => !removed.has(id)),
  });
}

function removeUnusedCovers(before: Track[], after: Track[]) {
  const used = new Set(after.map((t) => t.artwork));
  new Set(before.map((t) => t.artwork)).forEach((cover) => cover && !used.has(cover) && files.deleteStored(cover));
}

export type TrackEdit = Partial<Pick<Track, 'title' | 'artist' | 'album' | 'albumArtist' | 'genre' | 'year' | 'trackNo' | 'artwork'>>;

/** Zmienia opis w bibliotece. Pliku muzycznego nie dotykamy, więc edycja niczego nie zepsuje. */
export async function editTracks(ids: number[], edit: TrackEdit) {
  const keys = Object.keys(edit) as (keyof TrackEdit)[];
  if (keys.length === 0 || ids.length === 0) return;
  const before = library.get().tracks;
  const assignments = keys.map((key) => `${key} = ?`).join(', ');
  await transaction(async (db) => {
    for (const id of ids) {
      await db.runAsync(`UPDATE tracks SET ${assignments}, edited = 1 WHERE id = ?`, [...keys.map((key) => edit[key] ?? null), id]);
    }
  });
  patchTracks(new Set(ids), { ...edit, edited: 1 });
  removeUnusedCovers(before, library.get().tracks);
}

export async function toggleFavorite(id: number) {
  const favorite = library.get().byId.get(id)?.favorite ? 0 : 1;
  patchTracks(new Set([id]), { favorite });
  await (await database()).runAsync('UPDATE tracks SET favorite = ? WHERE id = ?', favorite, id);
}

/** Odtwarzacz zna czas dokładniej niż nagłówek pliku. */
export async function correctDuration(id: number, duration: number) {
  patchTracks(new Set([id]), { duration });
  await (await database()).runAsync('UPDATE tracks SET duration = ? WHERE id = ?', duration, id);
}

export async function recordPlay(id: number) {
  const track = library.get().byId.get(id);
  if (!track) return;
  const now = Date.now();
  patchTracks(new Set([id]), { playCount: track.playCount + 1, lastPlayedAt: now });
  library.set({ recent: [id, ...library.get().recent.filter((r) => r !== id)].slice(0, 100) });
  const db = await database();
  await db.runAsync('INSERT INTO history (trackId, playedAt) VALUES (?, ?)', id, now);
  await db.runAsync('UPDATE tracks SET playCount = playCount + 1, lastPlayedAt = ? WHERE id = ?', now, id);
  await db.runAsync('DELETE FROM history WHERE id <= (SELECT MAX(id) - 2000 FROM history)');
}

export async function readHistory(limit = 300) {
  return (await database()).getAllAsync<{ id: number; trackId: number; playedAt: number }>(
    'SELECT * FROM history ORDER BY playedAt DESC LIMIT ?',
    limit
  );
}

export async function clearHistory() {
  await (await database()).runAsync('DELETE FROM history');
  library.set({ recent: [] });
}

// ---------- Playlisty ----------

const patchPlaylist = (id: number, patch: Partial<Playlist>) =>
  library.set({ playlists: library.get().playlists.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

export async function createPlaylist(name: string, trackIds: number[] = []): Promise<number> {
  const createdAt = Date.now();
  const db = await database();
  const { lastInsertRowId: id } = await db.runAsync('INSERT INTO playlists (name, createdAt) VALUES (?, ?)', name, createdAt);
  library.set({ playlists: [{ id, name, createdAt, trackIds: [] }, ...library.get().playlists] });
  if (trackIds.length) await addToPlaylist(id, trackIds);
  return id;
}

export async function renamePlaylist(id: number, name: string) {
  patchPlaylist(id, { name });
  await (await database()).runAsync('UPDATE playlists SET name = ? WHERE id = ?', name, id);
}

export async function deletePlaylist(id: number) {
  await (await database()).runAsync('DELETE FROM playlists WHERE id = ?', id);
  library.set({ playlists: library.get().playlists.filter((p) => p.id !== id) });
}

/** Zwraca liczbę faktycznie dodanych utworów (powtórzenia są pomijane). */
export async function addToPlaylist(id: number, trackIds: number[]): Promise<number> {
  const playlist = library.get().playlists.find((p) => p.id === id);
  if (!playlist) return 0;
  const fresh = [...new Set(trackIds)].filter((t) => !playlist.trackIds.includes(t));
  if (fresh.length) await savePlaylistTracks(id, [...playlist.trackIds, ...fresh]);
  return fresh.length;
}

export async function savePlaylistTracks(id: number, trackIds: number[]) {
  patchPlaylist(id, { trackIds });
  await transaction(async (db) => {
    await db.runAsync('DELETE FROM playlist_tracks WHERE playlistId = ?', id);
    for (const [position, trackId] of trackIds.entries()) {
      await db.runAsync('INSERT INTO playlist_tracks (playlistId, trackId, position) VALUES (?, ?, ?)', id, trackId, position);
    }
  });
}
