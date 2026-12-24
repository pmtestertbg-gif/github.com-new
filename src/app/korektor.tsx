import { useWindowDimensions, ScrollView, Switch, View } from 'react-native';
import { settings, type EqPreset, type Settings } from '../data/settings';
import { useStore } from '../lib/store';
import { capabilities, dsp } from '../player/dsp';
import { applyEqualizer } from '../player/engine';
import { CUSTOM, EQ_BANDS, FLAT, PRESETS } from '../player/presets';
import { Button, Chip, Empty, Icon, SectionTitle, T } from '../ui/kit';
import { openActions, prompt, toast } from '../ui/overlay';
import { DetailScreen } from '../ui/Screen';
import { Slider } from '../ui/Slider';
import { GAP, useTheme } from '../ui/theme';

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

function change(patch: Partial<Settings>) {
  settings.set(patch);
  applyEqualizer();
}

function Knob({ title, value, min, max, onChange }: { title: string; value: number; min: number; max: number; onChange(value: number): void }) {
  return (
    <View style={{ paddingHorizontal: GAP, marginTop: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={15}>{title}</T>
        <T size={14} weight="bold" color={value ? 'accent' : 'dim'}>{signed(value)} dB</T>
      </View>
      <Slider label={title} value={value} min={min} max={max} step={1} fromCenter={min < 0} valueText={`${signed(value)} decybeli`} onChange={onChange} />
    </View>
  );
}

export default function EqualizerScreen() {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const enabled = useStore(settings, (s) => s.eqEnabled);
  const presetName = useStore(settings, (s) => s.eqPreset);
  const gains = useStore(settings, (s) => s.eqGains);
  const bass = useStore(settings, (s) => s.bass);
  const treble = useStore(settings, (s) => s.treble);
  const boost = useStore(settings, (s) => s.boost);
  const custom = useStore(settings, (s) => s.customPresets);

  // Każda zmiana włącza korektor, bo inaczej suwaki wyglądałyby na zepsute.
  const choose = (p: EqPreset) => change({ eqEnabled: true, eqPreset: p.name, eqGains: p.gains, bass: p.bass, treble: p.treble });
  const adjust = (patch: Partial<Settings>) => change({ eqEnabled: true, eqPreset: CUSTOM, ...patch });

  const save = () =>
    prompt('Nazwa ustawienia', 'Zapisz', (name) => {
      if (PRESETS.some((p) => p.name.toLowerCase() === name.toLowerCase()) || name === CUSTOM) {
        toast('Ta nazwa jest zajęta. Wybierz inną.');
        return;
      }
      const next: EqPreset = { name, gains, bass, treble };
      change({ eqPreset: name, customPresets: [...custom.filter((p) => p.name !== name), next] });
      toast(`Zapisano „${name}”`);
    });
  const manage = () =>
    openActions(
      custom.map((p) => ({
        icon: 'delete-outline',
        title: `Usuń „${p.name}”`,
        danger: true,
        onPress: () => settings.set({ customPresets: custom.filter((c) => c !== p), eqPreset: presetName === p.name ? CUSTOM : presetName }),
      })),
      <T size={20} weight="heavy">Własne ustawienia</T>
    );

  if (!dsp) {
    return (
      <DetailScreen title="Korektor">
        <Empty icon="equalizer" title="Korektor działa w zbudowanej aplikacji" text="Podgląd w przeglądarce i Expo Go nie zawiera modułu dźwięku. Zbuduj plik APK lub wersję na iPhone’a." />
      </DetailScreen>
    );
  }

  const column = Math.min(56, (width - 24) / 10);
  const slider = Math.max(150, Math.min(240, height * 0.27));
  return (
    <DetailScreen
      title="Korektor"
      actions={
        <Switch accessibilityLabel="Korektor włączony" value={enabled} onValueChange={(on) => change({ eqEnabled: on })} trackColor={{ true: theme.accent, false: theme.line }} thumbColor={theme.text} style={{ marginRight: 10 }} />
      }>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: GAP, paddingVertical: 8 }}>
          {presetName === CUSTOM && <Chip title={CUSTOM} selected={enabled} onPress={() => change({ eqEnabled: true })} />}
          {[...custom, ...PRESETS].map((p) => <Chip key={p.name} title={p.name} selected={enabled && presetName === p.name} onPress={() => choose(p)} />)}
        </ScrollView>

        <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 12, opacity: enabled ? 1 : 0.5 }}>
          {gains.map((gain, i) => (
            <View key={EQ_BANDS[i]} style={{ width: column, alignItems: 'center' }}>
              <T size={11} weight="bold" allowFontScaling={false} color={gain ? 'accent' : 'dim'}>{signed(gain)}</T>
              <Slider
                vertical
                fromCenter
                length={slider}
                label={`Pasmo ${EQ_BANDS[i]} Hz`}
                valueText={`${signed(gain)} decybeli`}
                value={gain}
                min={-12}
                max={12}
                step={1}
                onChange={(value) => adjust({ eqGains: settings.get().eqGains.map((g, k) => (k === i ? value : g)) })}
              />
              <T size={11} allowFontScaling={false} color="dim">{EQ_BANDS[i]}</T>
            </View>
          ))}
        </View>

        <SectionTitle title="Barwa i moc" />
        <Knob title="Basy" value={bass} min={-10} max={10} onChange={(value) => adjust({ bass: value })} />
        <Knob title="Wysokie tony" value={treble} min={-10} max={10} onChange={(value) => adjust({ treble: value })} />
        <Knob title="Wzmocnienie dźwięku" value={boost} min={0} max={12} onChange={(value) => change({ eqEnabled: true, boost: value })} />
        {boost >= 7 && (
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: GAP, marginTop: 4 }}>
            <Icon name="ear-hearing" size={20} color="accent" />
            <T size={13} color="dim" style={{ flex: 1 }}>To dużo. W słuchawkach zacznij od niskiej głośności, żeby chronić słuch.</T>
          </View>
        )}
        {capabilities?.engine === 'legacy' && (
          <T size={13} color="dim" style={{ paddingHorizontal: GAP, marginTop: 10 }}>
            Ten Android ma sprzętowo mniej pasm niż 10, więc sąsiednie suwaki działają wspólnie. Pełne 10 pasm jest od Androida 9.
          </T>
        )}

        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: GAP, marginTop: 24 }}>
          <Button title="Zapisz jako własne" icon="content-save-outline" onPress={save} style={{ flex: 1 }} />
          <Button title="Zeruj" kind="secondary" onPress={() => change({ eqPreset: FLAT, eqGains: PRESETS[0].gains, bass: 0, treble: 0, boost: 0 })} />
        </View>
        {custom.length > 0 && <View style={{ paddingHorizontal: GAP, marginTop: 10 }}><Button title="Usuń zapisane ustawienia" kind="secondary" onPress={manage} /></View>}
      </ScrollView>
    </DetailScreen>
  );
}
