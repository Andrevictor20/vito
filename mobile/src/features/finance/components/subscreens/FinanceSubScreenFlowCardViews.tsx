import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { tokens, tabularNumbers } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import {
  AnimatedProgressBar,
  AnimatedSegmentedBar,
  CountUpText,
  StaggerItem,
} from '../../../../theme/vitoMotion';
import { getBankBrand } from '../../utils/bankBrands';
import {
  buildMonthlyFlowSeries,
  computeCreditCardStats,
  formatBRL,
  getPaymentMethodKind,
  isCreditTransaction,
  maskBRL,
} from '../../utils/financeHelpers';
import {
  formatCardDisplayName,
  isNeutralMovement,
  translateCategoryPtBr,
} from '../../utils/transactionHygiene';
import {
  CategorySemanticBadge,
  FinanceBankBadge,
  resolveCategoryVisual,
} from '../shared/FinanceSemanticIcons';
import { FinanceGroupedFlowChart } from './FinanceSubScreenCharts';
import type { SubViewCommonProps } from './FinanceSubScreenViews';
import { subScreenStyles as styles } from './financeSubScreenStyles';

export const CashFlowSubView: React.FC<SubViewCommonProps> = ({
  summary,
  transactions,
  isPrivacyHidden,
}) => {
  const { colors } = useTheme();
  const income = summary.month_income ?? 0;
  const expenses = summary.month_expenses ?? summary.monthly_spend_actual ?? 0;
  const leftover = income - expenses;
  const savingsRate = income > 0 ? Math.max(0, Math.round((leftover / income) * 100)) : 0;
  const monthlySeries = buildMonthlyFlowSeries(transactions, income, expenses);

  return (
    <View>
      <StaggerItem index={0} style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <Text style={[styles.eyebrow, { color: colors.muted }]}>SOBRA NO MÊS</Text>
        <CountUpText
          value={leftover}
          decimals={2}
          prefix="R$ "
          signed
          privacyHidden={isPrivacyHidden}
          style={[
            styles.bigValue,
            tabularNumbers,
            { color: leftover >= 0 ? colors.acc : colors.red },
          ]}
        />

        <View style={[localStyles.f3Row, { borderTopColor: colors.line }]}>
          <View style={localStyles.f3Col}>
            <CountUpText
              value={income}
              decimals={0}
              prefix="R$ "
              delayMs={180}
              privacyHidden={isPrivacyHidden}
              style={[localStyles.f3Val, tabularNumbers, { color: colors.acc }]}
            />
            <Text style={[localStyles.f3Lbl, { color: colors.muted }]}>Entradas</Text>
          </View>
          <View style={localStyles.f3Col}>
            <CountUpText
              value={expenses}
              decimals={0}
              prefix="R$ "
              delayMs={220}
              privacyHidden={isPrivacyHidden}
              style={[localStyles.f3Val, tabularNumbers, { color: colors.red }]}
            />
            <Text style={[localStyles.f3Lbl, { color: colors.muted }]}>Saídas</Text>
          </View>
          <View style={localStyles.f3Col}>
            <CountUpText
              value={savingsRate}
              suffix="%"
              delayMs={260}
              privacyHidden={isPrivacyHidden}
              maskedText="••%"
              style={[localStyles.f3Val, tabularNumbers, { color: colors.ink }]}
            />
            <Text style={[localStyles.f3Lbl, { color: colors.muted }]}>Taxa de poupança</Text>
          </View>
        </View>
      </StaggerItem>

      <StaggerItem index={1}>
        <View style={styles.secHeader}>
          <Text style={[styles.secTitle, { color: colors.ink }]}>Histórico mensal</Text>
        </View>
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <FinanceGroupedFlowChart
            income={monthlySeries.income}
            expenses={monthlySeries.expenses}
            labels={monthlySeries.labels}
            isPrivacyHidden={isPrivacyHidden}
          />
          <View style={localStyles.flowLegendRow}>
            <View style={localStyles.flowLegendItem}>
              <View style={[localStyles.smallDot, { backgroundColor: colors.acc }]} />
              <Text style={[styles.rowMeta, { color: colors.muted }]}>Entradas</Text>
            </View>
            <View style={localStyles.flowLegendItem}>
              <View style={[localStyles.smallDot, { backgroundColor: colors.red }]} />
              <Text style={[styles.rowMeta, { color: colors.muted }]}>Saídas</Text>
            </View>
          </View>
        </View>
      </StaggerItem>
    </View>
  );
};

