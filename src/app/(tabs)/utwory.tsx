import { useDeferredValue, useMemo, useState } from 'react';
import { View } from 'react-native';
import { searchTracks, sortTracks } from '../../data/collections';
import { library } from '../../data/library';
import { settings, type SortKey } from '../../data/settings';
import { useStore } from '../../lib/store';
import { tracksLabel } from '../../lib/text';
import { playTracks } from '../../player/engine';
import { addMusic, importFiles, importFolder } from '../../ui/actions';
import { Button, Chip, Empty, IconButton, T } from '../../ui/kit';
import { openActions } from '../../ui/overlay';
import { TabScreen } from '../../ui/Screen';
import { SearchField } from '../../ui/SearchField';
import { GAP } from '../../ui/theme';
import { TrackList } from '../../ui/TrackList';

const SORTS: Record<SortKey, string> = { title: 'Tytuł', artist: 'Wykonawca', album: 'Album', duration: 'Czas trwania', addedAt: 'Data dodania' };

export default function TracksScreen() {
  const tracks = useStore(library, (s) => s.tracks);
  const sortKey = useStore(settings, (s) => s.sortKey);
  const descending = useStore(settings, (s) => s.sortDescending);
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query); // pisanie zostaje płynne także przy tysiącach utworów
  const sorted = useMemo(() => sortTracks(tracks, sortKey, descending), [tracks, sortKey, descending]);
  const shown = useMemo(() => searchTracks(sorted, deferred), [sorted, deferred]);

  const chooseSort = () =>
    openActions(
      (Object.keys(SORTS) as SortKey[]).map((key) => ({
        icon: key === sortKey ? (descending ? 'sort-descending' : 'sort-ascending') : 'sort',
        title: SORTS[key],
        selected: key === sortKey,
        // Ponowne wybranie tego samego odwraca kolejność.
        onPress: () => settings.set({ sortKey: key, sortDescending: key === sortKey ? !descending : false }),
      })),
      <T size={20} weight="heavy">Sortuj według</T>
    );

  return (
    <TabScreen title="Utwory" actions={<IconButton icon="plus" label="Dodaj muzykę" size={28} onPress={addMusic} />}>
      {tracks.length === 0 ? (
        <Empty icon="music-note-plus" title="Tu pojawią się Twoje utwory" text="Obsługiwane formaty: MP3, AAC, M4A, WAV i FLAC.">
          <Button title="Wybierz pliki" icon="file-music-outline" onPress={importFiles} />
          <Button title="Dodaj folder" icon="folder-music-outline" kind="secondary" onPress={importFolder} />
        </Empty>
      ) : (
        <>
          <SearchField value={query} onChange={setQuery} placeholder="Szukaj tytułu, wykonawcy, albumu" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: GAP, paddingVertical: 12 }}>
            <Chip icon={descending ? 'sort-descending' : 'sort-ascending'} title={SORTS[sortKey]} onPress={chooseSort} />
            <Chip icon="shuffle-variant" title="Losowo" onPress={() => playTracks(shown, null, true)} />
            <T size={13} color="dim" style={{ flex: 1, textAlign: 'right' }}>{tracksLabel(shown.length)}</T>
          </View>
          <TrackList tracks={shown} empty={<Empty icon="magnify" title="Nic nie znaleziono" text={`Brak utworów pasujących do „${deferred}”.`} />} />
        </>
      )}
    </TabScreen>
  );
}
