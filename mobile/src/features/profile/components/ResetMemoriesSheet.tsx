import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { v6Radii } from '../../../theme/tokens';
import { isResetConfirmationValid } from '../services/memoriesApi';

export interface ResetMemoriesSheetProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (confirmation: string, includeLearnedRules: boolean) => Promise<void>;
  loading?: boolean;
  error?: string;
  defaultIncludeLearnedRules?: boolean;
}

export const ResetMemoriesSheet: React.FC<ResetMemoriesSheetProps> = ({
  visible,
  onClose,
  onConfirm,
  loading = false,
  error,
  defaultIncludeLearnedRules = false,
}) => {
  const { colors } = useTheme();
  const [input, setInput] = useState('');
  const [includeLearnedRules, setIncludeLearnedRules] = useState(defaultIncludeLearnedRules);

  useEffect(() => {
    setIncludeLearnedRules(defaultIncludeLearnedRules);
    if (!visible) {
      setInput('');
    }
  }, [visible, defaultIncludeLearnedRules]);

  const disabled = !isResetConfirmationValid(input) || loading;

  const handleClose = () => {
    if (loading) return;
    setInput('');
    onClose();
  };

  const handleConfirm = async () => {
    if (disabled) return;
    await onConfirm(input.trim(), includeLearnedRules);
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

        <View style={[styles.toggleRow, { borderColor: colors.hairline }]}>
          <View style={styles.toggleTextCol}>
            <Text style={[styles.sectionLabel, { color: colors.ink }]}>
              Incluir regras aprendidas (Vito)
            </Text>
            <Text style={[styles.sectionText, { color: colors.muted }]}>
              Limpa roteamento, regras de finanças, preferências do feed e tom/VIP de contatos (sem apagar contatos ou transações).
            </Text>
          </View>
          <Switch
            value={includeLearnedRules}
            onValueChange={setIncludeLearnedRules}
            disabled={loading}
            trackColor={{ false: colors.surfaceContainerLow, true: colors.danger }}
            thumbColor={colors.bg}
            accessibilityLabel="Incluir regras aprendidas (Vito)"
          />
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
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: v6Radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  toggleTextCol: {
    flex: 1,
    gap: 4,
  },
  sectionLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  sectionText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 18,
  },
  fieldLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
    marginTop: 2,
  },
  input: {
    height: 46,
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontFamily: 'Inter_400Regular',
    fontSize: 14.5,
  },
  errorText: {
    fontFamily: 'Inter_400Regular',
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
    fontFamily: 'Inter_500Medium',
    fontSize: 14.5,
    fontWeight: '500',
  },
});
