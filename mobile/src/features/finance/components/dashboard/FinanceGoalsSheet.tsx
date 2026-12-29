import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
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
  const { colors } = useTheme();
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
    <VitoSheet visible={visible} onClose={onClose} title="Metas Financeiras">
      <ScrollView style={styles.list}>
        {suggestion && suggestion.suggested_target_cents > 0 && goals.length === 0 ? (
          <View style={[styles.suggestionCard, { backgroundColor: colors.blueBg }]}>
            <Text style={[styles.suggestionTitle, { color: colors.accents.skyText }]}>Atalho: Reserva de emergência</Text>
            <Text style={[styles.suggestionText, { color: colors.ink }]}>
              {isPrivacyHidden ? '6 meses de gastos essenciais' : suggestion.message}
            </Text>
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.blue }]} onPress={handleAcceptSuggestion}>
              <Text style={[styles.primaryBtnText, { color: colors.onTertiary }]}>Criar meta sugerida</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {goals.length === 0 ? (
          <Text style={[styles.muted, { color: colors.muted }]}>Nenhuma meta cadastrada ainda.</Text>
        ) : (
          goals.map((g) => (
            <View key={g.id} style={[styles.goalCard, { backgroundColor: colors.surf }]}>
              <View style={styles.row}>
                <Text style={[styles.goalTitle, { color: colors.ink }]}>{g.title}</Text>
                <Text style={[styles.pct, { color: colors.blue }]}>{g.progress_pct}%</Text>
              </View>
              <View style={[styles.track, { backgroundColor: colors.line }]}>
                <View style={[styles.fill, { width: `${Math.min(100, g.progress_pct)}%`, backgroundColor: colors.acc }]} />
              </View>
              <Text style={[styles.sub, { color: colors.muted }]}>
                {formatBRLFromCents(g.current_cents, isPrivacyHidden)} /{' '}
                {formatBRLFromCents(g.target_cents, isPrivacyHidden)}
                {g.projected_date ? ` · Previsão: ${g.projected_date}` : ''}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  list: { maxHeight: 420 },
  muted: { fontFamily: 'Inter_400Regular', fontSize: 14, paddingVertical: 14 },
  suggestionCard: { borderRadius: 12, padding: 14, marginBottom: 12 },
  suggestionTitle: { fontFamily: 'Inter_700Bold', fontSize: 13, fontWeight: '700', marginBottom: 4 },
  suggestionText: { fontFamily: 'Inter_400Regular', fontSize: 13, marginBottom: 10 },
  primaryBtn: { borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12, alignSelf: 'flex-start' },
  primaryBtnText: { fontFamily: 'Inter_700Bold', fontSize: 13, fontWeight: '700' },
  goalCard: { borderRadius: 12, padding: 12, marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  goalTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  pct: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 99, overflow: 'hidden', marginBottom: 6 },
  fill: { height: 6, borderRadius: 99 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 12, fontVariant: ['tabular-nums'] },
});
