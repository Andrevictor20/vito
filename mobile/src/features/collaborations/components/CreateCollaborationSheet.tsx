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
import { getSoftShadow } from '../../../theme/surfaces';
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

const DEADLINES = ['Sem prazo', 'Hoje', 'Esta semana', 'Este mês'] as const;

export const CreateCollaborationSheet: React.FC<CreateCollaborationSheetProps> = ({
  visible,
  onClose,
  onCreate,
}) => {
  const { colors, isDark } = useTheme();
  const [kind, setKind] = useState<'poll' | 'trip' | 'goal'>('poll');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState('');
  const [dateRange, setDateRange] = useState('');
  const [targetLabel, setTargetLabel] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [multiChoice, setMultiChoice] = useState(true);
  const [anonymous, setAnonymous] = useState(false);
  const [deadline, setDeadline] = useState<(typeof DEADLINES)[number]>('Sem prazo');
  const [visibility, setVisibility] = useState<Space['visibility']>('link_guest');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setKind('poll');
    setTitle('');
    setDescription('');
    setDestination('');
    setDateRange('');
    setTargetLabel('');
    setOptions(['', '']);
    setMultiChoice(true);
    setAnonymous(false);
    setDeadline('Sem prazo');
    setVisibility('link_guest');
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
      const commonMeta: Record<string, unknown> = {};
      if (description.trim()) commonMeta.description = description.trim();
      if (deadline !== 'Sem prazo') commonMeta.deadline_label = deadline;

      const initialState: Record<string, unknown> =
        kind === 'poll'
          ? {
              ...commonMeta,
              options: cleanItems.length >= 2 ? cleanItems : ['Opção 1', 'Opção 2'],
              votes: {},
              multi_choice: multiChoice,
              anonymous,
            }
          : kind === 'trip'
            ? {
                ...commonMeta,
                ...(destination.trim() ? { destination: destination.trim() } : {}),
                ...(dateRange.trim() ? { date_range: dateRange.trim() } : {}),
                items: cleanItems.map((label, i) => ({
                  id: `item-${i + 1}`,
                  title: label,
                  done: false,
                })),
              }
            : {
                ...commonMeta,
                ...(targetLabel.trim() ? { target_label: targetLabel.trim() } : {}),
                items: cleanItems.map((label, i) => ({
                  id: `goal-${i + 1}`,
                  title: label,
                  done: false,
                })),
              };
      await onCreate({
        kind,
        title: cleanTitle,
        visibility,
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

          <Text style={[styles.label, { color: colors.muted, marginTop: 12 }]}>
            Contexto / observação (opcional)
          </Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Ex.: Detalhes rápidos para ajudar o grupo"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line }]}
          />

          {kind === 'trip' && (
            <View style={styles.metaPairRow}>
              <View style={styles.metaHalf}>
                <Text style={[styles.label, { color: colors.muted, marginTop: 12 }]}>Destino</Text>
                <TextInput
                  value={destination}
                  onChangeText={setDestination}
                  placeholder="Ex.: Gramado"
                  placeholderTextColor={colors.muted}
                  style={[styles.input, { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line }]}
                />
              </View>
              <View style={styles.metaHalf}>
                <Text style={[styles.label, { color: colors.muted, marginTop: 12 }]}>Datas</Text>
                <TextInput
                  value={dateRange}
                  onChangeText={setDateRange}
                  placeholder="Ex.: 12–15 fev"
                  placeholderTextColor={colors.muted}
                  style={[styles.input, { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line }]}
                />
              </View>
            </View>
          )}

          {kind === 'goal' && (
            <>
              <Text style={[styles.label, { color: colors.muted, marginTop: 12 }]}>Objetivo / valor</Text>
              <TextInput
                value={targetLabel}
                onChangeText={setTargetLabel}
                placeholder="Ex.: R$ 2.000 · 4 pessoas"
                placeholderTextColor={colors.muted}
                style={[styles.input, { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line }]}
              />
            </>
          )}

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
            <>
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
              <View style={styles.switchRow}>
                <View style={styles.switchInfo}>
                  <Text style={[styles.switchTitle, { color: colors.ink }]}>Votação anônima</Text>
                  <Text style={[styles.switchSub, { color: colors.muted }]}>
                    Oculta quem votou em cada opção
                  </Text>
                </View>
                <VitoSwitch
                  value={anonymous}
                  onValueChange={setAnonymous}
                  accessibilityLabel="Votação anônima"
                />
              </View>
            </>
          )}

          <Text style={[styles.label, { color: colors.muted, marginTop: 12 }]}>Prazo</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.deadlineRow}>
            {DEADLINES.map((d) => {
              const active = deadline === d;
              return (
                <TouchableOpacity
                  key={d}
                  onPress={() => setDeadline(d)}
                  style={[
                    styles.deadlinePill,
                    active ? getSoftShadow(isDark, 'pill') : undefined,
                    { backgroundColor: active ? colors.primary : colors.surfaceContainer },
                  ]}
                >
                  <Text style={[styles.deadlineText, { color: active ? colors.onPrimary : colors.muted }]}>
                    {d}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={[styles.label, { color: colors.muted, marginTop: 12 }]}>Quem pode acessar</Text>
          <View style={styles.visibilityWrap}>
            <VitoOrgControl
              variant="segmented"
              value={visibility === 'private' ? 'private' : 'link_guest'}
              onChange={(val) => setVisibility(val)}
              options={[
                { key: 'link_guest', label: 'Link aberto' },
                { key: 'private', label: 'Só convidados' },
              ]}
            />
          </View>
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
              canSubmit ? getSoftShadow(isDark, 'pill') : undefined,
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
  metaPairRow: { flexDirection: 'row', gap: 10 },
  metaHalf: { flex: 1 },
  deadlineRow: { gap: 8, paddingBottom: 4 },
  deadlinePill: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999 },
  deadlineText: { fontFamily: tokens.typography.family.medium, fontSize: 12.5 },
  visibilityWrap: { marginBottom: 8 },
});
