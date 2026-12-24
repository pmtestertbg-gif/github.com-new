import Constants from 'expo-constants';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { library, removeFolder } from '../../data/library';
import { settings, type Settings, type ThemeName } from '../../data/settings';
import { useStore } from '../../lib/store';
import { tracksLabel } from '../../lib/text';
import { dsp } from '../../player/dsp';
import { player } from '../../player/engine';
import { addMusic, rescan, run } from '../../ui/actions';
import { Icon, IconButton, SectionTitle, T, type IconName } from '../../ui/kit';
import { confirm } from '../../ui/overlay';
import { TabScreen } from '../../ui/Screen';
import { sleepLabel, sleepSheet } from '../../ui/sleep';
import { Slider } from '../../ui/Slider';
import { ACCENTS, GAP, THEMES, useTheme } from '../../ui/theme';

function Row({ icon, title, detail, onPress, right }: { icon: IconName; title: string; detail?: string; onPress?(): void; right?: ReactNode }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: GAP, paddingVertical: 11, minHeight: 60, backgroundColor: pressed ? theme.surface : 'transparent' })}>
      <Icon name={icon} color="dim" />
      <View style={{ flex: 1 }}>
        <T size={16}>{title}</T>
        {detail && <T size={13} color="dim">{detail}</T>}
      </View>
      {right ?? (onPress && <Icon name="chevron-right" size={22} color="dim" />)}
    </Pressable>
  );
}

type Toggle = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
function ToggleRow({ name, ...row }: { name: Toggle; icon: IconName; title: string; detail?: string }) {
  const theme = useTheme();
  const value = useStore(settings, (s) => s[name]);
  return (
    <Row
      {...row}
      right={<Switch accessibilityLabel={row.title} value={value} onValueChange={(on) => settings.set({ [name]: on })} trackColor={{ true: theme.accent, false: theme.line }} thumbColor={theme.text} />}
    />
  );
}

export default function SettingsScreen() {
  const theme = useTheme();
  const name = useStore(settings, (s) => s.theme);
  const accent = useStore(settings, (s) => s.accent);
  const crossfade = useStore(settings, (s) => s.crossfade);
  const eq = useStore(settings, (s) => s.eqEnabled);
  const preset = useStore(settings, (s) => s.eqPreset);
  const folders = useStore(library, (s) => s.folders);
  const tracks = useStore(library, (s) => s.tracks);
  const sleep = useStore(player, (s) => s.sleep);

  return (
    <TabScreen title="Ustawienia">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <SectionTitle title="Wygląd" />
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: GAP }}>
          {(Object.keys(THEMES) as ThemeName[]).map((key) => {
            const { label, colors } = THEMES[key];
            return (
              <Pressable
                key={key}
                onPress={() => settings.set({ theme: key })}
                accessibilityRole="radio"
                accessibilityState={{ checked: name === key }}
                accessibilityLabel={`Motyw ${label}`}
                style={{ flex: 1, height: 82, borderRadius: 14, padding: 10, justifyContent: 'space-between', backgroundColor: colors.bg, borderWidth: 2, borderColor: name === key ? theme.accent : colors.line }}>
                <View style={{ gap: 4 }}>
                  <View style={{ width: '80%', height: 6, borderRadius: 3, backgroundColor: colors.raised }} />
                  <View style={{ width: '50%', height: 6, borderRadius: 3, backgroundColor: theme.accent }} />
                </View>
                <T size={12} weight="bold" numberOfLines={1} allowFontScaling={false} style={{ color: colors.text }}>{label}</T>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: GAP, marginTop: 16 }}>
          {ACCENTS.map(({ name: label, color }) => (
            <Pressable
              key={color}
              onPress={() => settings.set({ accent: color })}
              accessibilityRole="radio"
              accessibilityLabel={`Kolor ${label}`}
              accessibilityState={{ checked: accent === color }}
              hitSlop={4}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
              {accent === color && <Icon name="check-bold" size={20} color="onAccent" />}
            </Pressable>
          ))}
        </View>

        <SectionTitle title="Dźwięk" />
        <Row icon="equalizer" title="Korektor dźwięku" detail={eq ? `Włączony: ${preset}` : 'Wyłączony'} onPress={() => router.push('/korektor')} />
        <View style={{ paddingHorizontal: GAP, paddingTop: 8 }}>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
            <Icon name="transition" color="dim" />
            <View style={{ flex: 1 }}>
              <T size={16}>Płynne przejście między utworami</T>
              <T size={13} color="dim">{crossfade ? `Utwory nakładają się przez ${crossfade} s` : 'Wyłączone, utwory grają bez przerwy jeden po drugim'}</T>
            </View>
          </View>
          <View style={{ paddingLeft: 40 }}>
            <Slider label="Czas przejścia" value={crossfade} min={0} max={12} step={1} valueText={`${crossfade} sekund`} onChange={(value) => settings.set({ crossfade: value })} />
          </View>
        </View>
        {dsp && <ToggleRow name="visualizer" icon="chart-bar" title="Wizualizacja dźwięku" detail="Na ekranie odtwarzacza" />}

        <SectionTitle title="Odtwarzanie" />
        <Row icon="timer-outline" title="Wyłącznik czasowy" detail={sleepLabel(sleep)} onPress={sleepSheet} />
        <ToggleRow name="resume" icon="history" title="Pamiętaj, co grało" detail="Po uruchomieniu wróci ta sama kolejka i to samo miejsce w utworze" />
        <ToggleRow name="autoplay" icon="play-circle-outline" title="Graj od razu po uruchomieniu" detail="Wymaga włączonej opcji powyżej" />
        <Row icon="playlist-music-outline" title="Historia odtwarzania" onPress={() => router.push('/historia')} />

        <SectionTitle title="Biblioteka" action="Dodaj muzykę" onAction={addMusic} />
        <Row icon="music-box-multiple-outline" title={tracksLabel(tracks.length)} detail="Wszystko zapisane w telefonie, bez konta i internetu" />
        <Row icon="refresh" title="Odśwież bibliotekę" detail="Znajdzie nowe pliki i usunie wpisy po skasowanych" onPress={rescan} />
        {folders.map((folder) => (
          <Row
            key={folder.uri}
            icon="folder-music-outline"
            title={folder.name}
            detail={tracksLabel(tracks.filter((t) => t.folder === folder.uri).length)}
            right={
              <IconButton
                icon="close"
                label={`Odłącz folder ${folder.name}`}
                color="dim"
                onPress={() => confirm('Odłączyć folder?', `Utwory z folderu „${folder.name}” znikną z biblioteki. Pliki zostaną w telefonie.`, 'Odłącz', () => run(() => removeFolder(folder.uri)))}
              />
            }
          />
        ))}
        {Platform.OS === 'ios' && (
          <T size={13} color="dim" style={{ paddingHorizontal: GAP, paddingTop: 8 }}>
            Muzykę możesz też wrzucić do folderu „Miker Player” w aplikacji Pliki, a potem odświeżyć bibliotekę.
          </T>
        )}
        <T size={13} color="dim" style={{ textAlign: 'center', marginTop: 36 }}>Miker Player {Constants.expoConfig?.version}{'\n'}PM MIKER STUDIO</T>
      </ScrollView>
    </TabScreen>
  );
}
