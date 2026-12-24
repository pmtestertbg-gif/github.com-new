import type { EqPreset } from '../data/settings';

export const EQ_BANDS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
export const FLAT = 'Płaski';
export const CUSTOM = 'Własny';

const preset = (name: string, gains: number[], bass = 0, treble = 0): EqPreset => ({ name, gains, bass, treble });

export const PRESETS: EqPreset[] = [
  preset(FLAT, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  preset('Rock', [4, 3, 2, 0, -1, -1, 1, 2, 3, 4]),
  preset('Pop', [-1, 0, 1, 3, 4, 3, 1, 0, -1, -1]),
  preset('Jazz', [3, 2, 1, 2, -1, -1, 0, 1, 2, 3]),
  preset('Classical', [3, 3, 2, 1, -1, -1, 0, 2, 3, 3]),
  preset('Dance', [5, 5, 3, 0, 0, -2, -1, 0, 3, 4]),
  preset('Bass Boost', [7, 6, 5, 3, 1, 0, 0, 0, 0, 0]),
  preset('Vocal', [-3, -2, -1, 1, 3, 4, 4, 3, 1, 0]),
];
