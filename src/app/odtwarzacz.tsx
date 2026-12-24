import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated as RNAnimated, PanResponder, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { resolveUri } from '../data/files';
import { library, toggleFavorite } from '../data/library';
import { settings } from '../data/settings';
import { useStore } from '../lib/store';
import { formatTime } from '../lib/text';
import { cycleRepeat, next, player, previous, progress, seek, setVolume, toggle, toggleShuffle } from '../player/engine';
import { run, trackMenu } from '../ui/actions';
import { Cover } from '../ui/Cover';
import { Button, Empty, Icon, IconButton, T } from '../ui/kit';
import { sleepSheet } from '../ui/sleep';
import { Slider } from '../ui/Slider';
import { Spectrum } from '../ui/Spectrum';
import { useTheme } from '../ui/theme';

const tap = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};
const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

function SeekBar() {
  const position = useStore(progress, (s) => s.position);
  const duration = useStore(progress, (s) => s.duration);
  const [preview, setPreview] = useState<number | null>(null);
  const shown = preview ?? position;
  return (
    <View>
      <Slider
        label="Pozycja w utworze"
        value={Math.min(position, duration)}
        max={duration || 1}
        valueText={`${formatTime(shown)} z ${formatTime(duration)}`}
        onChange={setPreview}
        onCommit={(value) => {
          setPreview(null);
          seek(value);
        }}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 }}>
        <T size={13} color={preview !== null ? 'accent' : 'dim'} style={{ fontVariant: ['tabular-nums'] }}>{formatTime(shown)}</T>
        <T size={13} color="dim" style={{ fontVariant: ['tabular-nums'] }}>{formatTime(duration)}</T>
      </View>
    </View>
  );
}

/** Okładkę można przeciągnąć w bok, żeby zmienić utwór, albo w dół, żeby zamknąć ekran. */
function SwipeCover({ size }: { size: number }) {
  const track = useStore(player, (s) => s.track)!;
  const playing = useStore(player, (s) => s.playing);
  const drag = useRef(new RNAnimated.ValueXY()).current;
  const scale = useSharedValue(playing ? 1 : 0.9);
  useEffect(() => {
    scale.value = withSpring(playing ? 1 : 0.9, { damping: 16, stiffness: 160 });
  }, [playing, scale]);
  const breathing = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const responder = useMemo(() => {
    const back = () => RNAnimated.spring(drag, { toValue: { x: 0, y: 0 }, useNativeDriver: true, bounciness: 4 }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 || g.dy > 8,
      onPanResponderMove: (_, g) => (Math.abs(g.dx) > Math.abs(g.dy) ? drag.setValue({ x: g.dx, y: 0 }) : drag.setValue({ x: 0, y: Math.max(0, g.dy) })),
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 70 && Math.abs(g.dx) > Math.abs(g.dy)) {
          tap();
          if (g.dx < 0) next();
          else previous();
        } else if (g.dy > 110) close();
        back();
      },
      onPanResponderTerminate: back,
    });
  }, [drag]);

  return (
    <RNAnimated.View {...responder.panHandlers} style={{ transform: drag.getTranslateTransform() }}>
      <Animated.View style={breathing}>
        <Animated.View key={track.id} entering={FadeIn.duration(260)} style={{ borderRadius: 20, boxShadow: '0px 18px 44px rgba(0,0,0,0.45)' }}>
          <Cover artwork={track.artwork} seed={track.album} size={size} radius={20} />
        </Animated.View>
      </Animated.View>
    </RNAnimated.View>
  );
}

