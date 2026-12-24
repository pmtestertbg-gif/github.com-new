import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createStore, useStore } from '../lib/store';
import { player } from '../player/engine';
import { Button, Icon, T, type IconName } from './kit';
import { GAP, MINI_HEIGHT, useTheme } from './theme';

/*
 * Panele i komunikaty nad całą aplikacją. To zwykłe widoki, nie systemowy <Modal>,
 * więc działają tak samo nad każdym ekranem, także nad pełnym odtwarzaczem.
 */
const overlay = createStore<{ sheet: ReactNode; toast: { text: string; id: number } | null }>({ sheet: null, toast: null });

export const openSheet = (sheet: ReactNode) => overlay.set({ sheet });
export const closeSheet = () => overlay.set({ sheet: null });
let toastId = 0;
export const toast = (text: string) => overlay.set({ toast: { text, id: ++toastId } });

export function OverlayHost() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const sheet = useStore(overlay, (s) => s.sheet);
  const message = useStore(overlay, (s) => s.toast);
  const engineMessage = useStore(player, (s) => s.message);

  useEffect(() => {
    if (!engineMessage) return;
    toast(engineMessage);
    player.set({ message: null });
  }, [engineMessage]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => overlay.set({ toast: null }), 3200);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (!sheet) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => (closeSheet(), true));
    return () => back.remove();
  }, [sheet]);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {sheet ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
          <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} style={StyleSheet.absoluteFill}>
            <Pressable accessibilityLabel="Zamknij panel" onPress={closeSheet} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' }} />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(240)}
            exiting={SlideOutDown.duration(180)}
            accessibilityViewIsModal
            style={{ backgroundColor: theme.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingBottom: insets.bottom + 12, maxHeight: '80%', width: '100%', maxWidth: 560, alignSelf: 'center' }}>
            <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.line, marginBottom: 8 }} />
            {sheet}
          </Animated.View>
        </KeyboardAvoidingView>
      ) : null}
      {message ? (
        <Animated.View
          key={message.id}
          pointerEvents="none"
          entering={FadeInDown.duration(200)}
          exiting={FadeOutDown.duration(160)}
          accessibilityLiveRegion="polite"
          style={{ position: 'absolute', left: GAP, right: GAP, bottom: insets.bottom + MINI_HEIGHT + 78, alignItems: 'center' }}>
          <View style={{ backgroundColor: theme.text, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 12 }}>
            <T size={14} weight="bold" style={{ color: theme.bg, textAlign: 'center' }}>{message.text}</T>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

export interface SheetAction {
  icon: IconName;
  title: string;
  onPress(): void;
  danger?: boolean;
  selected?: boolean;
}

export function ActionSheet({ header, actions }: { header?: ReactNode; actions: SheetAction[] }) {
  const theme = useTheme();
  return (
    <ScrollView bounces={false}>
      {header && <View style={{ paddingHorizontal: 20, paddingVertical: 10 }}>{header}</View>}
      {actions.map((action) => (
        <Pressable
          key={action.title}
          accessibilityRole="button"
          onPress={() => {
            closeSheet();
            action.onPress();
          }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 52, paddingHorizontal: 22, backgroundColor: pressed ? theme.raised : 'transparent' })}>
          <Icon name={action.icon} size={23} color={action.danger ? 'danger' : action.selected ? 'accent' : 'dim'} />
          <T size={16} color={action.danger ? 'danger' : action.selected ? 'accent' : 'text'} style={{ flex: 1 }}>{action.title}</T>
          {action.selected && <Icon name="check" size={20} color="accent" />}
        </Pressable>
      ))}
    </ScrollView>
  );
}

export const openActions = (actions: SheetAction[], header?: ReactNode) => openSheet(<ActionSheet header={header} actions={actions} />);

export function confirm(title: string, text: string, action: string, onConfirm: () => void) {
  openSheet(
    <View style={{ padding: 20, gap: 10 }}>
      <T size={20} weight="heavy">{title}</T>
      <T color="dim">{text}</T>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <Button title="Anuluj" kind="secondary" onPress={closeSheet} style={{ flex: 1 }} />
        <Button title={action} onPress={() => (closeSheet(), onConfirm())} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

function PromptSheet({ title, initial, action, onSubmit }: { title: string; initial: string; action: string; onSubmit(text: string): void }) {
  const theme = useTheme();
  const [text, setText] = useState(initial);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  // Klawiatura dopiero po wysunięciu panelu, inaczej animacja szarpie.
  useEffect(() => {
    const timer = setTimeout(() => input.current?.focus(), 260);
    return () => clearTimeout(timer);
  }, []);
  const submit = () => {
    if (!text.trim()) return;
    closeSheet();
    onSubmit(text.trim());
  };
  return (
    <View style={{ padding: 20, gap: 14 }}>
      <T size={20} weight="heavy">{title}</T>
      <TextInput
        ref={input}
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        returnKeyType="done"
        maxLength={80}
        accessibilityLabel={title}
        selectionColor={theme.accent}
        style={{ height: 52, borderRadius: 14, paddingHorizontal: 16, backgroundColor: theme.raised, color: theme.text, fontFamily: 'Manrope_500Medium', fontSize: 16 }}
      />
      <Button title={action} disabled={!text.trim()} onPress={submit} />
    </View>
  );
}
export const prompt = (title: string, action: string, onSubmit: (text: string) => void, initial = '') =>
  openSheet(<PromptSheet title={title} action={action} initial={initial} onSubmit={onSubmit} />);
