import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, T } from './kit';
import { MiniPlayer } from './MiniPlayer';
import { GAP, useTheme } from './theme';

/** Ekran zakładki: duży tytuł i akcje po prawej. */
export function TabScreen({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: GAP, paddingRight: 8, minHeight: 60 }}>
        <T size={28} weight="heavy" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">{title}</T>
        {actions}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

/** Ekran szczegółów: strzałka wstecz, a na dole nadal miniaturowy odtwarzacz. */
export function DetailScreen({ title = '', actions, mini = true, children }: { title?: string; actions?: ReactNode; mini?: boolean; children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top, paddingBottom: insets.bottom + (mini ? 8 : 0) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, height: 54 }}>
        <IconButton icon="arrow-left" label="Wstecz" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <T size={18} weight="bold" numberOfLines={1} style={{ flex: 1, marginHorizontal: 6 }} accessibilityRole="header">{title}</T>
        {actions}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      {mini && <MiniPlayer />}
    </View>
  );
}
