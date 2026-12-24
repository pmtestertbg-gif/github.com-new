import { memo, useCallback, type ReactElement } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import type { Track } from '../data/types';
import { useStore } from '../lib/store';
import { formatTime } from '../lib/text';
import { player, playTracks } from '../player/engine';
import { trackMenu } from './actions';
import { Cover } from './Cover';
import { Icon, IconButton, T } from './kit';
import { GAP, useTheme } from './theme';

export const ROW_HEIGHT = 66;

interface RowProps {
  track: Track;
  index: number;
  /** Numer zamiast okładki, na ekranie albumu. */
  numbered?: boolean;
  onPress(index: number): void;
  onMenu(track: Track): void;
}

export const TrackRow = memo(function TrackRow({ track, index, numbered, onPress, onMenu }: RowProps) {
  const theme = useTheme();
  const current = useStore(player, (s) => s.track?.id === track.id);
  const playing = useStore(player, (s) => s.track?.id === track.id && s.playing);
  return (
    <View style={{ height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingRight: 6 }}>
      <Pressable
        onPress={() => onPress(index)}
        onLongPress={() => onMenu(track)}
        accessibilityRole="button"
        accessibilityLabel={`${track.title}, ${track.artist}`}
        accessibilityState={{ selected: current }}
        style={({ pressed }) => ({ flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: 13, paddingLeft: GAP, backgroundColor: pressed ? theme.surface : 'transparent' })}>
        {numbered ? (
          <View style={{ width: 28, alignItems: 'center' }}>
            {current ? <Icon name={playing ? 'volume-high' : 'pause'} size={18} color="accent" /> : <T size={14} color="dim">{track.trackNo ?? index + 1}</T>}
          </View>
        ) : (
          <View>
            <Cover artwork={track.artwork} seed={track.album} size={48} />
            {current && (
              <View style={{ position: 'absolute', inset: 0, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={playing ? 'volume-high' : 'pause'} size={22} color="accent" />
              </View>
            )}
          </View>
        )}
        <View style={{ flex: 1 }}>
          <T weight="bold" numberOfLines={1} color={current ? 'accent' : 'text'}>{track.title}</T>
          <T size={13} color="dim" numberOfLines={1}>{track.artist}</T>
        </View>
        <T size={13} color="dim" style={{ fontVariant: ['tabular-nums'] }}>{track.duration ? formatTime(track.duration) : ''}</T>
      </Pressable>
      <IconButton icon="dots-vertical" label={`Opcje utworu ${track.title}`} size={20} color="dim" onPress={() => onMenu(track)} />
    </View>
  );
});

interface ListProps {
  tracks: Track[];
  header?: ReactElement;
  empty?: ReactElement;
  numbered?: boolean;
  playlistId?: number;
  bottom?: number;
}

export function TrackList({ tracks, header, empty, numbered, playlistId, bottom = 24 }: ListProps) {
  const onPress = useCallback((index: number) => playTracks(tracks, index), [tracks]);
  const onMenu = useCallback((track: Track) => trackMenu(track, playlistId), [playlistId]);
  return (
    <FlatList
      data={tracks}
      keyExtractor={(track) => String(track.id)}
      renderItem={({ item, index }) => <TrackRow track={item} index={index} numbered={numbered} onPress={onPress} onMenu={onMenu} />}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      initialNumToRender={14}
      maxToRenderPerBatch={16}
      windowSize={9}
      removeClippedSubviews
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: bottom }}
    />
  );
}
