import { TextInput, View } from 'react-native';
import { Icon, IconButton } from './kit';
import { GAP, useTheme } from './theme';

export function SearchField({ value, onChange, placeholder }: { value: string; onChange(text: string): void; placeholder: string }) {
  const theme = useTheme();
  return (
    <View style={{ marginHorizontal: GAP, height: 46, borderRadius: 14, backgroundColor: theme.surface, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, gap: 10 }}>
      <Icon name="magnify" size={21} color="dim" />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.dim}
        selectionColor={theme.accent}
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={placeholder}
        style={{ flex: 1, height: 46, color: theme.text, fontFamily: 'Manrope_500Medium', fontSize: 15 }}
      />
      {value !== '' && <IconButton icon="close-circle" label="Wyczyść" size={19} color="dim" onPress={() => onChange('')} />}
    </View>
  );
}
