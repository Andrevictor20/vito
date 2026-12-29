import React, { useEffect, useState } from 'react';
import {
  Linking,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { v5Radii } from '../../../theme/tokens';
import type { PlansItem } from '../../../services/plansApi';
import { extractMeetingInfo } from '../../plans/plansHelpers';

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
  const meetingInfo = extractMeetingInfo(item.subtitle);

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

  const sheetTitle = isEvent
    ? 'Editar evento'
    : isRoutine
      ? 'Rotina de lembrete'
      : isDone
        ? 'Tarefa concluída'
        : 'Editar tarefa';

  return (
    <VitoSheet visible={Boolean(item)} onClose={onClose} title={sheetTitle}>
      <View style={styles.content}>
        {isRoutine && (
          <View style={{ gap: 4 }}>
            <Text style={[styles.primaryText, { color: colors.ink, textAlign: 'left' }]}>{item.title}</Text>
            {!!item.subtitle && (
              <Text style={[styles.label, { color: colors.muted }]}>{item.subtitle}</Text>
            )}
          </View>
        )}

        {meetingInfo.meetingUrl ? (
          <TouchableOpacity
            style={[styles.secondaryBtn, { backgroundColor: colors.blueBg, borderColor: colors.blue, flexDirection: 'row', gap: 6, flex: 0 }]}
            onPress={() => void Linking.openURL(meetingInfo.meetingUrl!)}
          >
            <ProtoUiIcon name="videocam" size={16} color={colors.blue} />
            <Text style={[styles.secondaryText, { color: colors.blue }]}>
              Entrar no {meetingInfo.displaySubtitle}
            </Text>
          </TouchableOpacity>
        ) : null}

        {!isRoutine && (
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.muted }]}>Título</Text>
            <TextInput
              style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceContainer, borderColor: colors.line }]}
              value={title}
              onChangeText={setTitle}
              placeholder="Nome do item"
              placeholderTextColor={colors.muted}
            />
          </View>
        )}

        {isRoutine && (
          <View style={{ gap: 4 }}>
            <Text style={[styles.primaryText, { color: colors.ink, textAlign: 'left' }]}>{item.title}</Text>
            {!!item.subtitle && (
              <Text style={[styles.label, { color: colors.muted }]}>{item.subtitle}</Text>
            )}
          </View>
        )}

        {meetingInfo.meetingUrl ? (
          <TouchableOpacity
            style={[styles.secondaryBtn, { backgroundColor: colors.blueBg, borderColor: colors.blue, flexDirection: 'row', gap: 6, flex: 0 }]}
            onPress={() => void Linking.openURL(meetingInfo.meetingUrl!)}
          >
            <ProtoUiIcon name="videocam" size={16} color={colors.blue} />
            <Text style={[styles.secondaryText, { color: colors.blue }]}>
              Entrar no {meetingInfo.displaySubtitle}
            </Text>
          </TouchableOpacity>
        ) : null}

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

        {isRoutine && (
          <View style={{ gap: 4 }}>
            <Text style={[styles.primaryText, { color: colors.ink, textAlign: 'left' }]}>{item.title}</Text>
            {!!item.subtitle && (
              <Text style={[styles.label, { color: colors.muted }]}>{item.subtitle}</Text>
            )}
          </View>
        )}

        {meetingInfo.meetingUrl ? (
          <TouchableOpacity
            style={[styles.secondaryBtn, { backgroundColor: colors.blueBg, borderColor: colors.blue, flexDirection: 'row', gap: 6, flex: 0 }]}
            onPress={() => void Linking.openURL(meetingInfo.meetingUrl!)}
          >
            <ProtoUiIcon name="videocam" size={16} color={colors.blue} />
            <Text style={[styles.secondaryText, { color: colors.blue }]}>
              Entrar no {meetingInfo.displaySubtitle}
            </Text>
          </TouchableOpacity>
        ) : null}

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
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  content: { gap: 12 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontFamily: 'Inter_400Regular', fontSize: 15,
  },
  primaryBtn: {
    height: 46,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700' },
  rowActions: { flexDirection: 'row', gap: 8 },
  secondaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  deleteBtn: {
    height: 42,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deleteText: { fontFamily: 'Inter_700Bold', fontSize: 13, fontWeight: '700' },
});
