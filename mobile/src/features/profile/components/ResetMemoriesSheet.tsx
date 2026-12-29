import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { v6Radii } from '../../../theme/tokens';
import { isResetConfirmationValid } from '../services/memoriesApi';

export interface ResetMemoriesSheetProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (confirmation: string) => Promise<void>;
  loading?: boolean;
  error?: string;
}

export const ResetMemoriesSheet: React.FC<ResetMemoriesSheetProps> = ({
  visible,
  onClose,
  onConfirm,
  loading = false,
  error,
}) => {
  const { colors } = useTheme();
  const [input, setInput] = useState('');

  useEffect(() => {
    if (!visible) {
      setInput('');
    }
  }, [visible]);

  const disabled = !isResetConfirmationValid(input) || loading;

  const handleClose = () => {
    if (loading) return;
    setInput('');
    onClose();
  };

  const handleConfirm = async () => {
    if (disabled) return;
    await onConfirm(input.trim());
    setInput('');
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={handleClose}
      title="Resetar memórias"
      subtitle="Esta ação não pode ser desfeita"
    >
      <View style={styles.body}>
        <View style={[styles.infoBox, { borderColor: colors.hairline }]}>
          <Text style={[styles.sectionLabel, { color: colors.danger }]}>Será apagado</Text>
          <Text style={[styles.sectionText, { color: colors.muted }]}>
            Fatos, preferências, episódios, resumos temáticos, embeddings e entidades pessoais que o Vito sabe sobre você.
          </Text>
        </View>

        <View style={[styles.infoBox, { borderColor: colors.hairline }]}>
          <Text style={[styles.sectionLabel, { color: colors.ink }]}>Será preservado</Text>
          <Text style={[styles.sectionText, { color: colors.muted }]}>
            Conversas, agenda, tarefas, finanças, rotinas e memórias de bots.
          </Text>
        </View>

        <Text style={[styles.fieldLabel, { color: colors.ink }]}>
          Digite RESETAR para confirmar
        </Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: 'transparent',
              borderColor: colors.hairline,
              color: colors.ink,
            },
          ]}
          value={input}
          onChangeText={setInput}
          placeholder="RESETAR"
          placeholderTextColor={colors.muted}
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!loading}
          accessibilityLabel="Campo de confirmação para digitar RESETAR"
        />

        {!!error && (
          <Text style={[styles.errorText, { color: colors.danger }]} accessibilityRole="alert">
            {error}
          </Text>
        )}

        <TouchableOpacity
          style={[
            styles.destructiveBtn,
            {
              backgroundColor: disabled ? colors.surfaceContainerLow : colors.danger,
              borderColor: disabled ? colors.hairline : colors.danger,
            },
          ]}
          onPress={handleConfirm}
          disabled={disabled}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          accessibilityLabel="Apagar todas as memórias"
        >
          {loading ? (
            <ActivityIndicator size="small" color={colors.bg} />
          ) : (
            <Text
              style={[
                styles.destructiveBtnText,
                { color: disabled ? colors.muted : colors.bg },
              ]}
            >
              Apagar todas as memórias
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  body: {
    paddingBottom: 12,
    gap: 12,
  },
  infoBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: v6Radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  sectionLabel: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  sectionText: {
    fontFamily: 'Geist',
    fontSize: 13,
    lineHeight: 18,
  },
  fieldLabel: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    marginTop: 2,
  },
  input: {
    height: 46,
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontFamily: 'Geist',
    fontSize: 14.5,
  },
  errorText: {
    fontFamily: 'Geist',
    fontSize: 12.5,
    lineHeight: 17,
  },
  destructiveBtn: {
    height: 46,
    borderRadius: v6Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  destructiveBtnText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 14.5,
    fontWeight: '500',
  },
});
