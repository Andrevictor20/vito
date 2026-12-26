import React, { useEffect, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v5Radii } from '../../../theme/tokens';
import type { ConnectionView } from '../services/collaborationsApi';

interface StartNegotiationSheetProps {
  visible: boolean;
  connection: ConnectionView | null;
  onClose: () => void;
  onStart: (conn: ConnectionView, topic: string, durationMin: number) => Promise<void>;
}

const DURATIONS = [
  { min: 30, label: '30 min' },
  { min: 60, label: '1 hora' },
  { min: 120, label: '2 horas' },
];

const WINDOWS = ['Esta semana', 'Fim de semana', 'Próxima semana'];

export const StartNegotiationSheet: React.FC<StartNegotiationSheetProps> = ({
  visible,
  connection,
  onClose,
  onStart,
}) => {
  const { colors } = useTheme();
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState(60);
  const [windowLabel, setWindowLabel] = useState(WINDOWS[0]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && connection) {
      setTopic(`Café com ${connection.peer_name || '@' + connection.peer_handle}`);
      setDuration(60);
      setWindowLabel(WINDOWS[0]);
    }
  }, [visible, connection]);

  if (!connection) return null;

  const handleConfirm = async () => {
    const clean = topic.trim();
    if (!clean || saving) return;
    setSaving(true);
    try {
      await onStart(connection, `${clean} (${windowLabel})`, duration);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.line }]}>
          <View style={[styles.handle, { backgroundColor: colors.line }]} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.ink }]}>Marcar encontro</Text>
              <Text style={[styles.sub, { color: colors.muted }]}>
                com {connection.peer_name || `@${connection.peer_handle}`} (@{connection.peer_handle})
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surf }]}
              accessibilityLabel="Fechar"
            >
              <ProtoUiIcon name="close" size={18} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.label, { color: colors.muted }]}>Assunto</Text>
          <TextInput
            value={topic}
            onChangeText={setTopic}
            placeholder="Ex.: Café, Almoço, Alinhamento"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line }]}
          />

          <Text style={[styles.label, { color: colors.muted, marginTop: 14 }]}>Duração</Text>
          <View style={styles.pillRow}>
            {DURATIONS.map((d) => {
              const active = duration === d.min;
              return (
                <TouchableOpacity
                  key={d.min}
                  onPress={() => setDuration(d.min)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? colors.ink : colors.surf,
                      borderColor: active ? colors.ink : colors.line,
                    },
                  ]}
                >
                  <Text style={[styles.pillText, { color: active ? colors.bg : colors.ink }]}>
                    {d.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { color: colors.muted, marginTop: 14 }]}>Janela preferida</Text>
          <View style={styles.pillRow}>
            {WINDOWS.map((w) => {
              const active = windowLabel === w;
              return (
                <TouchableOpacity
                  key={w}
                  onPress={() => setWindowLabel(w)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: active ? colors.ink : colors.surf,
                      borderColor: active ? colors.ink : colors.line,
                    },
                  ]}
                >
                  <Text style={[styles.pillText, { color: active ? colors.bg : colors.ink }]} numberOfLines={1}>
                    {w}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            disabled={!topic.trim() || saving}
            onPress={() => void handleConfirm()}
            style={[styles.submitBtn, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.submitText, { color: colors.bg }]}>
              {saving ? 'Negociando...' : 'Pedir ao Vito para negociar'}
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
    paddingBottom: 26,
  },
  handle: { width: 36, height: 4, borderRadius: 999, alignSelf: 'center', marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  title: { fontFamily: tokens.typography.family.bold, fontSize: 18, letterSpacing: -0.4 },
  sub: { fontFamily: tokens.typography.family.regular, fontSize: 13, marginTop: 2 },
  closeBtn: { width: 32, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  label: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  input: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 15,
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  pillRow: { flexDirection: 'row', gap: 8 },
  pill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  pillText: { fontFamily: tokens.typography.family.medium, fontSize: 12 },
  submitBtn: {
    marginTop: 20,
    borderRadius: 999,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontFamily: tokens.typography.family.semibold, fontSize: 15 },
});
