import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { searchTracks, sortTracks } from '../../data/collections';
import { addToPlaylist, library } from '../../data/library';
import { useStore } from '../../lib/store';
import { tracksLabel } from '../../lib/text';
import { run } from '../../ui/actions';
import { Cover } from '../../ui/Cover';
import { Button, Empty, Icon, T } from '../../ui/kit';
import { DetailScreen } from '../../ui/Screen';
import { SearchField } from '../../ui/SearchField';
import { GAP, useTheme } from '../../ui/theme';

export default function AddTracksScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlist = useStore(library, (s) => s.playlists.find((p) => String(p.id) === id));
  const tracks = useStore(library, (s) => s.tracks);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const available = useMemo(() => {
    const already = new Set(playlist?.trackIds);
    return sortTracks(tracks.filter((t) => !already.has(t.id)), 'title');
  }, [tracks, playlist]);
  const shown = useMemo(() => searchTracks(available, query), [available, query]);

  const flip = (trackId: number) => {
    const next = new Set(chosen);
    if (!next.delete(trackId)) next.add(trackId);
    setChosen(next);
  };

  return (
    <DetailScreen title={`Dodaj do „${playlist?.name ?? ''}”`} mini={false}>
      <SearchField value={query} onChange={setQuery} placeholder="Szukaj utworu" />
      <FlatList
        data={shown}
        extraData={chosen}
        keyExtractor={(t) => String(t.id)}
        keyboardShouldPersistTaps="handled"
        style={{ marginTop: 8 }}
        ListEmptyComponent={<Empty icon="music-note-off-outline" title="Brak utworów do dodania" text={query ? 'Spróbuj wpisać coś innego.' : 'Wszystko z biblioteki jest już na tej playliście.'} />}
        renderItem={({ item }) => {
          const on = chosen.has(item.id);
          return (
            <Pressable
              onPress={() => flip(item.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${item.title}, ${item.artist}`}
              style={{ height: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GAP, backgroundColor: on ? theme.surface : 'transparent' }}>
              <Cover artwork={item.artwork} seed={item.album} size={44} />
              <View style={{ flex: 1 }}>
                <T weight="bold" numberOfLines={1}>{item.title}</T>
                <T size={13} color="dim" numberOfLines={1}>{item.artist}</T>
              </View>
              <Icon name={on ? 'check-circle' : 'circle-outline'} color={on ? 'accent' : 'dim'} />
            </Pressable>
          );
        }}
      />
      <View style={{ padding: GAP }}>
        <Button
          title={chosen.size ? `Dodaj ${tracksLabel(chosen.size)}` : 'Zaznacz utwory'}
          disabled={!chosen.size || !playlist}
          onPress={() =>
            run(async () => {
              await addToPlaylist(playlist!.id, [...chosen]);
              router.back();
            })
          }
        />
      </View>
    </DetailScreen>
  );
}
