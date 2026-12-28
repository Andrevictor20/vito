import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  EmergencyFundSuggestion,
  FinanceGoalV3,
  financeV3Api,
  formatBRLFromCents,
} from '../../services/financeV3Api';

interface FinanceGoalsSheetProps {
  visible: boolean;
  isPrivacyHidden?: boolean;
  onClose: () => void;
}

export const FinanceGoalsSheet: React.FC<FinanceGoalsSheetProps> = ({
  visible,
  isPrivacyHidden = false,
  onClose,
}) => {
  const [goals, setGoals] = useState<FinanceGoalV3[]>([]);
  const [suggestion, setSuggestion] = useState<EmergencyFundSuggestion | null>(null);

  const load = () => {
    financeV3Api
      .listGoals()
      .then((res) => setGoals(res.goals ?? []))
      .catch(() => setGoals([]));
    financeV3Api
      .getEmergencySuggestion()
      .then((s) => setSuggestion(s))
      .catch(() => setSuggestion(null));
  };

  useEffect(() => {
    if (visible) load();
  }, [visible]);

  const handleAcceptSuggestion = async () => {
    if (!suggestion || suggestion.suggested_target_cents <= 0) return;
    await financeV3Api.createGoal({
      title: 'Reserva de emergência',
      target_cents: suggestion.suggested_target_cents,
      current_cents: 0,
    });
    load();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Metas Financeiras</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button">
              <Text style={styles.closeText}>Fechar</Text>
            </TouchableOpacity>
          </View>
          <ScrollView>
            {suggestion && suggestion.suggested_target_cents > 0 && goals.length === 0 ? (
              <View style={styles.suggestionCard}>
                <Text style={styles.suggestionTitle}>Atalho: Reserva de emergência</Text>
                <Text style={styles.suggestionText}>
                  {isPrivacyHidden ? '6 meses de gastos essenciais' : suggestion.message}
                </Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={handleAcceptSuggestion}>
                  <Text style={styles.primaryBtnText}>Criar meta sugerida</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {goals.length === 0 ? (
              <Text style={styles.muted}>Nenhuma meta cadastrada ainda.</Text>
            ) : (
              goals.map((g) => (
                <View key={g.id} style={styles.goalCard}>
                  <View style={styles.row}>
                    <Text style={styles.goalTitle}>{g.title}</Text>
                    <Text style={styles.pct}>{g.progress_pct}%</Text>
                  </View>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${Math.min(100, g.progress_pct)}%` }]} />
                  </View>
                  <Text style={styles.sub}>
                    {formatBRLFromCents(g.current_cents, isPrivacyHidden)} /{' '}
                    {formatBRLFromCents(g.target_cents, isPrivacyHidden)}
                    {g.projected_date ? ` · Previsão: ${g.projected_date}` : ''}
                  </Text>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#12151C', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '78%' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { color: '#F4F6FA', fontSize: 18, fontWeight: '700' },
  closeText: { color: '#8AB4F8', fontSize: 14, fontWeight: '600' },
  muted: { color: '#9AA3B2', fontSize: 14, paddingVertical: 14 },
  suggestionCard: { backgroundColor: '#1D2534', borderRadius: 12, padding: 14, marginBottom: 12 },
  suggestionTitle: { color: '#8AB4F8', fontSize: 13, fontWeight: '700', marginBottom: 4 },
  suggestionText: { color: '#E2E7F0', fontSize: 13, marginBottom: 10 },
  primaryBtn: { backgroundColor: '#8AB4F8', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12, alignSelf: 'flex-start' },
  primaryBtnText: { color: '#0B1220', fontSize: 13, fontWeight: '700' },
  goalCard: { backgroundColor: '#1A1F29', borderRadius: 12, padding: 12, marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  goalTitle: { color: '#F4F6FA', fontSize: 15, fontWeight: '600' },
  pct: { color: '#8AB4F8', fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  track: { height: 6, backgroundColor: '#2A3140', borderRadius: 99, overflow: 'hidden', marginBottom: 6 },
  fill: { height: 6, backgroundColor: '#6EE7B7', borderRadius: 99 },
  sub: { color: '#9AA3B2', fontSize: 12, fontVariant: ['tabular-nums'] },
});
