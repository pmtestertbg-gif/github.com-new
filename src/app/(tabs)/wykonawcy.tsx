import { useMemo, useState } from 'react';
import { FlatList } from 'react-native';
import { albumKey, artists } from '../../data/collections';
import { library } from '../../data/library';
import { useStore } from '../../lib/store';
import { normalize, plural, tracksLabel } from '../../lib/text';
import { groupMenu, importFiles, openCollection } from '../../ui/actions';
import { GroupRow } from '../../ui/GroupRow';
import { Button, Empty } from '../../ui/kit';
import { TabScreen } from '../../ui/Screen';
import { SearchField } from '../../ui/SearchField';

export default function ArtistsScreen() {
  const all = artists(useStore(library, (s) => s.tracks));
  const [query, setQuery] = useState('');
  const shown = useMemo(() => all.filter((a) => normalize(a.name).includes(normalize(query))), [all, query]);
  return (
    <TabScreen title="Wykonawcy">
      {all.length === 0 ? (
        <Empty icon="account-music-outline" title="Nie masz jeszcze wykonawców" text="Lista powstanie z tagów dodanych plików.">
          <Button title="Wybierz pliki" icon="file-music-outline" onPress={importFiles} />
        </Empty>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(a) => a.key}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 24 }}
          ListHeaderComponent={<SearchField value={query} onChange={setQuery} placeholder="Szukaj wykonawcy" />}
          ListHeaderComponentStyle={{ marginBottom: 8 }}
          ListEmptyComponent={<Empty icon="magnify" title="Nic nie znaleziono" text="Spróbuj wpisać inną nazwę." />}
          renderItem={({ item }) => (
            <GroupRow
              round
              group={item}
              detail={`${plural(new Set(item.tracks.map(albumKey)).size, 'album', 'albumy', 'albumów')}, ${tracksLabel(item.tracks.length)}`}
              onPress={() => openCollection('wykonawca', item.key)}
              onLongPress={() => groupMenu(item)}
            />
          )}
        />
      )}
    </TabScreen>
  );
}
