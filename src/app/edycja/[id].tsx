import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { albumKey } from '../../data/collections';
import { pickCover } from '../../data/files';
import { editTracks, library, type TrackEdit } from '../../data/library';
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST, type Track } from '../../data/types';
import { useStore } from '../../lib/store';
import { tracksLabel } from '../../lib/text';
import { run } from '../../ui/actions';
import { Cover } from '../../ui/Cover';
import { Button, Empty, T } from '../../ui/kit';
import { toast } from '../../ui/overlay';
import { DetailScreen } from '../../ui/Screen';
import { GAP, useTheme } from '../../ui/theme';

function Field({ label, value, onChange, keyboard }: { label: string; value: string; onChange(text: string): void; keyboard?: KeyboardTypeOptions }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <T size={13} weight="bold" color="dim">{label}</T>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        accessibilityLabel={label}
        selectionColor={theme.accent}
        style={{ height: 50, borderRadius: 14, paddingHorizontal: 14, backgroundColor: theme.surface, color: theme.text, fontFamily: 'Manrope_500Medium', fontSize: 16, minWidth: 0 }}
      />
    </View>
  );
}

function Form({ track }: { track: Track }) {
  const theme = useTheme();
  const [form, setForm] = useState({
    title: track.title,
    artist: track.artist,
    album: track.album,
    albumArtist: track.albumArtist ?? '',
    genre: track.genre ?? '',
    year: track.year ? String(track.year) : '',
    trackNo: track.trackNo ? String(track.trackNo) : '',
  });
  const [artwork, setArtwork] = useState(track.artwork);
  const [wholeAlbum, setWholeAlbum] = useState(true);
  const mates = library.get().tracks.filter((t) => albumKey(t) === albumKey(track));
  const field = (key: keyof typeof form, label: string, keyboard?: KeyboardTypeOptions) => (
    <Field label={label} value={form[key]} keyboard={keyboard} onChange={(text) => setForm((f) => ({ ...f, [key]: text }))} />
  );

  const save = () =>
    run(async () => {
      const number = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : null);
      const edit: TrackEdit = {
        title: form.title.trim() || track.fileName,
        artist: form.artist.trim() || UNKNOWN_ARTIST,
        album: form.album.trim() || UNKNOWN_ALBUM,
        albumArtist: form.albumArtist.trim() || null,
        genre: form.genre.trim() || null,
        year: number(form.year),
        trackNo: number(form.trackNo),
        artwork,
      };
      if (artwork !== track.artwork && wholeAlbum) await editTracks(mates.map((t) => t.id), { artwork });
      await editTracks([track.id], edit);
      toast('Zapisano');
      router.back();
    });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      <ScrollView contentContainerStyle={{ padding: GAP, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <Cover artwork={artwork} seed={track.album} size={104} radius={14} />
          <View style={{ flex: 1, gap: 8 }}>
            <Button title="Zmień okładkę" kind="secondary" onPress={() => run(async () => setArtwork((await pickCover()) ?? artwork))} />
            {artwork && <Button title="Usuń okładkę" kind="secondary" onPress={() => setArtwork(null)} />}
          </View>
        </View>
        {artwork !== track.artwork && mates.length > 1 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T style={{ flex: 1 }}>Ta sama okładka dla całego albumu ({tracksLabel(mates.length)})</T>
            <Switch value={wholeAlbum} onValueChange={setWholeAlbum} accessibilityLabel="Okładka dla całego albumu" trackColor={{ true: theme.accent, false: theme.line }} thumbColor={theme.text} />
          </View>
        )}
        {field('title', 'Tytuł')}
        {field('artist', 'Wykonawca')}
        {field('album', 'Album')}
        {field('albumArtist', 'Wykonawca albumu')}
        {field('genre', 'Gatunek')}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {field('year', 'Rok', 'number-pad')}
          {field('trackNo', 'Numer utworu', 'number-pad')}
        </View>
        <T size={13} color="dim">Zmiany zapisują się w bibliotece aplikacji. Sam plik „{track.fileName}” pozostaje nietknięty.</T>
        <Button title="Zapisz" onPress={save} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function EditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const track = useStore(library, (s) => s.byId.get(Number(id)));
  return (
    <DetailScreen title="Edytuj informacje" mini={false}>
      {track ? <Form key={track.id} track={track} /> : <Empty icon="music-note-off-outline" title="Nie ma tego utworu" text="Mógł zostać usunięty z biblioteki." />}
    </DetailScreen>
  );
}
