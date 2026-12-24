import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { library } from '../data/library';
import { useStore } from '../lib/store';
import { next, player, progress, toggle } from '../player/engine';
import { Cover } from './Cover';
import { IconButton, T } from './kit';
import { MINI_HEIGHT, useTheme } from './theme';

function Line() {
  const theme = useTheme();
  // Zaokrąglenie do 0,5% ogranicza odświeżanie do momentów, gdy zmianę w ogóle widać.
  const percent = useStore(progress, (s) => (s.duration ? Math.round((s.position / s.duration) * 200) / 2 : 0));
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: 0, height: 2, borderRadius: 1, backgroundColor: theme.line }}>
      <View style={{ width: `${percent}%`, height: 2, borderRadius: 1, backgroundColor: theme.accent }} />
    </View>
  );
}

function ImportBanner() {
  const theme = useTheme();
  const importing = useStore(library, (s) => s.importing);
  if (!importing) return null;
  return (
    <View style={{ marginHorizontal: 8, marginBottom: 6, padding: 12, borderRadius: 14, backgroundColor: theme.raised, gap: 8 }} accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <T size={13} weight="bold" numberOfLines={1} style={{ flex: 1 }}>Dodaję: {importing.name || 'przygotowanie…'}</T>
        <T size={13} color="dim">{importing.done} z {importing.total}</T>
      </View>
      <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.line }}>
        <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.accent, width: `${(importing.done / Math.max(1, importing.total)) * 100}%` }} />
      </View>
    </View>
  );
}

export function MiniPlayer() {
  const theme = useTheme();
  const track = useStore(player, (s) => s.track);
  const playing = useStore(player, (s) => s.playing);
  return (
    <View>
      <ImportBanner />
      {track && (
        <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(160)} style={{ marginHorizontal: 8, height: MINI_HEIGHT, borderRadius: 16, backgroundColor: theme.raised, overflow: 'hidden' }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingRight: 6 }}>
            <Pressable
              onPress={() => router.push('/odtwarzacz')}
              accessibilityRole="button"
              accessibilityLabel={`Otwórz odtwarzacz: ${track.title}, ${track.artist}`}
              style={{ flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 9 }}>
              <Cover artwork={track.artwork} seed={track.album} size={46} radius={10} />
              <View style={{ flex: 1 }}>
                <T weight="bold" numberOfLines={1}>{track.title}</T>
                <T size={13} color="dim" numberOfLines={1}>{track.artist}</T>
              </View>
            </Pressable>
            <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pauza' : 'Odtwórz'} size={30} onPress={toggle} />
            <IconButton icon="skip-next" label="Następny utwór" size={28} onPress={next} />
          </View>
          <Line />
        </Animated.View>
      )}
    </View>
  );
}
