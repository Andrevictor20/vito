import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { PressableScale } from '../../../../theme/vitoMotion';
import { useTheme } from '../../../../context/ThemeContext';
import { maskSecret } from '../../utils/pluggyKeys';

interface Props {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  onPaste: () => void;
  secret?: boolean;
  locked?: boolean;
  invalid?: boolean;
}

/** Campo `.kf` / `.kr` (Vito-telas-atualizadas.html) com botão "Colar" integrado. */
export const KeyPasteField: React.FC<Props> = ({
  label,
  value,
  onChangeText,
  onPaste,
  secret,
  locked,
  invalid,
}) => {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <View
        style={[
          styles.row,
          { backgroundColor: colors.surf, borderColor: colors.hairline },
          invalid
            ? { borderColor: colors.red, borderWidth: 1.5 }
            : focused
              ? { borderColor: colors.acc, borderWidth: 1.5 }
              : undefined,
        ]}
      >
        <TextInput
          style={[styles.input, { color: colors.ink }]}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="00000000-0000-0000-0000-000000000000"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!locked}
          secureTextEntry={!!secret}
          accessibilityLabel={label}
        />
        <PressableScale
          style={[styles.pasteBtn, { backgroundColor: colors.surfaceContainerHigh }]}
          onPress={onPaste}
          disabled={locked}
          accessibilityRole="button"
          accessibilityLabel={`Colar ${label}`}
        >
          <Text style={[styles.pasteText, { color: colors.ink }]}>Colar</Text>
        </PressableScale>
      </View>
      {secret && value.length > 0 && (
        <Text style={[styles.hint, { color: colors.muted }]}>Salvo no cofre do aparelho: {maskSecret(value)}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: 14 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600', marginBottom: 6 },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 6,
    height: 48,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  pasteBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  hint: { fontFamily: 'Inter_400Regular', fontSize: 11.5, marginTop: 4 },
});
