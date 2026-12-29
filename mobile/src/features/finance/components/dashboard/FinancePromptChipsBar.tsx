import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../../icons/ProtoUiIcons';
import { v5Radii } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import { hapticFeedback } from '../../../../theme/motion';
import { PressableScale } from '../../../../theme/vitoMotion';
import type { FinancialSummary } from '../../types/finance';
import { withHexAlpha } from '../../utils/financeHelpers';

export const FINANCE_PROMPT_CHIPS: ReadonlyArray<{ label: string; prompt: string }> = [
  { label: 'Quanto gastei com Uber?', prompt: 'Quanto gastei com Uber este mês em comparação com minha média?' },
  { label: 'Posso gastar R$ 300 sábado?', prompt: 'Posso gastar R$ 300 neste sábado sem estourar meu limite diário?' },
  { label: 'Quero juntar R$ 3.000', prompt: 'Quero juntar R$ 3.000. Como ajustar meus gastos mensais para atingir essa meta?' },
  { label: 'Quando vence minha fatura?', prompt: 'Quando vence minha fatura de cartão e qual é o valor atual?' },
];

interface FinanceLimitEntry {
  rule?: {
    id?: string;
    kind?: string;
    title?: string;
    category_filter?: string;
    target_amount?: number;
    current_amount?: number;
    deadline_date?: string;
    rollover_carry_amount?: number;
    rollover_enabled?: boolean;
    auto_alert_threshold?: number;
    alert_thresholds?: number[];
  };
  spent_amount?: number;
  effective_limit?: number;
  rollover_carry?: number;
}

/** Mescla limites e metas retornados por `/limits` ao resumo consolidado. */
export function mergeLimitsIntoSummary(
  baseSummary: FinancialSummary,
  limits: FinanceLimitEntry[],
): FinancialSummary {
  const mappedBudgets = limits
    .filter((lim) => lim.rule?.kind !== 'SAVINGS_GOAL')
    .map((lim) => ({
      id: lim.rule?.id,
      title: lim.rule?.title || lim.rule?.category_filter || 'Limite',
      category_filter: lim.rule?.category_filter,
      used_amount: lim.spent_amount ?? 0,
      target_amount: lim.rule?.target_amount ?? 0,
      effective_limit: lim.effective_limit ?? lim.rule?.target_amount ?? 0,
      rollover_carry: lim.rollover_carry ?? lim.rule?.rollover_carry_amount ?? 0,
      rollover_enabled: Boolean(lim.rule?.rollover_enabled),
      auto_alert_threshold:
        lim.rule?.auto_alert_threshold ?? lim.rule?.alert_thresholds?.[0],
    }));
  const mappedGoals = limits
    .filter((lim) => lim.rule?.kind === 'SAVINGS_GOAL')
    .map((lim) => ({
      id: lim.rule?.id,
      title: lim.rule?.title || 'Meta',
      current_amount: lim.rule?.current_amount ?? lim.spent_amount ?? 0,
      target_amount: lim.rule?.target_amount ?? 0,
      deadline_date: lim.rule?.deadline_date,
    }));
  return {
    ...baseSummary,
    budgets: mappedBudgets.length > 0 ? mappedBudgets : baseSummary.budgets,
    goals: mappedGoals.length > 0 ? mappedGoals : baseSummary.goals,
  };
}

interface FinanceEmptyConnectCardProps {
  onConnect: () => void;
}

/**
 * Cartão inicial de conexão Open Finance em vidro translúcido.
 */
export const FinanceEmptyConnectCard: React.FC<FinanceEmptyConnectCardProps> = ({ onConnect }) => {
  const { colors } = useTheme();

  return (
    <View style={[styles.emptyCard, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
      <View style={[styles.emptyChip, { backgroundColor: withHexAlpha(colors.fin, 0.14) }]}>
        <ProtoUiIcon name="account-balance" size={24} color={colors.fin} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.ink }]}>
        Conecte seus bancos com segurança
      </Text>
      <Text style={[styles.emptySub, { color: colors.muted }]}>
        Seus dados ficam em modo somente leitura no seu servidor privado. Conecte sua conta para acompanhar saldo consolidado, faturas e quanto pode gastar hoje.
      </Text>
      <PressableScale
        onPress={() => {
          hapticFeedback.light();
          onConnect();
        }}
        containerStyle={styles.emptyCtaWrap}
        style={[styles.emptyCta, { backgroundColor: colors.ink }]}
        accessibilityRole="button"
        accessibilityLabel="Conectar bancos"
      >
        <Text style={[styles.emptyCtaText, { color: colors.bg }]}>Conectar bancos</Text>
      </PressableScale>
    </View>
  );
};

