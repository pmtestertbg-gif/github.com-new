import { useMemo, useState } from 'react';
import { FlatList, Pressable, useWindowDimensions } from 'react-native';
import { albums } from '../../data/collections';
import { library } from '../../data/library';
import { useStore } from '../../lib/store';
import { normalize } from '../../lib/text';
import { groupMenu, importFiles, openCollection } from '../../ui/actions';
import { Cover } from '../../ui/Cover';
import { Button, Empty, T } from '../../ui/kit';
import { TabScreen } from '../../ui/Screen';
import { SearchField } from '../../ui/SearchField';
import { GAP } from '../../ui/theme';

export default function AlbumsScreen() {
  const all = albums(useStore(library, (s) => s.tracks));
  const [query, setQuery] = useState('');
  const { width } = useWindowDimensions();
  const columns = Math.max(2, Math.floor((width - GAP) / 180));
  const size = Math.floor((width - GAP * (columns + 1)) / columns);
  const shown = useMemo(() => all.filter((a) => normalize(`${a.name} ${a.subtitle}`).includes(normalize(query))), [all, query]);

  return (
    <TabScreen title="Albumy">
      {all.length === 0 ? (
        <Empty icon="album" title="Nie masz jeszcze albumów" text="Albumy powstaną z tagów dodanych plików.">
          <Button title="Wybierz pliki" icon="file-music-outline" onPress={importFiles} />
        </Empty>
      ) : (
        <FlatList
          key={columns}
          data={shown}
          numColumns={columns}
          keyExtractor={(a) => a.key}
          keyboardShouldPersistTaps="handled"
          columnWrapperStyle={{ gap: GAP, paddingHorizontal: GAP }}
          contentContainerStyle={{ gap: 20, paddingBottom: 28 }}
          ListHeaderComponent={<SearchField value={query} onChange={setQuery} placeholder="Szukaj albumu" />}
          ListEmptyComponent={<Empty icon="magnify" title="Nic nie znaleziono" text="Spróbuj wpisać inną nazwę." />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openCollection('album', item.key)}
              onLongPress={() => groupMenu(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.subtitle}`}
              style={({ pressed }) => ({ width: size, opacity: pressed ? 0.7 : 1 })}>
              <Cover artwork={item.artwork} seed={item.name} size={size} radius={14} />
              <T weight="bold" numberOfLines={1} style={{ marginTop: 9 }}>{item.name}</T>
              <T size={13} color="dim" numberOfLines={1}>{item.subtitle}</T>
            </Pressable>
          )}
        />
      )}
    </TabScreen>
  );
}
