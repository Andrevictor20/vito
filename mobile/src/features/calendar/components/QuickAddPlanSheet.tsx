import React, { useState } from 'react';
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

interface QuickAddPlanSheetProps {
  visible: boolean;
  defaultDate: Date;
  onClose: () => void;
  onCreateTask: (payload: {
    title: string;
    priority: string;
    due_date?: string;
    remind_at?: string;
    remind_repeat?: string;
  }) => Promise<void>;
  onCreateEvent: (payload: { title: string; location?: string; start_at: string; end_at: string }) => Promise<void>;
}

const PRIORITY_OPTIONS = [
  { id: 'low', label: 'Baixa' },
  { id: 'medium', label: 'Normal' },
  { id: 'high', label: 'Alta' },
] as const;

const REPEAT_OPTIONS = [
  { id: 'none', label: 'Uma vez' },
  { id: 'every_30m', label: 'A cada 30 min' },
  { id: 'hourly', label: 'A cada 1 hora' },
  { id: 'daily', label: 'Todo dia' },
] as const;

export const QuickAddPlanSheet: React.FC<QuickAddPlanSheetProps> = ({
  visible,
  defaultDate,
  onClose,
  onCreateTask,
  onCreateEvent,
}) => {
  const { colors } = useTheme();
  const [mode, setMode] = useState<'task' | 'event' | 'reminder'>('task');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [hourText, setHourText] = useState('14:00');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [repeat, setRepeat] = useState<string>('every_30m');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setTitle('');
    setLocation('');
    setHourText('14:00');
    setPriority('medium');
    setMode('task');
  };

  const handleSave = async () => {
    const clean = title.trim();
    if (!clean || saving) return;
    setSaving(true);
    try {
      const [hStr, mStr] = hourText.split(':');
      const hh = Math.min(23, Math.max(0, parseInt(hStr || '14', 10) || 14));
      const mm = Math.min(59, Math.max(0, parseInt(mStr || '0', 10) || 0));
      const start = new Date(defaultDate.getFullYear(), defaultDate.getMonth(), defaultDate.getDate(), hh, mm, 0);
      if (mode === 'task') {
        await onCreateTask({ title: clean, priority, due_date: start.toISOString() });
      } else if (mode === 'reminder') {
        await onCreateTask({
          title: clean,
          priority: 'low',
          due_date: start.toISOString(),
          remind_at: new Date().toISOString(),
          remind_repeat: repeat,
        });
      } else {
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        await onCreateEvent({
          title: clean,
          location: location.trim() || undefined,
          start_at: start.toISOString(),
          end_at: end.toISOString(),
        });
      }
      reset();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const dateLabel = `${String(defaultDate.getDate()).padStart(2, '0')}/${String(defaultDate.getMonth() + 1).padStart(2, '0')}`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: colors.surf, borderColor: colors.line }]}>
          <View style={[styles.grabber, { backgroundColor: colors.line }]} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.ink }]}>Novo em Planos · {dateLabel}</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar">
              <ProtoUiIcon name="close" size={22} color={colors.muted} />
            </TouchableOpacity>
          </View>

          <View style={[styles.switchRow, { backgroundColor: colors.btn }]}>
            <TouchableOpacity
              style={[styles.switchBtn, mode === 'task' && { backgroundColor: colors.ink }]}
              onPress={() => setMode('task')}
            >
              <Text style={[styles.switchText, { color: mode === 'task' ? colors.bg : colors.ink }]}>Tarefa</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.switchBtn, mode === 'reminder' && { backgroundColor: colors.ink }]}
              onPress={() => setMode('reminder')}
            >
              <Text style={[styles.switchText, { color: mode === 'reminder' ? colors.bg : colors.ink }]}>Lembrete</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.switchBtn, mode === 'event' && { backgroundColor: colors.ink }]}
              onPress={() => setMode('event')}
            >
              <Text style={[styles.switchText, { color: mode === 'event' ? colors.bg : colors.ink }]}>Evento</Text>
            </TouchableOpacity>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.muted }]}>
              {mode === 'task' ? 'O que precisa fazer?' : 'Título do compromisso'}
            </Text>
            <TextInput
              style={[styles.input, { color: colors.ink, backgroundColor: colors.btn, borderColor: colors.line }]}
              placeholder={mode === 'task' ? 'Ex.: Enviar documentos' : 'Ex.: Reunião com equipe'}
              placeholderTextColor={colors.muted}
              value={title}
              onChangeText={setTitle}
              autoFocus
            />
          </View>

          {mode === 'reminder' ? (
            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.muted }]}>Repetir</Text>
              <View style={[styles.chipsRow, { flexWrap: 'wrap' }]}>
                {REPEAT_OPTIONS.map((opt) => {
                  const active = opt.id === repeat;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.ink : colors.btn,
                          borderColor: active ? colors.ink : colors.line,
                        },
                      ]}
                      onPress={() => setRepeat(opt.id)}
                    >
                      <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : mode === 'task' ? (
            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.muted }]}>Prioridade</Text>
              <View style={styles.chipsRow}>
                {PRIORITY_OPTIONS.map((p) => {
                  const active = p.id === priority;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.ink : colors.btn,
                          borderColor: active ? colors.ink : colors.line,
                        },
                      ]}
                      onPress={() => setPriority(p.id)}
                    >
                      <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>{p.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : (
            <View style={styles.rowInputs}>
              <View style={{ width: 110, gap: 6 }}>
                <Text style={[styles.label, { color: colors.muted }]}>Horário</Text>
                <TextInput
                  style={[styles.input, { color: colors.ink, backgroundColor: colors.btn, borderColor: colors.line }]}
                  placeholder="14:00"
                  placeholderTextColor={colors.muted}
                  value={hourText}
                  onChangeText={setHourText}
                />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.label, { color: colors.muted }]}>Local (opcional)</Text>
                <TextInput
                  style={[styles.input, { color: colors.ink, backgroundColor: colors.btn, borderColor: colors.line }]}
                  placeholder="Ex.: Online"
                  placeholderTextColor={colors.muted}
                  value={location}
                  onChangeText={setLocation}
                />
              </View>
            </View>
          )}

          <TouchableOpacity
            style={[styles.saveBtn, { backgroundColor: colors.ink, opacity: !title.trim() || saving ? 0.5 : 1 }]}
            onPress={() => void handleSave()}
            disabled={!title.trim() || saving}
          >
            <Text style={[styles.saveText, { color: colors.bg }]}>
              {saving ? 'Salvando...' : mode === 'task' ? 'Adicionar tarefa' : mode === 'reminder' ? 'Salvar lembrete' : 'Adicionar evento'}
            </Text>
          </TouchableOpacity>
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
  switchRow: { flexDirection: 'row', borderRadius: v5Radii.pill, padding: 3, gap: 4 },
  switchBtn: { flex: 1, height: 36, borderRadius: v5Radii.pill, alignItems: 'center', justifyContent: 'center' },
  switchText: { fontSize: 13, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '600' },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  rowInputs: { flexDirection: 'row', gap: 10 },
  chipsRow: { flexDirection: 'row', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  saveBtn: {
    marginTop: 4,
    height: 48,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { fontSize: 15, fontWeight: '700' },
});
