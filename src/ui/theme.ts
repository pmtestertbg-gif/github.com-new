import { settings, type ThemeName } from '../data/settings';
import { useStore } from '../lib/store';

interface Palette {
  bg: string;
  surface: string;
  raised: string;
  line: string;
  text: string;
  dim: string;
}
export interface Theme extends Palette {
  accent: string;
  onAccent: string;
  danger: string;
}

export const THEMES: Record<ThemeName, { label: string; colors: Palette }> = {
  noc: { label: 'Noc', colors: { bg: '#0D1017', surface: '#151A24', raised: '#202837', line: '#2A3345', text: '#F4F2EC', dim: '#9CA5B6' } },
  grafit: { label: 'Grafit', colors: { bg: '#161616', surface: '#1F1F1F', raised: '#2B2B2B', line: '#383838', text: '#F2F2F2', dim: '#A6A6A6' } },
  granat: { label: 'Granat', colors: { bg: '#0A1330', surface: '#111D42', raised: '#1B2A59', line: '#2A3B70', text: '#F0F3FF', dim: '#9DABD6' } },
  amoled: { label: 'AMOLED', colors: { bg: '#000000', surface: '#0E0E0E', raised: '#1C1C1C', line: '#2A2A2A', text: '#FFFFFF', dim: '#9A9A9A' } },
};

export const ACCENTS = [
  { name: 'Bursztyn', color: '#FFB02E' },
  { name: 'Koral', color: '#FF6F59' },
  { name: 'Róż', color: '#FF6FA8' },
  { name: 'Fiolet', color: '#A98BFF' },
  { name: 'Błękit', color: '#4FB3FF' },
  { name: 'Turkus', color: '#2FD6C3' },
  { name: 'Zieleń', color: '#5BD66F' },
  { name: 'Limonka', color: '#C8E64A' },
];

const cache = new Map<string, Theme>();
export function useTheme(): Theme {
  const name = useStore(settings, (s) => s.theme);
  const accent = useStore(settings, (s) => s.accent);
  const key = name + accent;
  let theme = cache.get(key);
  if (!theme) cache.set(key, (theme = { ...(THEMES[name] ?? THEMES.noc).colors, accent, onAccent: '#14110A', danger: '#FF7A70' }));
  return theme;
}

/** Odstępy i promienie w jednym miejscu, żeby ekrany miały wspólny rytm. */
export const GAP = 16;
export const MINI_HEIGHT = 64;
