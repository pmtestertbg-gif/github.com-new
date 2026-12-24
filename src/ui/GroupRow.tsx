import { Pressable, View } from 'react-native';
import type { Group } from '../data/collections';
import { Cover } from './Cover';
import { Icon, T } from './kit';
import { GAP, useTheme } from './theme';

export function GroupRow({ group, detail, round, onPress, onLongPress }: { group: Group; detail: string; round?: boolean; onPress(): void; onLongPress?(): void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ height: 74, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: GAP, backgroundColor: pressed ? theme.surface : 'transparent' })}>
      <Cover artwork={group.artwork} seed={group.name} size={56} radius={10} round={round} />
      <View style={{ flex: 1 }}>
        <T size={16} weight="bold" numberOfLines={1}>{group.name}</T>
        <T size={13} color="dim" numberOfLines={1}>{detail}</T>
      </View>
      <Icon name="chevron-right" size={22} color="dim" />
    </Pressable>
  );
}
