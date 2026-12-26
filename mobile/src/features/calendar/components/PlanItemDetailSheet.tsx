import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { v5Radii } from '../../../theme/tokens';
import type { PlansItem } from '../../../services/plansApi';

interface PlanItemDetailSheetProps {
  item: PlansItem | null;
  onClose: () => void;
  onSaveTitle: (item: PlansItem, newTitle: string) => Promise<void>;
  onToggleDone: (item: PlansItem) => Promise<void>;
  onRescheduleTomorrow: (item: PlansItem) => Promise<void>;
  onDelete: (item: PlansItem) => Promise<void>;
}

export const PlanItemDetailSheet: React.FC<PlanItemDetailSheetProps> = ({
  item,
  onClose,
  onSaveTitle,
  onToggleDone,
  onRescheduleTomorrow,
  onDelete,
}) => {
  const { colors } = useTheme();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTitle(item?.title ?? '');
  }, [item]);

  if (!item) return null;

  const isDone = item.status === 'completed' || item.status === 'done';
  const isEvent = item.kind === 'event' || item.kind === 'holiday';
  const isRoutine = item.id.startsWith('trig_');

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={Boolean(item)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: colors.surf, borderColor: colors.line }]}>
          <View style={[styles.grabber, { backgroundColor: colors.line }]} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.ink }]}>
              {isEvent ? 'Editar evento' : isRoutine ? 'Rotina de lembrete' : isDone ? 'Tarefa concluída' : 'Editar tarefa'}
            </Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar">
              <ProtoUiIcon name="close" size={22} color={colors.muted} />
            </TouchableOpacity>
          </View>

          {!isRoutine && (
            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.muted }]}>Título</Text>
              <TextInput
                style={[styles.input, { color: colors.ink, backgroundColor: colors.btn, borderColor: colors.line }]}
                value={title}
                onChangeText={setTitle}
                placeholder="Nome do item"
                placeholderTextColor={colors.muted}
              />
            </View>
          )}

          {!isRoutine && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.ink, opacity: !title.trim() || busy ? 0.5 : 1 }]}
              disabled={!title.trim() || busy}
              onPress={() => void run(() => onSaveTitle(item, title.trim()))}
            >
              <Text style={[styles.primaryText, { color: colors.bg }]}>Salvar alteração</Text>
            </TouchableOpacity>
          )}

          {!isEvent && !isRoutine && (
            <View style={styles.rowActions}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: colors.btn, borderColor: colors.line }]}
                disabled={busy}
                onPress={() => void run(() => onToggleDone(item))}
              >
                <Text style={[styles.secondaryText, { color: colors.ink }]}>
                  {isDone ? 'Reabrir tarefa' : 'Marcar pronta'}
                </Text>
              </TouchableOpacity>
              {!isDone && (
                <TouchableOpacity
                  style={[styles.secondaryBtn, { backgroundColor: colors.btn, borderColor: colors.line }]}
                  disabled={busy}
                  onPress={() => void run(() => onRescheduleTomorrow(item))}
                >
                  <Text style={[styles.secondaryText, { color: colors.ink }]}>Para amanhã</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {!isRoutine && (
            <TouchableOpacity
              style={[styles.deleteBtn, { borderColor: colors.red }]}
              disabled={busy}
              onPress={() => void run(() => onDelete(item))}
            >
              <ProtoUiIcon name="delete-outline" size={18} color={colors.red} />
              <Text style={[styles.deleteText, { color: colors.red }]}>Apagar</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 12,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 17, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '600' },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  primaryBtn: {
    height: 46,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontSize: 14, fontWeight: '700' },
  rowActions: { flexDirection: 'row', gap: 8 },
  secondaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 13, fontWeight: '600' },
  deleteBtn: {
    height: 42,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deleteText: { fontSize: 13, fontWeight: '700' },
});
