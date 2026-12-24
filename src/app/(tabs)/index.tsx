import { router } from 'expo-router';
import { FlatList, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { playlistGroup, smartPlaylists, type Group } from '../../data/collections';
import { library } from '../../data/library';
import { useStore } from '../../lib/store';
import { formatTotal, tracksLabel } from '../../lib/text';
import { playTracks } from '../../player/engine';
import { importFiles, importFolder, openCollection } from '../../ui/actions';
import { Cover } from '../../ui/Cover';
import { Button, Empty, IconButton, SectionTitle, T } from '../../ui/kit';
import { TabScreen } from '../../ui/Screen';
import { GAP, useTheme } from '../../ui/theme';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 5) return 'Spokojnej nocy';
  if (hour < 18) return 'Dzień dobry';
  return 'Dobry wieczór';
}

export default function HomeScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const tracks = useStore(library, (s) => s.tracks);
  const byId = useStore(library, (s) => s.byId);
  const recentIds = useStore(library, (s) => s.recent);
  const playlists = useStore(library, (s) => s.playlists);

  if (tracks.length === 0) {
    return (
      <TabScreen title={greeting()}>
        <ScrollView>
          <Empty icon="music-box-multiple-outline" title="Dodaj swoją muzykę" text="Wybierz pliki albo cały folder. Tytuły, wykonawcy i okładki wczytają się same. Internet nie jest potrzebny.">
            <Button title="Wybierz pliki" icon="file-music-outline" onPress={importFiles} />
            <Button title="Dodaj folder" icon="folder-music-outline" kind="secondary" onPress={importFolder} />
          </Empty>
        </ScrollView>
      </TabScreen>
    );
  }

  const recent = recentIds.flatMap((id) => byId.get(id) ?? []).slice(0, 20);
  const total = tracks.reduce((sum, t) => sum + t.duration, 0);
  const columns = width >= 700 ? 3 : 2;
  const card = (width - GAP * 2 - 10 * (columns - 1)) / columns;
  const smart = smartPlaylists(tracks);
  const own = playlists.map((p) => playlistGroup(p, byId)).slice(0, 6);

  const tile = (group: Group, type: 'auto' | 'playlista') => (
    <Pressable
      key={type + group.key}
      onPress={() => openCollection(type, group.key)}
      accessibilityRole="button"
      style={({ pressed }) => ({ width: card, height: 64, flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 12, overflow: 'hidden', backgroundColor: pressed ? theme.raised : theme.surface })}>
      <Cover artwork={group.artwork} seed={group.name} size={64} radius={0} />
      <View style={{ flex: 1, paddingRight: 8 }}>
        <T size={14} weight="bold" numberOfLines={2} style={{ lineHeight: 18 }}>{group.name}</T>
        <T size={12} color="dim" numberOfLines={1}>{tracksLabel(group.tracks.length)}</T>
      </View>
    </Pressable>
  );
  const grid = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 10, paddingHorizontal: GAP };

  return (
    <TabScreen title={greeting()} actions={<IconButton icon="history" label="Historia odtwarzania" onPress={() => router.push('/historia')} />}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
        <View style={{ paddingHorizontal: GAP, gap: 14 }}>
          <T color="dim">{tracksLabel(tracks.length)}, {formatTotal(total)} muzyki</T>
          <Button title="Graj losowo" icon="shuffle-variant" onPress={() => playTracks(tracks, null, true)} />
        </View>
        {recent.length > 0 && (
          <>
            <SectionTitle title="Ostatnio odtwarzane" />
            <FlatList
              horizontal
              data={recent}
              keyExtractor={(t) => String(t.id)}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: GAP, gap: 14 }}
              renderItem={({ item, index }) => (
                <Pressable onPress={() => playTracks(recent, index, false)} accessibilityRole="button" style={({ pressed }) => ({ width: 132, opacity: pressed ? 0.7 : 1 })}>
                  <Cover artwork={item.artwork} seed={item.album} size={132} radius={14} />
                  <T size={14} weight="bold" numberOfLines={1} style={{ marginTop: 8 }}>{item.title}</T>
                  <T size={13} color="dim" numberOfLines={1}>{item.artist}</T>
                </Pressable>
              )}
            />
          </>
        )}
        <SectionTitle title="Polecane playlisty" />
        <View style={grid}>{smart.map((g) => tile(g, 'auto'))}</View>
        {own.length > 0 && (
          <>
            <SectionTitle title="Twoje playlisty" action="Wszystkie" onAction={() => router.navigate('/playlisty')} />
            <View style={grid}>{own.map((g) => tile(g, 'playlista'))}</View>
          </>
        )}
      </ScrollView>
    </TabScreen>
  );
}
