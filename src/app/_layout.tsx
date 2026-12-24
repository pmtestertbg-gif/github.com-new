import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Manrope_800ExtraBold } from '@expo-google-fonts/manrope/800ExtraBold';
import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { loadLibrary } from '../data/library';
import { loadSettings } from '../data/settings';
import { startEngine } from '../player/engine';
import { Button, Empty } from '../ui/kit';
import { OverlayHost } from '../ui/overlay';
import { useTheme } from '../ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

let starting: Promise<void> | null = null;
/** Uruchamia się raz, nawet gdy React zamontuje ekran ponownie. */
function boot() {
  starting ??= (async () => {
    await loadSettings();
    await loadLibrary();
    await startEngine();
  })().catch((error) => {
    starting = null;
    throw error;
  });
  return starting;
}

export default function RootLayout() {
  const theme = useTheme();
  const [fonts, fontError] = useFonts({ Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold });
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const start = useCallback(() => {
    setState('loading');
    boot().then(
      () => setState('ready'),
      (error) => {
        console.error('Uruchamianie', error);
        setState('error');
      }
    );
  }, []);
  useEffect(start, [start]);

  const visible = (fonts || !!fontError) && state !== 'loading';
  useEffect(() => {
    if (visible) SplashScreen.hideAsync().catch(() => {});
  }, [visible]);

  const navigation = useMemo(
    () => ({ ...DarkTheme, colors: { ...DarkTheme.colors, background: theme.bg, card: theme.bg, primary: theme.accent, text: theme.text, border: theme.line } }),
    [theme]
  );

  if (!visible) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  return (
    <SafeAreaProvider style={{ backgroundColor: theme.bg }}>
      <StatusBar style="light" />
      {state === 'error' ? (
        <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.bg }}>
          <Empty icon="database-alert-outline" title="Nie udało się otworzyć biblioteki" text="Sprawdź, czy telefon ma wolne miejsce, i spróbuj ponownie. Twoja muzyka jest bezpieczna.">
            <Button title="Spróbuj ponownie" onPress={start} />
          </Empty>
        </View>
      ) : (
        <ThemeProvider value={navigation}>
          <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: theme.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="odtwarzacz" options={{ animation: 'slide_from_bottom', gestureDirection: 'vertical' }} />
          </Stack>
          <OverlayHost />
        </ThemeProvider>
      )}
    </SafeAreaProvider>
  );
}
