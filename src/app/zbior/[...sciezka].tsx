import { router, useLocalSearchParams } from 'expo-router';
import { FlatList, Pressable, View } from 'react-native';
import { albumKey, albums, artists, playlistGroup, smartPlaylists, type Group } from '../../data/collections';
import { library } from '../../data/library';
import { useStore } from '../../lib/store';
import { formatTotal, tracksLabel } from '../../lib/text';
import { playTracks } from '../../player/engine';
import { groupMenu, openCollection } from '../../ui/actions';
import { Cover } from '../../ui/Cover';
import { Button, Empty, IconButton, T } from '../../ui/kit';
import { DetailScreen } from '../../ui/Screen';
import { GAP } from '../../ui/theme';
import { TrackList } from '../../ui/TrackList';

/** Wspólny ekran albumu, wykonawcy, playlisty własnej i automatycznej. */
export default function CollectionScreen() {
  const { sciezka } = useLocalSearchParams<{ sciezka: string[] }>();
  const [type, key] = [sciezka?.[0], sciezka?.slice(1).join('/') ?? ''];
  const tracks = useStore(library, (s) => s.tracks);
  const byId = useStore(library, (s) => s.byId);
  const playlist = useStore(library, (s) => (type === 'playlista' ? s.playlists.find((p) => String(p.id) === key) : undefined));

  let group: Group | undefined;
  if (type === 'album') group = albums(tracks).find((g) => g.key === key);
  else if (type === 'wykonawca') group = artists(tracks).find((g) => g.key === key);
  else if (type === 'auto') group = smartPlaylists(tracks).find((g) => g.key === key);
  else if (playlist) group = playlistGroup(playlist, byId);

  if (!group) {
    return (
      <DetailScreen>
        <Empty icon="music-box-outline" title="Nic tu nie ma" text="Te utwory mogły zostać usunięte albo mają zmienione informacje." />
      </DetailScreen>
    );
  }

  const list = group.tracks;
  const keys = type === 'wykonawca' ? new Set(list.map(albumKey)) : null;
  const artistAlbums = keys ? albums(tracks).filter((a) => keys.has(a.key)) : [];
  const total = list.reduce((sum, t) => sum + t.duration, 0);
  const add = playlist && (() => router.push({ pathname: '/dodaj/[id]', params: { id: String(playlist.id) } }));

  const header = (
    <View style={{ paddingBottom: 12 }}>
      <View style={{ alignItems: 'center', paddingHorizontal: 24, gap: 4 }}>
        <Cover artwork={group.artwork} seed={group.name} size={196} radius={18} round={type === 'wykonawca'} />
        <T size={25} weight="heavy" numberOfLines={3} style={{ textAlign: 'center', marginTop: 14 }}>{group.name}</T>
        {group.subtitle !== '' && <T color="dim" style={{ textAlign: 'center' }}>{group.subtitle}</T>}
        <T size={13} color="dim">{tracksLabel(list.length)}{total > 0 ? `, ${formatTotal(total)}` : ''}</T>
      </View>
      {list.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: GAP, marginTop: 18 }}>
          <Button title="Odtwórz" icon="play" onPress={() => playTracks(list, 0, false)} style={{ flex: 1 }} />
          <Button title="Losowo" icon="shuffle-variant" kind="secondary" onPress={() => playTracks(list, null, true)} style={{ flex: 1 }} />
        </View>
      )}
      {artistAlbums.length > 0 && (
        <FlatList
          horizontal
          data={artistAlbums}
          keyExtractor={(a) => a.key}
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 20 }}
          contentContainerStyle={{ gap: 12, paddingHorizontal: GAP }}
          renderItem={({ item }) => (
            <Pressable onPress={() => openCollection('album', item.key)} accessibilityRole="button" style={({ pressed }) => ({ width: 112, opacity: pressed ? 0.7 : 1 })}>
              <Cover artwork={item.artwork} seed={item.name} size={112} radius={12} />
              <T size={13} weight="bold" numberOfLines={1} style={{ marginTop: 6 }}>{item.name}</T>
            </Pressable>
          )}
        />
      )}
    </View>
  );

  return (
    <DetailScreen
      actions={
        <>
          {add && <IconButton icon="plus" label="Dodaj utwory" size={28} onPress={add} />}
          <IconButton icon="dots-vertical" label="Opcje" onPress={() => groupMenu(group, playlist?.id)} />
        </>
      }>
      <TrackList
        tracks={list}
        header={header}
        numbered={type === 'album'}
        playlistId={playlist?.id}
        empty={
          <Empty icon="playlist-plus" title="Playlista jest pusta" text="Wybierz utwory ze swojej biblioteki.">
            {add && <Button title="Dodaj utwory" icon="plus" onPress={add} />}
          </Empty>
        }
      />
    </DetailScreen>
  );
}
