import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../../context/ThemeContext';
import { api } from '../../../../services/api';
import { dataSync } from '../../../../services/dataSync';
import type { FinanceCalendarSyncPrefs } from '../../types/finance';

interface FinanceCalendarSyncSheetProps {
  visible: boolean;
  onClose: () => void;
}

export const FinanceCalendarSyncSheet: React.FC<FinanceCalendarSyncSheetProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [prefs, setPrefs] = useState<FinanceCalendarSyncPrefs | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!visible) return;
    setFeedback('');
    setErrorMsg('');
    void api.finance
      .getCalendarSyncPrefs()
      .then(setPrefs)
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Não foi possível carregar as preferências da Agenda.');
      });
  }, [visible]);

  if (!visible) return null;

  const toggle = async (key: keyof FinanceCalendarSyncPrefs, value: boolean) => {
    if (!prefs) return;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    await api.finance.updateCalendarSyncPrefs(next).catch(() => {});
    dataSync.notify('refresh_events');
  };

  const toggleReminderDay = async (day: number) => {
    if (!prefs) return;
    const current = Array.isArray(prefs.reminder_days_before) ? prefs.reminder_days_before : [2, 0];
    const exists = current.includes(day);
    const nextDays = exists ? current.filter((d) => d !== day) : [...current, day].sort((a, b) => b - a);
    const finalDays = nextDays.length > 0 ? nextDays : [0];
    const next = { ...prefs, reminder_days_before: finalDays };
    setPrefs(next);
    await api.finance.updateCalendarSyncPrefs(next).catch(() => {});
  };

  const handleSyncNow = async () => {
    setSaving(true);
    setFeedback('');
    setErrorMsg('');
    try {
      const res = await api.finance.syncCalendarNow();
      dataSync.notify('refresh_events');
      const count = res?.projected_count ?? 0;
      setFeedback(
        count > 0
          ? `${count} marco(s) sincronizado(s) na Agenda.`
          : 'Agenda já está em dia (nenhum novo marco financeiro para projetar).',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao sincronizar eventos financeiros na Agenda.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.hairline, paddingBottom: Math.max(20, insets.bottom + 12) }]}
        >
          <Text style={[styles.title, { color: colors.ink }]}>Finanças na Agenda</Text>
          {!prefs ? (
            <ActivityIndicator size="small" color={colors.ink} />
          ) : (
            <>
              {(
                [
                  ['sync_card_due', 'Vencimento de faturas'],
                  ['sync_card_closing', 'Fechamento de ciclo (melhor dia)'],
                  ['sync_payable_bills', 'Boletos e contas a pagar'],
                  ['sync_recurring', 'Assinaturas recorrentes'],
                  ['push_to_external_calendar', 'Enviar ao Google Calendar / CalDAV'],
                  ['hide_amounts_in_calendar', 'Ocultar valores em calendário externo'],
                ] as const
              ).map(([key, label]) => (
                <View key={key} style={[styles.row, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
                  <Text style={[styles.rowLabel, { color: colors.ink }]}>{label}</Text>
                  <Switch value={Boolean(prefs[key])} onValueChange={(v) => void toggle(key, v)} />
                </View>
              ))}
              <View style={[styles.daysBox, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
                <Text style={[styles.rowLabel, { color: colors.ink, marginBottom: 6 }]}>Antecedência dos lembretes</Text>
                <View style={styles.daysRow}>
                  {[
                    { day: 3, label: 'D-3' },
                    { day: 2, label: 'D-2' },
                    { day: 1, label: 'D-1' },
                    { day: 0, label: 'No dia' },
                  ].map(({ day, label }) => {
                    const active = (prefs.reminder_days_before ?? [2, 0]).includes(day);
                    return (
                      <TouchableOpacity
                        key={day}
                        onPress={() => void toggleReminderDay(day)}
                        style={[
                          styles.dayChip,
                          {
                            backgroundColor: active ? colors.ink : 'transparent',
                            borderColor: active ? colors.ink : colors.hairline,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? colors.bg : colors.muted }}>
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              {!!errorMsg && <Text style={{ fontSize: 12.5, color: colors.red, fontWeight: '600' }}>{errorMsg}</Text>}
              {!!feedback && <Text style={{ fontSize: 12.5, color: colors.acc, fontWeight: '600' }}>{feedback}</Text>}
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: colors.ink }]}
                disabled={saving}
                onPress={() => void handleSyncNow()}
              >
                {saving ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[styles.btnText, { color: colors.bg }]}>Sincronizar na Agenda agora</Text>}
              </TouchableOpacity>
            </>
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, gap: 10 },
  title: { fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  rowLabel: { fontSize: 13.5, fontWeight: '600', flex: 1, paddingRight: 8 },
  daysBox: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  daysRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  dayChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  btn: { height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  btnText: { fontSize: 14.5, fontWeight: '700' },
});
