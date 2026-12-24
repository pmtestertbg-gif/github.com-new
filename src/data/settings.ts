import { createStore } from '../lib/store';
import type { RepeatMode } from '../player/queue';
import { database } from './db';

export type ThemeName = 'noc' | 'grafit' | 'granat' | 'amoled';
export type SortKey = 'title' | 'artist' | 'album' | 'duration' | 'addedAt';

export interface EqPreset {
  name: string;
  gains: number[];
  bass: number;
  treble: number;
}

export interface Settings {
  theme: ThemeName;
  accent: string;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  /** Sekundy; 0 = przejście bez przerwy. */
  crossfade: number;
  /** Przywróć ostatnią kolejkę i miejsce po uruchomieniu. */
  resume: boolean;
  autoplay: boolean;
  visualizer: boolean;
  eqEnabled: boolean;
  eqPreset: string;
  eqGains: number[];
  bass: number;
  treble: number;
  boost: number;
  customPresets: EqPreset[];
  sortKey: SortKey;
  sortDescending: boolean;
}

export const settings = createStore<Settings>({
  theme: 'noc',
  accent: '#FFB02E',
  volume: 1,
  shuffle: false,
  repeat: 'off',
  crossfade: 0,
  resume: true,
  autoplay: false,
  visualizer: true,
  eqEnabled: false,
  eqPreset: 'Płaski',
  eqGains: Array(10).fill(0),
  bass: 0,
  treble: 0,
  boost: 0,
  customPresets: [],
  sortKey: 'title',
  sortDescending: false,
});

export async function readValue<T>(key: string): Promise<T | null> {
  const row = await (await database()).getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  try {
    return row ? (JSON.parse(row.value) as T) : null;
  } catch {
    return null;
  }
}

export async function writeValue(key: string, value: unknown) {
  await (await database()).runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, JSON.stringify(value));
}

let timer: ReturnType<typeof setTimeout> | null = null;
export function flushSettings() {
  if (!timer) return;
  clearTimeout(timer);
  timer = null;
  writeValue('settings', settings.get()).catch((e) => console.warn('Zapis ustawień', e));
}

export async function loadSettings() {
  const saved = await readValue<Partial<Settings>>('settings');
  if (saved) settings.set(saved);
  // Przesuwanie suwaka daje dziesiątki zmian na sekundę, a do bazy trafia tylko ostatnia.
  settings.subscribe(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flushSettings, 400);
  });
}
