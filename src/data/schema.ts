/** Kolejne wersje bazy. Istniejących wpisów nie zmieniamy: nowe zmiany dopisujemy na końcu. */
export const MIGRATIONS = [
  `
  CREATE TABLE tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uri TEXT NOT NULL UNIQUE,
    fileName TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    album TEXT NOT NULL,
    albumArtist TEXT,
    genre TEXT,
    year INTEGER,
    trackNo INTEGER,
    discNo INTEGER,
    duration REAL NOT NULL DEFAULT 0,
    size INTEGER NOT NULL DEFAULT 0,
    artwork TEXT,
    folder TEXT,
    addedAt INTEGER NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0,
    playCount INTEGER NOT NULL DEFAULT 0,
    lastPlayedAt INTEGER,
    edited INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX tracks_file ON tracks (fileName, size);
  CREATE TABLE playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  );
  CREATE TABLE playlist_tracks (
    playlistId INTEGER NOT NULL REFERENCES playlists (id) ON DELETE CASCADE,
    trackId INTEGER NOT NULL REFERENCES tracks (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY (playlistId, trackId)
  );
  CREATE TABLE history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trackId INTEGER NOT NULL REFERENCES tracks (id) ON DELETE CASCADE,
    playedAt INTEGER NOT NULL
  );
  CREATE INDEX history_time ON history (playedAt DESC);
  CREATE TABLE folders (uri TEXT PRIMARY KEY, name TEXT NOT NULL, addedAt INTEGER NOT NULL);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
];
