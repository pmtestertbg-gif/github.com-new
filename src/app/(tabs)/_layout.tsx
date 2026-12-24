import { Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, T, type IconName } from '../../ui/kit';
import { MiniPlayer } from '../../ui/MiniPlayer';
import { useTheme } from '../../ui/theme';

const TABS: Record<string, { label: string; full: string; icon: IconName; active: IconName }> = {
  index: { label: 'Start', full: 'Strona główna', icon: 'home-outline', active: 'home' },
  utwory: { label: 'Utwory', full: 'Utwory', icon: 'music-note-outline', active: 'music-note' },
  albumy: { label: 'Albumy', full: 'Albumy', icon: 'album', active: 'album' },
  wykonawcy: { label: 'Artyści', full: 'Wykonawcy', icon: 'account-music-outline', active: 'account-music' },
  playlisty: { label: 'Playlisty', full: 'Playlisty', icon: 'playlist-music-outline', active: 'playlist-music' },
  ulubione: { label: 'Ulubione', full: 'Ulubione', icon: 'heart-outline', active: 'heart' },
  ustawienia: { label: 'Opcje', full: 'Ustawienia', icon: 'cog-outline', active: 'cog' },
};

type TabBar = NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>;

function BottomBar({ state, navigateToTab }: Parameters<TabBar>[0]) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: theme.bg, paddingBottom: Math.max(insets.bottom, 6) }}>
      <MiniPlayer />
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingHorizontal: 2, paddingTop: 4, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = state.index === index;
          return (
            <Pressable
              key={route.key}
              onPress={() => navigateToTab(route.key)}
              accessibilityRole="tab"
              accessibilityLabel={tab.full}
              accessibilityState={{ selected: focused }}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center', height: 50, gap: 1, opacity: pressed ? 0.6 : 1 })}>
              <Icon name={focused ? tab.active : tab.icon} size={23} color={focused ? 'accent' : 'dim'} />
              <T size={10.5} weight="bold" color={focused ? 'accent' : 'dim'} allowFontScaling={false} numberOfLines={1}>{tab.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const theme = useTheme();
  return (
    <Tabs tabBar={(props) => <BottomBar {...props} />} screenOptions={{ headerShown: false, animation: 'fade', sceneStyle: { backgroundColor: theme.bg } }}>
      {Object.entries(TABS).map(([name, tab]) => <Tabs.Screen key={name} name={name} options={{ title: tab.full }} />)}
    </Tabs>
  );
}
