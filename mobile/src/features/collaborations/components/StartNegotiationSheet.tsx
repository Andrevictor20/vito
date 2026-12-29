import React, { useEffect, useState } from 'react';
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
import { useTheme } from '../../../context/ThemeContext';
import { tokens, v6Radii } from '../../../theme/tokens';
import type { ConnectionView } from '../services/collaborationsApi';

interface StartNegotiationSheetProps {
  visible: boolean;
  connection: ConnectionView | null;
  connections?: ConnectionView[];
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
  connections = [],
  onClose,
  onStart,
}) => {
  const { colors } = useTheme();
  const [selectedConn, setSelectedConn] = useState<ConnectionView | null>(connection);
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState(60);
  const [windowLabel, setWindowLabel] = useState(WINDOWS[0]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const initial = connection ?? connections[0] ?? null;
    setSelectedConn(initial);
    setTopic(initial ? `Café com ${initial.peer_name || '@' + initial.peer_handle}` : '');
    setDuration(60);
    setWindowLabel(WINDOWS[0]);
  }, [visible, connection, connections]);

  const activeConn = selectedConn ?? connection ?? connections[0] ?? null;

  const handlePickConnection = (conn: ConnectionView) => {
    setSelectedConn(conn);
    setTopic(`Café com ${conn.peer_name || '@' + conn.peer_handle}`);
  };

  const handleConfirm = async () => {
    const clean = topic.trim();
    if (!activeConn || !clean || saving) return;
    setSaving(true);
    try {
      await onStart(activeConn, `${clean} (${windowLabel})`, duration);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const subtitle = activeConn
    ? `com ${activeConn.peer_name || `@${activeConn.peer_handle}`} (@${activeConn.peer_handle})`
    : 'Selecione uma conexão';

  return (
    <VitoSheet
      visible={visible && Boolean(activeConn)}
      onClose={onClose}
      title="Marcar encontro"
      subtitle={subtitle}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollBody}
      >
        {connections.length > 1 && (
          <>
            <Text style={[styles.label, { color: colors.muted }]}>Com quem</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.connRow}>
              {connections.map((c) => {
                const isSelected = activeConn?.id === c.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => handlePickConnection(c)}
                    style={[
                      styles.connPill,
                      {
                        backgroundColor: isSelected ? colors.primary : colors.surfaceContainer,
                      },
                    ]}
                  >
                    <Text style={[styles.pillText, { color: isSelected ? colors.onPrimary : colors.ink }]} numberOfLines={1}>
                      {c.peer_name || `@${c.peer_handle}`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        )}

        <Text style={[styles.label, { color: colors.muted, marginTop: connections.length > 1 ? 14 : 0 }]}>
          Assunto
        </Text>
        <TextInput
          value={topic}
          onChangeText={setTopic}
          placeholder="Ex.: Café, Almoço, Alinhamento"
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          style={[styles.input, { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line }]}
        />

          <Text style={[styles.label, { color: colors.muted, marginTop: 14 }]}>Duração</Text>
          <VitoOrgControl
            variant="segmented"
            value={String(duration)}
            onChange={(v) => setDuration(Number(v))}
            options={DURATIONS.map((d) => ({ key: String(d.min), label: d.label }))}
          />

          <Text style={[styles.label, { color: colors.muted, marginTop: 14 }]}>Janela preferida</Text>
          <VitoOrgControl
            variant="segmented"
            value={windowLabel}
            onChange={(v) => setWindowLabel(v)}
            options={WINDOWS.map((w) => ({ key: w, label: w }))}
          />

        <TouchableOpacity
          disabled={!topic.trim() || !activeConn || saving}
          onPress={() => void handleConfirm()}
          style={[styles.submitBtn, { backgroundColor: colors.primary }]}
        >
          <Text style={[styles.submitText, { color: colors.onPrimary }]}>
            {saving ? 'Negociando...' : 'Pedir ao Vito para negociar'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  scrollBody: { paddingBottom: 8 },
  connRow: { gap: 8, paddingBottom: 2 },
  connPill: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  label: {
    fontFamily: tokens.typography.family.medium,
    fontSize: 13,
    marginBottom: 8,
  },
  input: {
    fontFamily: tokens.typography.family.regular,
    fontSize: 15,
    borderRadius: v6Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  pillText: { fontFamily: tokens.typography.family.semibold, fontSize: 12.5 },
  submitBtn: {
    marginTop: 20,
    borderRadius: 999,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
});
