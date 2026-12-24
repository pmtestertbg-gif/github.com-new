import { ScrollView } from 'react-native';
import { playlistGroup, smartPlaylists } from '../../data/collections';
import { library } from '../../data/library';
import { useStore } from '../../lib/store';
import { tracksLabel } from '../../lib/text';
import { groupMenu, newPlaylist, openCollection } from '../../ui/actions';
import { GroupRow } from '../../ui/GroupRow';
import { Button, Empty, IconButton, SectionTitle } from '../../ui/kit';
import { TabScreen } from '../../ui/Screen';

export default function PlaylistsScreen() {
  const playlists = useStore(library, (s) => s.playlists);
  const byId = useStore(library, (s) => s.byId);
  const smart = smartPlaylists(useStore(library, (s) => s.tracks));
  return (
    <TabScreen title="Playlisty" actions={<IconButton icon="plus" label="Nowa playlista" size={28} onPress={() => newPlaylist()} />}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
        {playlists.length === 0 ? (
          <Empty icon="playlist-music" title="Ułóż pierwszą playlistę" text="Na trening, do auta, na nocną zmianę. Utwory dodasz jednym dotknięciem.">
            <Button title="Nowa playlista" icon="plus" onPress={() => newPlaylist()} />
          </Empty>
        ) : (
          playlists.map((p) => {
            const group = playlistGroup(p, byId);
            return <GroupRow key={p.id} group={group} detail={tracksLabel(group.tracks.length)} onPress={() => openCollection('playlista', group.key)} onLongPress={() => groupMenu(group, p.id)} />;
          })
        )}
        {smart.length > 0 && <SectionTitle title="Układane automatycznie" />}
        {smart.map((g) => <GroupRow key={g.key} group={g} detail={`${g.subtitle}, ${tracksLabel(g.tracks.length)}`} onPress={() => openCollection('auto', g.key)} />)}
      </ScrollView>
    </TabScreen>
  );
}