export default function PlayerScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const track = useStore(player, (s) => s.track);
  const playing = useStore(player, (s) => s.playing);
  const sleep = useStore(player, (s) => s.sleep);
  const favorite = useStore(library, (s) => (track ? !!s.byId.get(track.id)?.favorite : false));
  const shuffle = useStore(settings, (s) => s.shuffle);
  const repeat = useStore(settings, (s) => s.repeat);
  const volume = useStore(settings, (s) => s.volume);
  const eq = useStore(settings, (s) => s.eqEnabled);

  const top = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, height: 52 }}>
      <IconButton icon="chevron-down" label="Zamknij odtwarzacz" size={30} onPress={close} />
      <T size={14} weight="bold" color="dim" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{track?.album ?? ''}</T>
      <IconButton icon="dots-vertical" label="Opcje utworu" disabled={!track} onPress={() => track && trackMenu(track)} />
    </View>
  );
  if (!track) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
        {top}
        <Empty icon="music-note-off-outline" title="Nic nie gra" text="Wybierz utwór z biblioteki.">
          <Button title="Przejdź do utworów" onPress={() => router.replace('/utwory')} />
        </Empty>
      </View>
    );
  }

  const wide = width > height;
  const room = height - insets.top - insets.bottom;
  // Na małych ekranach zmniejszamy okładkę, żeby wszystkie przyciski zmieściły się bez przewijania.
  const size = wide ? Math.min(room - 90, width * 0.4) : Math.min(width - 48, room - 432, 460);
  const spectrum = Math.max(26, Math.min(56, room * 0.06));

  const controls = (
    <View style={{ flex: wide ? 1 : undefined, paddingHorizontal: 24, width: '100%', maxWidth: 540, alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10 }}>
        <View style={{ flex: 1 }}>
          <T size={23} weight="heavy" numberOfLines={1}>{track.title}</T>
          <T size={16} color="dim" numberOfLines={1}>{track.artist}</T>
        </View>
        <IconButton
          icon={favorite ? 'heart' : 'heart-outline'}
          label={favorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
          selected={favorite}
          size={28}
          onPress={() => {
            tap();
            run(() => toggleFavorite(track.id));
          }}
        />
      </View>
      <View style={{ marginTop: 6, marginBottom: -18 }}><Spectrum height={spectrum} /></View>
      <SeekBar />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -8, marginTop: 6 }}>
        <IconButton icon="shuffle-variant" label={shuffle ? 'Wyłącz losowanie' : 'Włącz losowanie'} selected={shuffle} color="dim" onPress={toggleShuffle} />
        <IconButton icon="skip-previous" label="Poprzedni utwór" size={42} onPress={() => (tap(), previous())} style={{ width: 56, height: 56 }} />
        <Pressable
          onPress={() => (tap(), toggle())}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pauza' : 'Odtwórz'}
          style={({ pressed }) => ({ width: 74, height: 74, borderRadius: 37, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.92 : 1 }] })}>
          <Icon name={playing ? 'pause' : 'play'} size={42} color="onAccent" />
        </Pressable>
        <IconButton icon="skip-next" label="Następny utwór" size={42} onPress={() => (tap(), next())} style={{ width: 56, height: 56 }} />
        <IconButton
          icon={repeat === 'one' ? 'repeat-once' : 'repeat'}
          label={{ off: 'Powtarzanie wyłączone', all: 'Powtarzanie kolejki', one: 'Powtarzanie utworu' }[repeat]}
          selected={repeat !== 'off'}
          color="dim"
          onPress={cycleRepeat}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8 }}>
        <Icon name={volume === 0 ? 'volume-off' : 'volume-medium'} size={20} color="dim" />
        <View style={{ flex: 1 }}><Slider label="Głośność" value={volume} valueText={`${Math.round(volume * 100)}%`} onChange={setVolume} /></View>
        <Icon name="volume-high" size={20} color="dim" />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -8, marginTop: 4 }}>
        <IconButton icon="equalizer" label="Korektor" selected={eq} color="dim" onPress={() => router.push('/korektor')} />
        <IconButton icon="timer-outline" label="Wyłącznik czasowy" selected={!!sleep} color="dim" onPress={sleepSheet} />
        <IconButton icon="playlist-music" label="Kolejka" color="dim" onPress={() => router.push('/kolejka')} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      {track.artwork && (
        <Animated.View key={track.artwork} entering={FadeIn.duration(500)} style={StyleSheet.absoluteFill}>
          <Image source={{ uri: resolveUri(track.artwork) }} style={[StyleSheet.absoluteFill, { opacity: 0.5 }]} blurRadius={60} contentFit="cover" />
        </Animated.View>
      )}
      <LinearGradient colors={[`${theme.bg}66`, `${theme.bg}E6`, theme.bg]} locations={[0, 0.55, 0.85]} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 8 }}>
        {top}
        <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', alignItems: 'center', justifyContent: 'space-evenly' }}>
          <View style={{ alignItems: 'center', width: wide ? size + 60 : undefined }}><SwipeCover size={Math.max(140, size)} /></View>
          {controls}
        </View>
      </View>
    </View>
  );
}
