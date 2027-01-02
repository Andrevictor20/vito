import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { maskSecret } from '../../utils/pluggyKeys';

interface Props {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  onPaste: () => void;
  placeholder?: string;
  secret?: boolean;
  locked?: boolean;
  invalid?: boolean;
  onRemove?: () => void;
}

/** Campo fluido de digitação e colagem para credenciais e Item IDs do Pluggy Passport. */
export const KeyPasteField: React.FC<Props> = ({
  label,
  value,
  onChangeText,
  onPaste,
  placeholder = '00000000-0000-0000-0000-000000000000',
  secret,
  locked,
  invalid,
  onRemove,
}) => {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
        {onRemove ? (
          <Pressable
            onPress={onRemove}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Remover ${label}`}
          >
            <Text style={[styles.removeLink, { color: colors.muted }]}>Remover</Text>
          </Pressable>
        ) : null}
      </View>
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
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          contextMenuHidden={false}
          selectTextOnFocus={false}
          editable={!locked}
          secureTextEntry={Boolean(secret) && !revealed}
          accessibilityLabel={label}
        />
        {value.length > 0 && !locked ? (
          <Pressable
            onPress={() => onChangeText('')}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Limpar ${label}`}
            style={styles.iconBtn}
          >
            <ProtoUiIcon name="close" size={16} color={colors.muted} />
          </Pressable>
        ) : null}
        {secret ? (
          <Pressable
            onPress={() => setRevealed((prev) => !prev)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={revealed ? `Ocultar ${label}` : `Mostrar ${label}`}
            style={styles.iconBtn}
          >
            <ProtoUiIcon
              name={revealed ? 'visibility-off' : 'visibility'}
              size={17}
              color={colors.muted}
            />
          </Pressable>
        ) : null}
        <Pressable
          style={({ pressed }) => [
            styles.pasteBtn,
            { backgroundColor: colors.surfaceContainerHigh, opacity: locked ? 0.45 : pressed ? 0.72 : 1 },
          ]}
          onPress={onPaste}
          disabled={locked}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`Colar ${label}`}
        >
          <Text style={[styles.pasteText, { color: colors.ink }]}>Colar</Text>
        </Pressable>
      </View>
      {secret && value.length > 0 && !revealed ? (
        <Text style={[styles.hint, { color: colors.muted }]}>Salvo no cofre do aparelho: {maskSecret(value)}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  removeLink: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 6,
    minHeight: 50,
    gap: 4,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontFamily: 'Inter_500Medium',
    paddingVertical: 10,
  },
  iconBtn: {
    width: 34,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteBtn: {
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  hint: { fontFamily: 'Inter_400Regular', fontSize: 11.5, marginTop: 4 },
});
