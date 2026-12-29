import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v6Radii } from '../../../theme/tokens';

export interface EditingEntryTarget {
  mode: 'option' | 'item';
  id: string;
  label: string;
  votesCount?: number;
}

interface SpaceEditEntrySheetProps {
  target: EditingEntryTarget | null;
  onClose: () => void;
  onSave: (target: EditingEntryTarget, nextLabel: string) => Promise<void>;
  onDelete: (target: EditingEntryTarget) => Promise<void>;
}

/**
 * Folha para editar ou excluir opção de votação / item de plano (paridade com editSheet do protótipo).
 */
export const SpaceEditEntrySheet: React.FC<SpaceEditEntrySheetProps> = ({
  target,
  onClose,
  onSave,
  onDelete,
}) => {
  const { colors } = useTheme();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (target) setValue(target.label);
  }, [target]);

  if (!target) return null;

  const isOption = target.mode === 'option';
  const canSave = value.trim().length > 0 && !saving;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave(target, value.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onDelete(target);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <VitoSheet
      visible={Boolean(target)}
      onClose={onClose}
      title={isOption ? 'Editar opção' : 'Editar item do plano'}
      subtitle={
        isOption
          ? 'Os votos já dados continuam contando'
          : 'Salvar reflete no plano · cancelar não altera nada'
      }
    >
      <View>
        <Text style={[styles.label, { color: colors.muted }]}>
          {isOption ? 'Opção' : 'Item'}
        </Text>
        <TextInput
          value={value}
          onChangeText={setValue}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void handleSave()}
          style={[
            styles.input,
            {
              color: colors.ink,
              backgroundColor: colors.surfaceContainer,
              borderColor: colors.hairline,
            },
          ]}
        />

        <View style={styles.actions}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.btnGhost, { backgroundColor: colors.surfaceContainer }]}
          >
            <Text style={[styles.btnGhostText, { color: colors.ink }]}>Cancelar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={!canSave}
            onPress={() => void handleSave()}
            style={[
              styles.btnPrimary,
              { backgroundColor: canSave ? colors.primary : colors.btn },
            ]}
          >
            <Text style={[styles.btnPrimaryText, { color: canSave ? colors.onPrimary : colors.muted }]}>
              {saving ? 'Salvando...' : 'Salvar'}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          disabled={saving}
          onPress={() => void handleDelete()}
          style={[styles.deleteBtn, { backgroundColor: colors.surfaceContainer }]}
        >
          <ProtoUiIcon name="delete-outline" size={16} color={colors.red} />
          <Text style={[styles.deleteText, { color: colors.red }]}>
            {isOption ? 'Excluir opção' : 'Excluir item'}
          </Text>
        </TouchableOpacity>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  label: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 13,
    marginBottom: 6,
  },
  input: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 15,
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btnGhost: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhostText: { fontFamily: tokens.typography.family.medium, fontSize: 14 },
  btnPrimary: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimaryText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 999,
    marginTop: 10,
  },
  deleteText: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
});
