import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v5Radii } from '../../../theme/tokens';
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
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.line }]}>
          <View style={[styles.handle, { backgroundColor: colors.line }]} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.ink }]}>Nova colaboração</Text>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surf }]}
              accessibilityLabel="Fechar"
            >
              <ProtoUiIcon name="close" size={18} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <View style={styles.kindRow}>
            {KINDS.map((k) => {
              const active = kind === k.key;
              return (
                <TouchableOpacity
                  key={k.key}
                  onPress={() => setKind(k.key)}
                  style={[
                    styles.kindPill,
                    {
                      backgroundColor: active ? colors.ink : colors.surf,
                      borderColor: active ? colors.ink : colors.line,
                    },
                  ]}
                >
                  <Text style={[styles.kindText, { color: active ? colors.bg : colors.ink }]}>
                    {k.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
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
                <Switch
                  value={multiChoice}
                  onValueChange={setMultiChoice}
                  trackColor={{ false: colors.line, true: colors.ink }}
                  thumbColor={colors.bg}
                />
              </View>
            )}
          </ScrollView>

          <TouchableOpacity
            disabled={!canSubmit}
            onPress={() => void handleSubmit()}
            style={[
              styles.submitBtn,
              { backgroundColor: canSubmit ? colors.ink : colors.btn },
            ]}
          >
            <Text style={[styles.submitText, { color: canSubmit ? colors.bg : colors.muted }]}>
              {saving ? 'Criando...' : 'Criar colaboração'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: v5Radii.sheet,
    borderTopRightRadius: v5Radii.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '82%',
  },
  handle: { width: 36, height: 4, borderRadius: 999, alignSelf: 'center', marginBottom: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { fontFamily: tokens.typography.family.bold, fontSize: 18, letterSpacing: -0.4 },
  closeBtn: { width: 32, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  kindRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  kindPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  kindText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  scroll: { maxHeight: 340 },
  label: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  input: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 15,
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  optInput: {
    flex: 1,
    fontFamily: tokens.typography.family.regular,
    fontSize: 14,
    borderRadius: v5Radii.md,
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
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
    paddingVertical: 10,
    marginTop: 2,
    marginBottom: 12,
  },
  addOptText: { fontFamily: tokens.typography.family.medium, fontSize: 13 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  switchInfo: { flex: 1, paddingRight: 12 },
  switchTitle: { fontFamily: tokens.typography.family.medium, fontSize: 14 },
  switchSub: { fontFamily: tokens.typography.family.regular, fontSize: 12, marginTop: 2 },
  submitBtn: {
    marginTop: 14,
    borderRadius: 999,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontFamily: tokens.typography.family.semibold, fontSize: 15 },
});
