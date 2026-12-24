import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { library } from '../data/library';
import { useStore } from '../lib/store';
import { formatTotal, tracksLabel } from '../lib/text';
import { clearQueue, jumpTo, moveInQueue, player, removeFromQueue } from '../player/engine';
import { newPlaylist } from '../ui/actions';
import { Cover } from '../ui/Cover';
import { Empty, Icon, IconButton, T } from '../ui/kit';
import { confirm } from '../ui/overlay';
import { DetailScreen } from '../ui/Screen';
import { GAP, useTheme } from '../ui/theme';

const HEIGHT = 62;

export default function QueueScreen() {
  const theme = useTheme();
  const queue = useStore(player, (s) => s.queue);
  const byId = useStore(library, (s) => s.byId);
  const [editing, setEditing] = useState(false);
  const list = useRef<FlatList>(null);
  const initial = useRef(Math.max(0, queue.index - 1)).current;
  const tracks = queue.items.flatMap((i) => byId.get(i.trackId) ?? []);
  const left = queue.items.slice(Math.max(0, queue.index)).reduce((sum, i) => sum + (byId.get(i.trackId)?.duration ?? 0), 0);

  useEffect(() => {
    if (queue.items.length === 0) setEditing(false);
  }, [queue.items.length]);

  return (
    <DetailScreen
      title="Kolejka"
      actions={
        queue.items.length > 0 && (
          <>
            <IconButton icon="content-save-outline" label="Zapisz kolejkę jako playlistę" onPress={() => newPlaylist(tracks)} />
            <IconButton icon="delete-sweep-outline" label="Wyczyść kolejkę" onPress={() => confirm('Wyczyścić kolejkę?', 'Muzyka się zatrzyma. Utwory zostaną w bibliotece.', 'Wyczyść', clearQueue)} />
            <IconButton icon={editing ? 'check' : 'pencil-outline'} label={editing ? 'Zakończ edycję' : 'Zmień kolejność'} selected={editing} onPress={() => setEditing(!editing)} />
          </>
        )
      }>
      <FlatList
        ref={list}
        data={queue.items}
        extraData={byId}
        keyExtractor={(i) => i.key}
        getItemLayout={(_, index) => ({ length: HEIGHT, offset: HEIGHT * index, index })}
        initialScrollIndex={initial < queue.items.length ? initial : undefined}
        contentContainerStyle={{ paddingBottom: 20 }}
        ListEmptyComponent={<Empty icon="playlist-music-outline" title="Kolejka jest pusta" text="Włącz utwór albo dodaj go z menu z trzema kropkami." />}
        ListFooterComponent={queue.items.length ? <T size={13} color="dim" style={{ textAlign: 'center', padding: 16 }}>{tracksLabel(queue.items.length)}, zostało {formatTotal(left)}</T> : undefined}
        renderItem={({ item, index }) => {
          const track = byId.get(item.trackId);
          const current = index === queue.index;
          if (!track) return <View style={{ height: HEIGHT }} />;
          return (
            <View style={{ height: HEIGHT, flexDirection: 'row', alignItems: 'center', paddingRight: 6, opacity: index < queue.index ? 0.5 : 1, backgroundColor: current ? theme.surface : 'transparent' }}>
              <Pressable onPress={() => jumpTo(index)} accessibilityRole="button" accessibilityState={{ selected: current }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: GAP }}>
                <Cover artwork={track.artwork} seed={track.album} size={44} />
                <View style={{ flex: 1 }}>
                  <T weight="bold" numberOfLines={1} color={current ? 'accent' : 'text'}>{track.title}</T>
                  <T size={13} color="dim" numberOfLines={1}>{track.artist}</T>
                </View>
                {current && !editing && <Icon name="volume-high" size={20} color="accent" />}
              </Pressable>
              {editing && (
                <>
                  <IconButton icon="arrow-up" label={`Przesuń ${track.title} w górę`} size={21} color="dim" disabled={index === 0} onPress={() => moveInQueue(index, index - 1)} style={{ width: 38 }} />
                  <IconButton icon="arrow-down" label={`Przesuń ${track.title} w dół`} size={21} color="dim" disabled={index === queue.items.length - 1} onPress={() => moveInQueue(index, index + 1)} style={{ width: 38 }} />
                </>
              )}
              <IconButton icon="close" label={`Usuń ${track.title} z kolejki`} size={20} color="dim" onPress={() => removeFromQueue(index)} style={{ width: 40 }} />
            </View>
          );
        }}
      />
    </DetailScreen>
  );
}
