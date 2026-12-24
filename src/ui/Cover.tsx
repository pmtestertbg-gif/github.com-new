import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { View } from 'react-native';
import { resolveUri } from '../data/files';
import { hashText } from '../lib/text';
import { Icon, T } from './kit';

interface Props {
  artwork: string | null;
  /** Z tego tekstu powstaje kolor okładki zastępczej, zawsze ten sam dla danego albumu. */
  seed: string;
  size: number;
  radius?: number;
  round?: boolean;
}

export const Cover = memo(function Cover({ artwork, seed, size, radius = 8, round }: Props) {
  const box = { width: size, height: size, borderRadius: round ? size / 2 : radius, overflow: 'hidden' as const };
  if (artwork) {
    const uri = resolveUri(artwork);
    return <Image source={{ uri }} recyclingKey={uri} style={box} contentFit="cover" transition={150} cachePolicy="memory-disk" />;
  }
  const hue = hashText(seed) % 360;
  const letter = seed.trim().charAt(0).toUpperCase();
  return (
    <LinearGradient colors={[`hsl(${hue}, 42%, 40%)`, `hsl(${(hue + 40) % 360}, 48%, 20%)`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
      {size > 120 ? (
        <View style={{ opacity: 0.85 }}><Icon name="music-note" size={size * 0.4} /></View>
      ) : (
        <T allowFontScaling={false} size={size * 0.42} weight="heavy" style={{ opacity: 0.9, letterSpacing: 0 }}>{letter || '♪'}</T>
      )}
    </LinearGradient>
  );
});
