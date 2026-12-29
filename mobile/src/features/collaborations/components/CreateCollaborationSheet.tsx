import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v6Radii } from '../../../theme/tokens';
import type { Space } from '../services/collaborationsApi';

interface CreateCollaborationSheetProps {
  visible: boolean;
  onClose: () => void;
  onCreate: (payload: {
    kind: Space['kind'];
    title: string;
    visibility: Space['visibility'];
    initial_state: Record<string, unknown>;
  }) => Promise<void>;
}

const KINDS: Array<{ key: 'poll' | 'trip' | 'goal'; label: string }> = [
  { key: 'poll', label: 'Votação' },
  { key: 'trip', label: 'Viagem' },
  { key: 'goal', label: 'Meta' },
];

export const CreateCollaborationSheet: React.FC<CreateCollaborationSheetProps> = ({
  visible,
  onClose,
  onCreate,
}) => {
  const { colors } = useTheme();
  const [kind, setKind] = useState<'poll' | 'trip' | 'goal'>('poll');
  const [title, setTitle] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [multiChoice, setMultiChoice] = useState(true);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setKind('poll');
    setTitle('');
    setOptions(['', '']);
    setMultiChoice(true);
  };

  const updateOption = (idx: number, val: string) => {
    setOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
  };

  const removeOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const addOption = () => {
    if (options.length >= 8) return;
    setOptions((prev) => [...prev, '']);
  };

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    const cleanItems = options.map((o) => o.trim()).filter(Boolean);
    setSaving(true);
    try {
      const initialState: Record<string, unknown> =
        kind === 'poll'
          ? {
              options: cleanItems.length >= 2 ? cleanItems : ['Opção 1', 'Opção 2'],
              votes: {},
              multi_choice: multiChoice,
            }
          : kind === 'trip'
            ? {
                items: cleanItems.map((label, i) => ({
                  id: `item-${i + 1}`,
                  title: label,
                  done: false,
                })),
              }
            : {
                items: cleanItems.map((label, i) => ({
                  id: `goal-${i + 1}`,
                  title: label,
                  done: false,
                })),
              };
      await onCreate({
        kind,
        title: cleanTitle,
        visibility: 'link_guest',
        initial_state: initialState,
      });
      reset();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const canSubmit = title.trim().length > 0 && !saving;

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Nova colaboração">
      <View>
        <Text style={[styles.label, { color: colors.muted }]}>Tipo</Text>
        <View style={styles.kindRow}>
          <VitoOrgControl
            variant="segmented"
            value={kind}
            onChange={(val) => setKind(val)}
            options={KINDS.map((k) => ({ key: k.key, label: k.label }))}
          />
        </View>

        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <Text style={[styles.label, { color: colors.muted }]}>Título</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={
              kind === 'poll'
                ? 'Ex.: Jantar de sexta'
                : kind === 'trip'
                  ? 'Ex.: Viagem Campos do Jordão'
                  : 'Ex.: Meta de viagem em grupo'
            }
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line }]}
          />

          <Text style={[styles.label, { color: colors.muted, marginTop: 14 }]}>
            {kind === 'poll' ? 'Opções de voto' : 'Itens iniciais (opcional)'}
          </Text>
          {options.map((opt, idx) => (
            <View key={idx} style={styles.optRow}>
              <TextInput
                value={opt}
                onChangeText={(v) => updateOption(idx, v)}
                placeholder={kind === 'poll' ? `Opção ${idx + 1}` : `Item ${idx + 1}`}
                placeholderTextColor={colors.muted}
                style={[styles.optInput, { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line }]}
              />
              {options.length > 2 && (
                <TouchableOpacity
                  onPress={() => removeOption(idx)}
                  style={[styles.removeOptBtn, { backgroundColor: colors.surf }]}
                  accessibilityLabel="Remover opção"
                >
                  <ProtoUiIcon name="close" size={16} color={colors.muted} />
                </TouchableOpacity>
              )}
            </View>
          ))}

          {options.length < 8 && (
            <TouchableOpacity
              onPress={addOption}
              style={[styles.addOptBtn, { borderColor: colors.line }]}
            >
              <ProtoUiIcon name="add" size={16} color={colors.ink} />
              <Text style={[styles.addOptText, { color: colors.ink }]}>
                {kind === 'poll' ? 'Adicionar opção' : 'Adicionar item'}
              </Text>
            </TouchableOpacity>
          )}

          {kind === 'poll' && (
            <View style={styles.switchRow}>
              <View style={styles.switchInfo}>
                <Text style={[styles.switchTitle, { color: colors.ink }]}>Permitir múltipla escolha</Text>
                <Text style={[styles.switchSub, { color: colors.muted }]}>
                  Participantes podem votar em mais de uma opção
                </Text>
              </View>
              <VitoSwitch
                value={multiChoice}
                onValueChange={setMultiChoice}
                accessibilityLabel="Permitir múltipla escolha"
              />
            </View>
          )}
        </ScrollView>

        <View style={styles.footerActions}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.cancelBtn, { backgroundColor: colors.surfaceContainer }]}
          >
            <Text style={[styles.cancelText, { color: colors.ink }]}>Cancelar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={!canSubmit}
            onPress={() => void handleSubmit()}
            style={[
              styles.submitBtn,
              { backgroundColor: canSubmit ? colors.primary : colors.btn },
            ]}
          >
            <Text style={[styles.submitText, { color: canSubmit ? colors.onPrimary : colors.muted }]}>
              {saving ? 'Criando...' : 'Criar colaboração'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  kindRow: { marginBottom: 14 },
  scroll: { maxHeight: 340 },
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
    paddingVertical: 11,
  },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  optInput: {
    flex: 1,
    fontFamily: tokens.typography.family.regular,
    fontSize: 14.5,
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  removeOptBtn: { width: 34, height: 34, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  addOptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    marginTop: 2,
    marginBottom: 12,
  },
  addOptText: { fontFamily: tokens.typography.family.medium, fontSize: 13.5 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  switchInfo: { flex: 1, paddingRight: 12 },
  switchTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  switchSub: { fontFamily: tokens.typography.family.regular, fontSize: 12, marginTop: 2 },
  footerActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  cancelBtn: {
    flex: 1,
    borderRadius: 999,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontFamily: tokens.typography.family.medium, fontSize: 14 },
  submitBtn: {
    flex: 1.4,
    borderRadius: 999,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
});
