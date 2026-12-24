import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { useEffect, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { settings } from '../data/settings';
import { useStore } from '../lib/store';
import { capabilities, dsp } from '../player/dsp';
import { activePlaylist, player } from '../player/engine';
import { confirm, toast } from './overlay';
import { Icon, T } from './kit';
import { useTheme } from './theme';

const BARS = 32;

function Bar({ index, levels, height, color }: { index: number; levels: SharedValue<number[]>; height: number; color: string }) {
  const style = useAnimatedStyle(() => ({ height: 2 + (levels.value[index] ?? 0) * (height - 2) }));
  return <Animated.View style={[{ flex: 1, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: color }, style]} />;
}

/**
 * Prawdziwe widmo granego dźwięku, liczone natywnie.
 * Pracuje tylko, gdy ekran jest widoczny i muzyka gra, żeby oszczędzać baterię.
 */
export function Spectrum({ height }: { height: number }) {
  const theme = useTheme();
  const wanted = useStore(settings, (s) => s.visualizer);
  const playing = useStore(player, (s) => s.playing);
  const trackId = useStore(player, (s) => s.track?.id);
  const [allowed, setAllowed] = useState(!capabilities?.visualizerNeedsPermission);
  const levels = useSharedValue<number[]>(Array(BARS).fill(0));

  useEffect(() => {
    if (capabilities?.visualizerNeedsPermission) getRecordingPermissionsAsync().then((p) => setAllowed(p.granted), () => {});
  }, []);

  useEffect(() => {
    const module = dsp;
    if (!module || !wanted || !allowed || !playing) {
      levels.value = Array(BARS).fill(0);
      return;
    }
    let attached: ReturnType<typeof activePlaylist> = null;
    let smooth: number[] = Array(BARS).fill(0);
    const timer = setInterval(() => {
      const current = activePlaylist();
      if (AppState.currentState !== 'active' || !current) return;
      if (current !== attached) module.setVisualizerEnabled((attached = current), true); // po crossfade gra drugi deck
      const fresh = module.getSpectrum(BARS);
      // Słupki rosną od razu, a opadają łagodnie.
      smooth = smooth.map((old, i) => Math.max(fresh[i] ?? 0, old * 0.8));
      levels.value = smooth;
    }, 50);
    return () => {
      clearInterval(timer);
      const current = attached ?? activePlaylist();
      try {
        if (current) module.setVisualizerEnabled(current, false);
      } catch {
        // Deck mógł zostać już zwolniony.
      }
    };
  }, [wanted, allowed, playing, trackId, levels]);

  if (!dsp || !wanted) return <View style={{ height }} />;
  if (!allowed) {
    const ask = () =>
      confirm(
        'Włączyć wizualizację?',
        'Android udostępnia podgląd granego dźwięku dopiero po zgodzie na mikrofon. Aplikacja niczego nie nagrywa.',
        'Dalej',
        () =>
          void requestRecordingPermissionsAsync().then((p) => {
            setAllowed(p.granted);
            if (!p.granted) toast('Bez zgody wizualizacja nie zadziała');
          })
      );
    return (
      <Pressable onPress={ask} accessibilityRole="button" style={{ height, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="chart-bar" size={18} color="dim" />
        <T size={13} weight="bold" color="dim">Włącz wizualizację</T>
      </Pressable>
    );
  }
  return (
    <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: BARS }, (_, i) => <Bar key={i} index={i} levels={levels} height={height} color={theme.accent} />)}
    </View>
  );
}
