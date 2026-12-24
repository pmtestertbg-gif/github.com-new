import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import { MIGRATIONS } from './schema';

let opening: Promise<SQLite.SQLiteDatabase> | null = null;

/** Jedno połączenie na całą aplikację. */
export function database(): Promise<SQLite.SQLiteDatabase> {
  opening ??= open().catch((error) => {
    opening = null; // pozwala ponowić próbę
    throw error;
  });
  return opening;
}

async function open() {
  // Na iPhonie folder Dokumenty widać w aplikacji Pliki. Kropka ukrywa bazę przed przypadkowym usunięciem.
  const directory =
    Platform.OS === 'web' ? undefined : String(SQLite.defaultDatabaseDirectory).replace(/SQLite\/?$/, '.baza');
  const db = await SQLite.openDatabaseAsync('miker-player.db', {}, directory);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (let version = row?.user_version ?? 0; version < MIGRATIONS.length; version++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
  return db;
}

let queue: Promise<unknown> = Promise.resolve();
/** Transakcje na jednym połączeniu muszą iść po kolei, inaczej SQLite zgłosi błąd zagnieżdżenia. */
export async function transaction(action: (db: SQLite.SQLiteDatabase) => Promise<void>): Promise<void> {
  const db = await database();
  const run = queue.then(() => db.withTransactionAsync(() => action(db)));
  queue = run.catch(() => {});
  return run;
}
