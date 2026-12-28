import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import { CountUpText, StaggerItem } from '../../../../theme/vitoMotion';
import { api } from '../../../../services/api';
import { formatBRL, maskBRL, withHexAlpha } from '../../utils/financeHelpers';
import type { FinanceNetWorthSnapshot, FinanceWealthSummary } from '../../types/finance';
import { subScreenStyles as styles } from './financeSubScreenStyles';

interface FinanceWealthSubViewProps {
  initialWealth?: FinanceWealthSummary | null;
  isPrivacyHidden: boolean;
}

export const FinanceWealthSubView: React.FC<FinanceWealthSubViewProps> = ({
  initialWealth,
  isPrivacyHidden,
}) => {
  const { colors } = useTheme();
  const [wealth, setWealth] = useState<FinanceWealthSummary | null>(initialWealth ?? null);
  const [history, setHistory] = useState<FinanceNetWorthSnapshot[]>([]);
  const [loading, setLoading] = useState(!initialWealth);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([api.finance.getWealthSummary(), api.finance.getWealthHistory(12)]).then(
      ([wRes, hRes]) => {
        if (!active) return;
        if (wRes.status === 'fulfilled' && wRes.value) setWealth(wRes.value);
        if (hRes.status === 'fulfilled' && Array.isArray(hRes.value)) setHistory(hRes.value);
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  if (loading && !wealth) {
    return (
      <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <ActivityIndicator size="small" color={colors.ink} />
      </View>
    );
  }

  const netWorth = wealth?.net_worth ?? 0;
  const reserveMonths = wealth?.emergency_fund_months ?? 0;
  const reserveRatio = Math.max(0, Math.min(1, reserveMonths / 6));
  const investments = wealth?.investments ?? [];
  const loans = wealth?.loans ?? [];
  const allocation = wealth?.allocation ?? [];
  const reserveText =
    reserveMonths <= 0
      ? 'Comece separando um valor mensal para sua reserva de imprevistos.'
      : reserveMonths < 1
        ? `Sua reserva atual cobre cerca de ${Math.max(1, Math.round(reserveMonths * 30))} dias dos seus gastos mensais.`
        : `Sua reserva atual cobre ${reserveMonths.toFixed(1).replace('.', ',')} meses dos seus gastos mensais.`;

  return (
    <View style={localStyles.root}>
      <StaggerItem index={0}>
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <Text style={[styles.eyebrow, { color: colors.muted }]}>Seu saldo real</Text>
          <CountUpText
            value={netWorth}
            decimals={2}
            prefix="R$ "
            signed={netWorth < 0}
            privacyHidden={isPrivacyHidden}
            maskedText="R$ •••••"
            style={[styles.bigValue, tabularNumbers, { color: colors.ink }]}
          />
          <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 8 }]}>
            Disponível agora: {maskBRL(isPrivacyHidden, formatBRL(wealth?.liquid_assets ?? 0, 0))} · O que você tem − o que deve
          </Text>

          <View style={localStyles.kpiGrid}>
            <View style={[localStyles.kpiBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}>
              <Text style={[styles.rowMeta, { color: colors.muted }]}>Em contas</Text>
              <Text style={[styles.rowTitle, tabularNumbers, { color: colors.ink }]}>
                {maskBRL(isPrivacyHidden, formatBRL((wealth?.bank_balance ?? 0) + (wealth?.cash_balance ?? 0), 0))}
              </Text>
            </View>
            <View style={[localStyles.kpiBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}>
              <Text style={[styles.rowMeta, { color: colors.muted }]}>Guardado</Text>
              <Text style={[styles.rowTitle, tabularNumbers, { color: colors.acc }]}>
                {maskBRL(isPrivacyHidden, formatBRL(wealth?.investments_total ?? 0, 0))}
              </Text>
            </View>
            <View style={[localStyles.kpiBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}>
              <Text style={[styles.rowMeta, { color: colors.muted }]}>O que deve</Text>
              <Text style={[styles.rowTitle, tabularNumbers, { color: (wealth?.liabilities_total ?? 0) > 0 ? colors.red : colors.muted }]}>
                {maskBRL(isPrivacyHidden, formatBRL(wealth?.liabilities_total ?? 0, 0))}
              </Text>
            </View>
          </View>
        </View>
      </StaggerItem>

      <StaggerItem index={1}>
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <View style={localStyles.reserveHead}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>Reserva de segurança</Text>
            <Text style={[styles.rowAmount, { color: colors.acc }]}>
              {isPrivacyHidden ? '••%' : `${Math.round(reserveRatio * 100)}%`} da meta
            </Text>
          </View>
          <View style={[localStyles.track, { backgroundColor: withHexAlpha(colors.ink, 0.08) }]}>
            <View style={[localStyles.fill, { width: `${Math.round(reserveRatio * 100)}%`, backgroundColor: colors.acc }]} />
          </View>
          <Text style={[styles.rowMeta, { color: colors.muted, lineHeight: 18 }]}>
            {isPrivacyHidden ? 'Valor ocultado no modo privado.' : reserveText} O ideal recomendado é manter cerca de 6 meses de despesas guardados.
          </Text>
        </View>
      </StaggerItem>

      {allocation.length > 0 && (
        <StaggerItem index={2}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Onde seu dinheiro está</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {allocation.map((al, idx) => (
              <View key={al.asset_type} style={[styles.txRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}>
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]}>{al.asset_type}</Text>
                  <Text style={[styles.rowMeta, { color: colors.muted }]}>{al.percentage.toFixed(1)}% do total guardado</Text>
                </View>
                <Text style={[styles.rowAmount, tabularNumbers, { color: colors.ink }]}>
                  {maskBRL(isPrivacyHidden, formatBRL(al.total, 0))}
                </Text>
              </View>
            ))}
          </View>
        </StaggerItem>
      )}

      {investments.length > 0 && (
        <StaggerItem index={3}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Investimentos ({investments.length})</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {investments.map((inv, idx) => (
              <View key={inv.pluggy_investment_id} style={[styles.txRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}>
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>{inv.name}</Text>
                  <Text style={[styles.rowMeta, { color: colors.muted }]}>{inv.institution_name} · {inv.subtype || inv.asset_type}</Text>
                </View>
                <Text style={[styles.rowAmount, tabularNumbers, { color: colors.acc }]}>
                  {maskBRL(isPrivacyHidden, formatBRL(inv.balance))}
                </Text>
              </View>
            ))}
          </View>
        </StaggerItem>
      )}

      {loans.length > 0 && (
        <StaggerItem index={4}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Empréstimos ({loans.length})</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {loans.map((l, idx) => (
              <View key={l.pluggy_loan_id} style={[styles.txRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}>
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>{l.product_name}</Text>
                  <Text style={[styles.rowMeta, { color: colors.muted }]}>{l.institution_name}</Text>
                </View>
                <Text style={[styles.rowAmount, tabularNumbers, { color: colors.red }]}>
                  {maskBRL(isPrivacyHidden, formatBRL(l.outstanding_balance))}
                </Text>
              </View>
            ))}
          </View>
        </StaggerItem>
      )}

      {history.length > 1 && (
        <StaggerItem index={5}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Evolução mensal</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {history.slice(-6).map((snap, idx) => (
              <View key={snap.snapshot_month} style={[styles.txRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}>
                <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>{snap.snapshot_month}</Text>
                <Text style={[styles.rowAmount, tabularNumbers, { color: colors.ink }]}>
                  {maskBRL(isPrivacyHidden, formatBRL(snap.net_worth, 0))}
                </Text>
              </View>
            ))}
          </View>
        </StaggerItem>
      )}
    </View>
  );
};

const localStyles = StyleSheet.create({
  root: { gap: 14 },
  kpiGrid: { flexDirection: 'row', gap: 8, marginTop: 14 },
  kpiBox: { flex: 1, padding: 10, borderRadius: 14, gap: 4 },
  reserveHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  track: { height: 7, borderRadius: 999, overflow: 'hidden', marginBottom: 8 },
  fill: { height: '100%', borderRadius: 999 },
});
