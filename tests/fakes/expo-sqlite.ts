import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/** Prawdziwy SQLite z Node, więc zapytania i migracje są naprawdę sprawdzane. */
const database = new DatabaseSync(':memory:');
const flat = (args: unknown[]) => (Array.isArray(args[0]) ? args[0] : args) as SQLInputValue[];
let inTransaction = false;
const db = {
  execAsync: async (sql: string) => database.exec(sql),
  getAllAsync: async (sql: string, ...args: unknown[]) => database.prepare(sql).all(...flat(args)).map((row) => ({ ...row })),
  getFirstAsync: async (sql: string, ...args: unknown[]) => database.prepare(sql).get(...flat(args)) ?? null,
  runAsync: async (sql: string, ...args: unknown[]) => {
    const result = database.prepare(sql).run(...flat(args));
    return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
  },
  async withTransactionAsync(action: () => Promise<void>) {
    if (inTransaction) throw new Error('cannot start a transaction within a transaction');
    inTransaction = true;
    database.exec('BEGIN');
    try {
      await action();
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    } finally {
      inTransaction = false;
    }
  },
};
export type SQLiteDatabase = typeof db;
export const defaultDatabaseDirectory = '/tmp/SQLite';
export const openDatabaseAsync = async () => db;