interface PlanningActionRow {
  key: string;
  icon: ProtoUiIconName;
  tintKey: 'fin' | 'blue' | 'orange';
  title: string;
  subtitle: string;
  onPress: () => void;
}

interface FinancePlanningActionsCardProps {
  onOpenCanIBuy: () => void;
  onOpenSubscriptions: () => void;
  onOpenNewLimit: () => void;
}

/**
 * Ações rápidas de planejamento financeiro exibidas na sub-aba Metas.
 */
export const FinancePlanningActionsCard: React.FC<FinancePlanningActionsCardProps> = ({
  onOpenCanIBuy,
  onOpenSubscriptions,
  onOpenNewLimit,
}) => {
  const { colors } = useTheme();

  const rows: PlanningActionRow[] = [
    {
      key: 'can_i_buy',
      icon: 'auto-awesome',
      tintKey: 'fin',
      title: 'Posso comprar?',
      subtitle: 'Simule uma compra no seu ritmo de gastos do mês',
      onPress: onOpenCanIBuy,
    },
    {
      key: 'subs',
      icon: 'receipt-long',
      tintKey: 'blue',
      title: 'Assinaturas e recorrências',
      subtitle: 'Acompanhe cobranças mensais e reajustes',
      onPress: onOpenSubscriptions,
    },
    {
      key: 'new_limit',
      icon: 'tune',
      tintKey: 'orange',
      title: 'Novo limite ou meta',
      subtitle: 'Crie tetos por categoria ou objetivos de reserva',
      onPress: onOpenNewLimit,
    },
  ];

  return (
    <View style={[styles.planCard, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
      <Text style={[styles.planTitle, { color: colors.ink }]}>Ferramentas de planejamento</Text>
      {rows.map((row, idx) => {
        const tint = colors[row.tintKey];
        return (
          <TouchableOpacity
            key={row.key}
            style={[
              styles.planRow,
              idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
            ]}
            onPress={() => {
              hapticFeedback.selection();
              row.onPress();
            }}
            activeOpacity={0.78}
            accessibilityRole="button"
          >
            <View style={[styles.planIconBox, { backgroundColor: withHexAlpha(tint, 0.14) }]}>
              <ProtoUiIcon name={row.icon} size={18} color={tint} />
            </View>
            <View style={styles.planCopy}>
              <Text style={[styles.planRowTitle, { color: colors.ink }]} numberOfLines={1}>
                {row.title}
              </Text>
              <Text style={[styles.planRowSub, { color: colors.muted }]} numberOfLines={2}>
                {row.subtitle}
              </Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  emptyCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: v5Radii.card,
    padding: 22,
    alignItems: 'flex-start',
    marginTop: 6,
    marginBottom: 12,
  },
  emptyChip: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 18,
    fontWeight: '500',
    letterSpacing: -0.3,
  },
  emptySub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 6,
  },
  emptyCtaWrap: {
    alignSelf: 'stretch',
    marginTop: 18,
  },
  emptyCta: {
    height: 46,
    borderRadius: 23,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    fontWeight: '500',
  },
  planCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: v5Radii.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginTop: 12,
  },
  planTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.25,
    marginBottom: 6,
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  planIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planCopy: {
    flex: 1,
    minWidth: 0,
  },
  planRowTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14.5,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  planRowSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    marginTop: 2,
  },
  askWrap: { marginTop: 14 },
  askTitle: { fontFamily: 'Inter_500Medium', fontSize: 16, marginBottom: 10 },
  askScroll: { gap: 8, paddingRight: 16 },
  askChip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  askChipText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
});

export const FinanceAskChipsBar: React.FC<{
  includeSimulator: boolean;
  onOpenCanIBuy: () => void;
  onSelectPrompt: (prompt: string) => void;
}> = ({ includeSimulator, onOpenCanIBuy, onSelectPrompt }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.askWrap}>
      <Text style={[styles.askTitle, { color: colors.ink }]}>Pergunte ao Vito</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.askScroll}>
        {includeSimulator && (
          <PressableScale
            style={[styles.askChip, { backgroundColor: colors.ink }]}
            onPress={() => {
              hapticFeedback.selection();
              onOpenCanIBuy();
            }}
          >
            <Text style={[styles.askChipText, { color: colors.bg }]}>Posso comprar?</Text>
          </PressableScale>
        )}
        {FINANCE_PROMPT_CHIPS.map((item) => (
          <PressableScale key={item.label} onPress={() => onSelectPrompt(item.prompt)}>
            <View style={[styles.askChip, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <Text style={[styles.askChipText, { color: colors.ink }]}>{item.label}</Text>
            </View>
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
};