export const CardsSubView: React.FC<SubViewCommonProps> = ({
  summary,
  accounts,
  transactions,
  isPrivacyHidden,
  onAskVito,
}) => {
  const { colors, isDark } = useTheme();
  const stats = computeCreditCardStats(accounts, summary);
  const primary = stats.creditAccounts[0];

  if (stats.creditAccounts.length === 0) {
    return (
      <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <Text style={[styles.rowTitle, { color: colors.ink }]}>Nenhum cartão de crédito conectado</Text>
        <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 6 }]}>
          Conecte uma conta com cartão de crédito via Open Finance para acompanhar faturas e limite.
        </Text>
      </View>
    );
  }

  const cardTxByCat = new Map<string, number>();
  for (const tx of transactions) {
    if (!isCreditTransaction(tx) && getPaymentMethodKind(tx) === 'card' && !isNeutralMovement(tx)) {
      const cat = translateCategoryPtBr(tx.category || 'Outros');
      cardTxByCat.set(cat, (cardTxByCat.get(cat) || 0) + Math.abs(tx.amount));
    }
  }
  const catEntries = Array.from(cardTxByCat.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const catSum = catEntries.reduce((acc, [, v]) => acc + v, 0);

  return (
    <View>
      <StaggerItem index={0} style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <Text style={[styles.eyebrow, { color: colors.muted }]}>
          FATURA ATUAL · {primary ? formatCardDisplayName(primary) : 'Cartão'}
        </Text>
        <CountUpText
          value={stats.totalBill}
          decimals={2}
          prefix="R$ "
          privacyHidden={isPrivacyHidden}
          style={[styles.bigValue, tabularNumbers, { color: colors.ink }]}
        />
        <AnimatedProgressBar
          pct={isPrivacyHidden ? 0 : stats.usedPercent}
          color={colors.fin}
          trackColor={colors.line}
          height={8}
          delayMs={240}
          style={{ marginTop: 12 }}
        />
        <View style={styles.splitMeta}>
          <Text style={[styles.rowMeta, { color: colors.muted }]}>
            {primary?.closing_day ? `Fecha dia ${primary.closing_day}` : 'Ciclo atual'}
          </Text>
          <Text
            style={[
              styles.rowMeta,
              {
                color: stats.hasBillAlert ? colors.orange : colors.muted,
                fontWeight: '600',
              },
            ]}
          >
            {stats.dueLabel}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.primaryPillBtn, { backgroundColor: colors.ink }]}
          onPress={() =>
            onAskVito(
              `Me lembra de pagar a fatura do cartão ${primary?.name || ''} de ${formatBRL(stats.totalBill)}`
            )
          }
          activeOpacity={0.82}
        >
          <Text style={[styles.primaryPillBtnText, { color: colors.bg }]}>
            Lembrar de pagar fatura
          </Text>
        </TouchableOpacity>
      </StaggerItem>

      <StaggerItem index={1}>
        <View style={styles.secHeader}>
          <Text style={[styles.secTitle, { color: colors.ink }]}>Limite</Text>
          <View style={[styles.countPill, { backgroundColor: colors.surf }]}>
            <Text style={[styles.countText, { color: colors.muted }]}>
              {stats.creditAccounts.length}{' '}
              {stats.creditAccounts.length === 1 ? 'cartão' : 'cartões'}
            </Text>
          </View>
        </View>
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <View style={[styles.splitMeta, { marginTop: 0 }]}>
            <Text style={[styles.rowTitle, tabularNumbers, { color: colors.ink }]}>
              {maskBRL(isPrivacyHidden, formatBRL(stats.totalBill))} usados
            </Text>
            <Text style={[styles.rowMeta, tabularNumbers, { color: colors.muted }]}>
              de {maskBRL(isPrivacyHidden, formatBRL(stats.totalLimit, 0))}
            </Text>
          </View>
          <AnimatedProgressBar
            pct={isPrivacyHidden ? 0 : stats.usedPercent}
            color={colors.acc}
            trackColor={colors.line}
            height={8}
            delayMs={320}
            style={{ marginTop: 12 }}
          />
          <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 8 }]}>
            {stats.usedPercent}% do limite · disponível{' '}
            {maskBRL(isPrivacyHidden, formatBRL(stats.totalAvailable))}
          </Text>

          <View style={{ marginTop: 10 }}>
            {stats.creditAccounts.map((card, idx) => {
              const brand = getBankBrand(card.institution_name);
              return (
                <View
                  key={card.id || `card_${idx}`}
                  style={[styles.txRow, { borderTopWidth: 1, borderTopColor: colors.line }]}
                >
                  <FinanceBankBadge institutionName={card.institution_name} size={38} />
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                      {card.name}
                    </Text>
                    <Text style={[styles.rowMeta, { color: colors.muted }]}>
                      {card.due_day ? `Vence dia ${card.due_day}` : brand.name}
                    </Text>
                  </View>
                  <Text style={[styles.rowAmount, tabularNumbers, { color: colors.ink }]}>
                    {maskBRL(isPrivacyHidden, formatBRL(Math.abs(card.balance || 0)))}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </StaggerItem>

      {catEntries.length > 0 && (
        <StaggerItem index={2}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Compras no cartão</Text>
          </View>
          <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <AnimatedSegmentedBar
              height={10}
              borderRadius={5}
              segmentRadius={4}
              gap={3}
              delayMs={260}
              stepMs={90}
              segments={catEntries.map(([cat, val], idx) => ({
                key: cat,
                flex: Math.max(1, val),
                color: resolveCategoryVisual(cat, isDark, idx).color,
              }))}
            />
            <View style={styles.legendList}>
              {catEntries.map(([cat, val], idx) => (
                <View
                  key={cat}
                  style={[
                    styles.legendRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line },
                  ]}
                >
                  <CategorySemanticBadge category={cat} isDark={isDark} index={idx} size={32} />
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]}>{cat}</Text>
                    <Text style={[styles.rowMeta, { color: colors.muted }]}>
                      {catSum > 0 ? Math.round((val / catSum) * 100) : 0}%
                    </Text>
                  </View>
                  <Text style={[styles.rowAmount, tabularNumbers, { color: colors.ink }]}>
                    {maskBRL(isPrivacyHidden, formatBRL(val, 0))}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </StaggerItem>
      )}
    </View>
  );
};

const localStyles = StyleSheet.create({
  f3Row: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  f3Col: {
    flex: 1,
  },
  f3Val: {
    fontFamily: tokens.typography.family.montserratBold,
    fontSize: 17,
    fontWeight: '800',
  },
  f3Lbl: {
    fontFamily: 'Inter_400Regular', fontSize: 11.5,
    marginTop: 2,
  },
  flowLegendRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 10,
  },
  flowLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  stackedBar: {
    flexDirection: 'row',
    gap: 3,
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
  },
});
