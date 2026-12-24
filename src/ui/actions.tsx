import { router } from 'expo-router';
import { View } from 'react-native';
import { albumKey, artistKey, type Group } from '../data/collections';
import * as lib from '../data/library';
import type { Track } from '../data/types';
import { tracksLabel } from '../lib/text';
import { addToQueue } from '../player/engine';
import { Cover } from './Cover';
import { T } from './kit';
import { confirm, openActions, prompt, toast, type SheetAction } from './overlay';

const failed = (error: unknown) => {
  console.warn(error);
  toast(error instanceof Error && /^[A-ZŁŚŻ].*\.$/.test(error.message) ? error.message : 'Nie udało się. Spróbuj ponownie.');
};
/** Uruchamia akcję i zamiast cichej awarii pokazuje komunikat. */
export const run = (action: () => Promise<unknown>) => void action().catch(failed);

export const openCollection = (type: 'album' | 'wykonawca' | 'playlista' | 'auto', key: string) =>
  router.push({ pathname: '/zbior/[...sciezka]', params: { sciezka: [type, key] } });

function describe(result: lib.ImportResult) {
  const parts = [result.added ? `Dodano ${tracksLabel(result.added)}` : 'Brak nowych utworów'];
  if (result.skipped && result.added) parts.push(`${result.skipped} już było w bibliotece`);
  if (result.failed.length) parts.push(`nie udało się: ${result.failed.slice(0, 2).join(', ')}${result.failed.length > 2 ? ` i ${result.failed.length - 2} więcej` : ''}`);
  return parts.join('. ');
}

export const importFiles = () =>
  run(async () => {
    const result = await lib.importFiles();
    if (result) toast(describe(result));
  });
export const importFolder = () =>
  run(async () => {
    const result = await lib.importFolder();
    if (result) toast(describe(result));
  });
export const rescan = () =>
  run(async () => {
    const result = await lib.rescan();
    toast(result.removed ? `${describe(result)}. Usunięto ${result.removed} nieistniejących` : describe(result));
  });

export const addMusic = () =>
  openActions(
    [
      { icon: 'file-music-outline', title: 'Wybierz pliki', onPress: importFiles },
      { icon: 'folder-music-outline', title: 'Dodaj cały folder', onPress: importFolder },
      { icon: 'refresh', title: 'Sprawdź, czy są nowe pliki', onPress: rescan },
    ],
    <T size={20} weight="heavy">Dodaj muzykę</T>
  );

export function chooseItemPlaylist(tracks: Track[]) {
  const add = (id: number, name: string) =>
    run(async () => {
      const count = await lib.addToPlaylist(id, tracks.map((t) => t.id));
      toast(count ? `Dodano do playlisty „${name}”` : `Już jest na playliście „${name}”`);
    });
  openActions(
    [
      { icon: 'plus', title: 'Nowa playlista', onPress: () => newPlaylist(tracks) },
      ...lib.library.get().playlists.map((p): SheetAction => ({ icon: 'playlist-music', title: p.name, onPress: () => add(p.id, p.name) })),
    ],
    <T size={20} weight="heavy">Dodaj do playlisty</T>
  );
}

export const newPlaylist = (tracks: Track[] = []) =>
  prompt('Nowa playlista', 'Utwórz', (name) =>
    run(async () => {
      const id = await lib.createPlaylist(name, tracks.map((t) => t.id));
      if (tracks.length) toast(`Utworzono playlistę „${name}”`);
      else openCollection('playlista', String(id));
    })
  );

export function trackMenu(track: Track, playlistId?: number) {
  const actions: SheetAction[] = [
    { icon: 'playlist-play', title: 'Odtwórz jako następny', onPress: () => (addToQueue([track], 'next'), toast('Zagra jako następny')) },
    { icon: 'playlist-plus', title: 'Dodaj na koniec kolejki', onPress: () => (addToQueue([track], 'end'), toast('Dodano do kolejki')) },
    { icon: 'playlist-music', title: 'Dodaj do playlisty', onPress: () => chooseItemPlaylist([track]) },
    {
      icon: track.favorite ? 'heart' : 'heart-outline',
      title: track.favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych',
      onPress: () => run(() => lib.toggleFavorite(track.id)),
    },
    { icon: 'album', title: 'Pokaż album', onPress: () => openCollection('album', albumKey(track)) },
    { icon: 'account-music', title: 'Pokaż wykonawcę', onPress: () => openCollection('wykonawca', artistKey(track)) },
    { icon: 'pencil-outline', title: 'Edytuj informacje', onPress: () => router.push({ pathname: '/edycja/[id]', params: { id: String(track.id) } }) },
  ];
  if (playlistId !== undefined) {
    actions.push({
      icon: 'playlist-remove',
      title: 'Usuń z tej playlisty',
      onPress: () =>
        run(async () => {
          const playlist = lib.library.get().playlists.find((p) => p.id === playlistId);
          if (playlist) await lib.savePlaylistTracks(playlistId, playlist.trackIds.filter((id) => id !== track.id));
        }),
    });
  }
  actions.push({
    icon: 'delete-outline',
    title: 'Usuń z biblioteki',
    danger: true,
    onPress: () =>
      confirm(
        'Usunąć utwór?',
        track.folder
          ? `„${track.title}” zniknie z biblioteki i playlist. Plik w Twoim folderze zostanie.`
          : `„${track.title}” zniknie z biblioteki i playlist razem z kopią zapisaną w aplikacji.`,
        'Usuń',
        () => run(() => lib.removeTracks([track.id]))
      ),
  });
  openActions(
    actions,
    <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
      <Cover artwork={track.artwork} seed={track.album} size={52} />
      <View style={{ flex: 1 }}>
        <T size={16} weight="bold" numberOfLines={1}>{track.title}</T>
        <T size={14} color="dim" numberOfLines={1}>{track.artist}</T>
      </View>
    </View>
  );
}

export function groupMenu(group: Group, playlistId?: number) {
  const actions: SheetAction[] = [
    { icon: 'playlist-play', title: 'Odtwórz jako następne', onPress: () => (addToQueue(group.tracks, 'next'), toast('Zagra jako następne')) },
    { icon: 'playlist-plus', title: 'Dodaj na koniec kolejki', onPress: () => (addToQueue(group.tracks, 'end'), toast('Dodano do kolejki')) },
    { icon: 'playlist-music', title: 'Dodaj do playlisty', onPress: () => chooseItemPlaylist(group.tracks) },
  ];
  if (playlistId !== undefined) {
    actions.push(
      { icon: 'pencil-outline', title: 'Zmień nazwę', onPress: () => prompt('Zmień nazwę', 'Zapisz', (name) => run(() => lib.renamePlaylist(playlistId, name)), group.name) },
      {
        icon: 'delete-outline',
        title: 'Usuń playlistę',
        danger: true,
        onPress: () =>
          confirm('Usunąć playlistę?', `„${group.name}” zostanie usunięta. Utwory zostaną w bibliotece.`, 'Usuń', () => {
            router.back();
            run(() => lib.deletePlaylist(playlistId));
          }),
      }
    );
  }
  openActions(actions, <T size={18} weight="heavy" numberOfLines={1}>{group.name}</T>);
}
