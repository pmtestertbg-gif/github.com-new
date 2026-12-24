import { View } from 'react-native';
import { favorites } from '../../data/collections';
import { library } from '../../data/library';
import { useStore } from '../../lib/store';
import { playTracks } from '../../player/engine';
import { Button, Empty } from '../../ui/kit';
import { TabScreen } from '../../ui/Screen';
import { GAP } from '../../ui/theme';
import { TrackList } from '../../ui/TrackList';

export default function FavoritesScreen() {
  const tracks = favorites(useStore(library, (s) => s.tracks));
  return (
    <TabScreen title="Ulubione">
      <TrackList
        tracks={tracks}
        header={
          tracks.length ? (
            <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: GAP, paddingBottom: 12 }}>
              <Button title="Odtwórz" icon="play" onPress={() => playTracks(tracks, 0, false)} style={{ flex: 1 }} />
              <Button title="Losowo" icon="shuffle-variant" kind="secondary" onPress={() => playTracks(tracks, null, true)} style={{ flex: 1 }} />
            </View>
          ) : undefined
        }
        empty={<Empty icon="heart-outline" title="Brak ulubionych" text="Dotknij serca w odtwarzaczu, a utwór trafi tutaj." />}
      />
    </TabScreen>
  );
}
