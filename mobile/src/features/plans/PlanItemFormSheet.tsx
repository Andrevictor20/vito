import React, { useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoOrgControl, VitoSheet } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback } from '../../theme/motion';
import type { PlansItem } from '../../services/plansApi';

export type PlanFormKind = 'task' | 'reminder' | 'event';
export type PlanFormPriority = 'low' | 'medium' | 'high';
export type PlanFormWhen = 'today' | 'tomorrow' | 'selected';

export interface PlanItemFormValues {
  kind: PlanFormKind;
  title: string;
  when: PlanFormWhen;
  dateISO: string;
  priority: PlanFormPriority;
}

export interface PlanItemFormSheetProps {
  visible: boolean;
  editingItem?: PlansItem | null;
  initialKind?: PlanFormKind;
  defaultDate: Date;
  onClose: () => void;
  onSubmit: (values: PlanItemFormValues, editingItem?: PlansItem | null) => Promise<void> | void;
}

const KIND_OPTIONS = [
  { key: 'task', label: 'Tarefa' },
  { key: 'reminder', label: 'Lembrete' },
  { key: 'event', label: 'Evento' },
] as const;

const PRIORITY_OPTIONS = [
  { key: 'low', label: 'Baixa' },
  { key: 'medium', label: 'Média' },
  { key: 'high', label: 'Alta' },
] as const;

const WHEN_OPTIONS = [
  { key: 'today', label: 'Hoje' },
  { key: 'tomorrow', label: 'Amanhã' },
  { key: 'selected', label: 'Data' },
] as const;

function resolveTargetDate(when: PlanFormWhen, defaultDate: Date): Date {
  const base = new Date();
  base.setHours(9, 0, 0, 0);
  if (when === 'tomorrow') {
    base.setDate(base.getDate() + 1);
    return base;
  }
  if (when === 'selected') {
    const sel = new Date(defaultDate);
    sel.setHours(9, 0, 0, 0);
    return sel;
  }
  return base;
}

function normalizePriority(value?: string): PlanFormPriority {
  const v = (value || '').toLowerCase();
  if (v === 'high' || v === 'alta') return 'high';
  if (v === 'low' || v === 'baixa') return 'low';
  return 'medium';
}

function normalizeKind(kind?: PlansItem['kind']): PlanFormKind {
  if (kind === 'reminder') return 'reminder';
  if (kind === 'event' || kind === 'holiday') return 'event';
  return 'task';
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
}

export const PlanItemFormSheet: React.FC<PlanItemFormSheetProps> = ({
  visible,
  editingItem,
  initialKind = 'task',
  defaultDate,
  onClose,
  onSubmit,
}) => {
  const { colors } = useTheme();
  const [kind, setKind] = useState<PlanFormKind>(initialKind);
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState<PlanFormWhen>('selected');
  const [priority, setPriority] = useState<PlanFormPriority>('medium');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (editingItem) {
      setKind(normalizeKind(editingItem.kind));
      setTitle(editingItem.title || '');
      setPriority(normalizePriority(editingItem.priority));
      setWhen('selected');
    } else {
      setKind(initialKind);
      setTitle('');
      setPriority('medium');
      setWhen('selected');
    }
  }, [visible, editingItem, initialKind]);

  const isEditing = Boolean(editingItem);
  const canSave = title.trim().length > 0 && !saving;
  const targetDate = resolveTargetDate(when, defaultDate);

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    hapticFeedback.success();
    try {
      await onSubmit(
        {
          kind,
          title: title.trim(),
          when,
          dateISO: targetDate.toISOString(),
          priority,
        },
        editingItem
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={isEditing ? 'Editar item' : 'Novo item'}
      subtitle={isEditing ? 'Atualize os detalhes abaixo' : 'Organize sua semana em segundos'}
    >
      <View style={styles.form}>
        <VitoOrgControl<PlanFormKind>
          variant="segmented"
          options={KIND_OPTIONS}
          value={kind}
          onChange={setKind}
          style={styles.fullWidthControl}
        />

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>Título</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={
              kind === 'event'
                ? 'Ex: Reunião de alinhamento'
                : kind === 'reminder'
                ? 'Ex: Pagar fatura do cartão'
                : 'Ex: Revisar apresentação'
            }
            placeholderTextColor={colors.muted}
            style={[
              styles.input,
              {
                color: colors.ink,
                backgroundColor: colors.surf,
                borderColor: colors.line,
              },
            ]}
            returnKeyType="done"
            onSubmitEditing={() => void handleSave()}
          />
        </View>

        <View style={styles.field}>
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: colors.muted }]}>Quando</Text>
            <Text style={[styles.dateHint, { color: colors.ink }]}>{formatShortDate(targetDate)}</Text>
          </View>
          <VitoOrgControl<PlanFormWhen>
            variant="segmented"
            options={WHEN_OPTIONS}
            value={when}
            onChange={setWhen}
            style={styles.fullWidthControl}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>Prioridade</Text>
          <VitoOrgControl<PlanFormPriority>
            variant="segmented"
            options={PRIORITY_OPTIONS}
            value={priority}
            onChange={setPriority}
            style={styles.fullWidthControl}
          />
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={[
              styles.secondaryBtn,
              { borderColor: colors.line, backgroundColor: colors.surf },
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Cancelar</Text>
          </Pressable>
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={!canSave}
            onPress={() => void handleSave()}
            accessibilityRole="button"
            style={[
              styles.primaryBtn,
              { backgroundColor: canSave ? colors.ink : colors.line },
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.bg }]}>
              {saving ? 'Salvando...' : isEditing ? 'Salvar' : 'Criar'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  form: {
    gap: 16,
    paddingBottom: 6,
  },
  fullWidthControl: {
    alignSelf: 'flex-start',
  },
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: 'Inter_500Medium', fontSize: 12.5,
    fontWeight: '500',
  },
  dateHint: {
    fontFamily: 'Inter_600SemiBold', fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  input: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontFamily: 'Inter_400Regular', fontSize: 15,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: 'Inter_500Medium', fontSize: 14,
    fontWeight: '500',
  },
  primaryBtn: {
    flex: 1.4,
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 14,
    fontWeight: '600',
  },
});
