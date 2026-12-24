import { compareText, normalize } from '../lib/text';
import type { SortKey } from './settings';
import type { Playlist, Track } from './types';

export interface Group {
  key: string;
  name: string;
  subtitle: string;
  artwork: string | null;
  tracks: Track[];
}

const memo = <A extends object, R>(compute: (a: A) => R) => {
  const cache = new WeakMap<A, R>();
  return (a: A) => {
    let value = cache.get(a);
    if (value === undefined) cache.set(a, (value = compute(a)));
    return value;
  };
};

export function sortTracks(tracks: Track[], key: SortKey, descending = false): Track[] {
  const sign = descending ? -1 : 1;
  const byTitle = (a: Track, b: Track) => compareText(a.title, b.title);
  return tracks.slice().sort((a, b) => {
    let order: number;
    if (key === 'duration') order = a.duration - b.duration;
    else if (key === 'addedAt') order = b.addedAt - a.addedAt; // najnowsze na górze
    else order = compareText(a[key], b[key]);
    return order * sign || (key === 'album' ? albumOrder(a, b) : byTitle(a, b)) || a.id - b.id;
  });
}

export const albumOrder = (a: Track, b: Track) =>
  (a.discNo ?? 1) - (b.discNo ?? 1) || (a.trackNo ?? 9999) - (b.trackNo ?? 9999) || compareText(a.title, b.title);

const haystack = memo((t: Track) => normalize(`${t.title} ${t.artist} ${t.album} ${t.genre ?? ''}`));

/** Każde słowo musi wystąpić: „perfect autobio” znajdzie „Autobiografia – Perfect”. */
export function searchTracks(tracks: Track[], query: string): Track[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return words.length ? tracks.filter((t) => words.every((word) => haystack(t).includes(word))) : tracks;
}

function group(tracks: Track[], keyOf: (t: Track) => string): Map<string, Track[]> {
  const map = new Map<string, Track[]>();
  for (const track of tracks) {
    const key = keyOf(track);
    const list = map.get(key);
    if (list) list.push(track);
    else map.set(key, [track]);
  }
  return map;
}

const albumArtistOf = (list: Track[]) =>
  list[0].albumArtist ?? (list.every((t) => t.artist === list[0].artist) ? list[0].artist : 'Różni wykonawcy');

export const albumKey = (t: Track) => normalize(`${t.album}|${t.albumArtist ?? ''}`);
export const artistKey = (t: Track) => normalize(t.albumArtist && t.albumArtist !== 'Various Artists' && t.artist.startsWith(t.albumArtist) ? t.albumArtist : t.artist);

export const albums = memo((tracks: Track[]): Group[] =>
  [...group(tracks, albumKey)]
    .map(([key, list]) => {
      const sorted = list.slice().sort(albumOrder);
      const year = sorted.find((t) => t.year)?.year;
      const artist = albumArtistOf(sorted);
      return {
        key,
        name: sorted[0].album,
        subtitle: year ? `${artist}, ${year}` : artist,
        artwork: sorted.find((t) => t.artwork)?.artwork ?? null,
        tracks: sorted,
      };
    })
    .sort((a, b) => compareText(a.name, b.name))
);

export const artists = memo((tracks: Track[]): Group[] =>
  [...group(tracks, artistKey)]
    .map(([key, list]) => ({
      key,
      name: list.reduce((short, t) => (t.artist.length < short.length ? t.artist : short), list[0].artist),
      subtitle: '',
      artwork: list.find((t) => t.artwork)?.artwork ?? null,
      tracks: list.slice().sort((a, b) => compareText(a.album, b.album) || albumOrder(a, b)),
    }))
    .sort((a, b) => compareText(a.name, b.name))
);

export const favorites = memo((tracks: Track[]) => sortTracks(tracks.filter((t) => t.favorite), 'title'));

/** Playlisty układane automatycznie z historii słuchania, bez internetu. */
export const smartPlaylists = memo((tracks: Track[]): Group[] => {
  const day = 86_400_000;
  const now = Date.now();
  const make = (key: string, name: string, subtitle: string, list: Track[]): Group => ({
    key, name, subtitle, tracks: list, artwork: list.find((t) => t.artwork)?.artwork ?? null,
  });
  const played = tracks.filter((t) => t.playCount > 0);
  const result = [
    make('najczesciej', 'Najczęściej grane', 'Twoje pewniaki', played.slice().sort((a, b) => b.playCount - a.playCount).slice(0, 50)),
    make('nowe', 'Ostatnio dodane', 'Świeżo w bibliotece', tracks.slice().sort((a, b) => b.addedAt - a.addedAt || b.id - a.id).slice(0, 50)),
    make('zapomniane', 'Dawno nie słuchane', 'Czas do nich wrócić', played.filter((t) => now - (t.lastPlayedAt ?? 0) > 14 * day).sort((a, b) => (a.lastPlayedAt ?? 0) - (b.lastPlayedAt ?? 0)).slice(0, 50)),
    make('nieodkryte', 'Jeszcze nie grane', 'Czekają na pierwszy raz', tracks.filter((t) => t.playCount === 0).slice(0, 50)),
  ];
  const weight = (g: Group) => g.tracks.reduce((sum, t) => sum + t.playCount, 0);
  for (const artist of artists(tracks).filter((g) => g.tracks.length >= 4 && weight(g) > 0).sort((a, b) => weight(b) - weight(a)).slice(0, 3)) {
    result.push(make(`miks:${artist.key}`, `Miks: ${artist.name}`, 'Ulubiony wykonawca', artist.tracks));
  }
  return result.filter((g) => g.tracks.length > 0);
});

export function playlistGroup(playlist: Playlist, byId: ReadonlyMap<number, Track>): Group {
  const tracks = playlist.trackIds.flatMap((id) => byId.get(id) ?? []);
  return { key: String(playlist.id), name: playlist.name, subtitle: '', artwork: tracks.find((t) => t.artwork)?.artwork ?? null, tracks };
}
