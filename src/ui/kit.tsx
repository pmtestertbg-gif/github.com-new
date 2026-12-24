import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { GAP, useTheme } from './theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const FONT = { regular: 'Manrope_500Medium', bold: 'Manrope_700Bold', heavy: 'Manrope_800ExtraBold' };

interface TProps extends TextProps {
  size?: number;
  weight?: keyof typeof FONT;
  color?: 'text' | 'dim' | 'accent' | 'onAccent' | 'danger';
  style?: StyleProp<TextStyle>;
}
export function T({ size = 15, weight = 'regular', color = 'text', style, ...rest }: TProps) {
  const theme = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[{ color: theme[color], fontFamily: FONT[weight], fontSize: size, lineHeight: Math.round(size * 1.35), letterSpacing: size >= 22 ? -0.5 : 0 }, style]}
    />
  );
}

export function Icon({ name, size = 24, color = 'text' }: { name: IconName; size?: number; color?: TProps['color'] }) {
  return <MaterialCommunityIcons name={name} size={size} color={useTheme()[color!]} />;
}

interface IconButtonProps {
  icon: IconName;
  /** Opis dla czytników ekranu. */
  label: string;
  onPress(): void;
  size?: number;
  color?: TProps['color'];
  selected?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}
export function IconButton({ icon, label, onPress, size = 24, color = 'text', selected, disabled, style }: IconButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : pressed ? 0.55 : 1, transform: [{ scale: pressed ? 0.9 : 1 }] },
        style,
      ]}>
      <Icon name={icon} size={size} color={selected ? 'accent' : color} />
    </Pressable>
  );
}

interface ButtonProps {
  title: string;
  icon?: IconName;
  onPress(): void;
  kind?: 'primary' | 'secondary';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}
export function Button({ title, icon, onPress, kind = 'primary', disabled, style }: ButtonProps) {
  const theme = useTheme();
  const primary = kind === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        {
          minHeight: 48, borderRadius: 24, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
          backgroundColor: primary ? theme.accent : theme.raised, opacity: disabled ? 0.4 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.97 : 1 }],
        },
        style,
      ]}>
      {icon && <Icon name={icon} size={20} color={primary ? 'onAccent' : 'text'} />}
      <T weight="bold" color={primary ? 'onAccent' : 'text'} numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}

export function Chip({ title, selected, onPress, icon }: { title: string; selected?: boolean; onPress(): void; icon?: IconName }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={4}
      style={({ pressed }) => ({
        height: 38, borderRadius: 19, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: selected ? theme.accent : theme.raised, opacity: pressed ? 0.75 : 1,
      })}>
      {icon && <Icon name={icon} size={16} color={selected ? 'onAccent' : 'text'} />}
      <T size={14} weight="bold" color={selected ? 'onAccent' : 'text'}>{title}</T>
    </Pressable>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?(): void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: GAP, marginTop: 28, marginBottom: 12 }}>
      <T size={19} weight="heavy" accessibilityRole="header">{title}</T>
      {action && (
        <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button">
          <T size={14} weight="bold" color="accent">{action}</T>
        </Pressable>
      )}
    </View>
  );
}

export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: 32, paddingTop: 56, gap: 8 }}>
      <Icon name={icon} size={52} color="accent" />
      <T size={20} weight="heavy" style={{ textAlign: 'center', marginTop: 8 }}>{title}</T>
      <T color="dim" style={{ textAlign: 'center', maxWidth: 340 }}>{text}</T>
      {children && <View style={{ marginTop: 16, gap: 10, alignSelf: 'stretch', maxWidth: 340, width: '100%', marginHorizontal: 'auto' }}>{children}</View>}
    </View>
  );
}
