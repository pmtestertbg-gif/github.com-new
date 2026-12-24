export interface Track {
  id: number;
  /** „doc:…” = plik w pamięci aplikacji (ścieżka względna), „content://…” = plik we wskazanym folderze. */
  uri: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  albumArtist: string | null;
  genre: string | null;
  year: number | null;
  trackNo: number | null;
  discNo: number | null;
  duration: number;
  size: number;
  artwork: string | null;
  folder: string | null;
  addedAt: number;
  favorite: number;
  playCount: number;
  lastPlayedAt: number | null;
  edited: number;
}

export interface Playlist {
  id: number;
  name: string;
  createdAt: number;
  trackIds: number[];
}

export interface Folder {
  uri: string;
  name: string;
  addedAt: number;
}

export const UNKNOWN_ARTIST = 'Nieznany wykonawca';
export const UNKNOWN_ALBUM = 'Nieznany album';
