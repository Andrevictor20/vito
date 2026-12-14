import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import { CountUpText, StaggerItem } from '../../../../theme/vitoMotion';
import { api } from '../../../../services/api';
import { formatBRL, maskBRL } from '../../utils/financeHelpers';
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
  const investments = wealth?.investments ?? [];
  const loans = wealth?.loans ?? [];
  const allocation = wealth?.allocation ?? [];

  return (
    <View>
      <StaggerItem index={0} style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <Text style={[styles.eyebrow, { color: colors.muted }]}>PATRIMÔNIO LÍQUIDO</Text>
        <CountUpText
          value={netWorth}
          decimals={2}
          prefix="R$ "
          privacyHidden={isPrivacyHidden}
          maskedText="R$ •••••"
          style={[styles.bigValue, tabularNumbers, { color: colors.ink }]}
        />
        <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 8 }]}>
          Reserva de emergência: {isPrivacyHidden ? '•• meses' : `${reserveMonths.toFixed(1)} meses`} · Liquidez imediata{' '}
          {maskBRL(isPrivacyHidden, formatBRL(wealth?.liquid_assets ?? 0, 0))}
        </Text>

        <View style={localStyles.kpiGrid}>
          <View style={[localStyles.kpiBox, { backgroundColor: colors.bg, borderColor: colors.line }]}>
            <Text style={[styles.rowMeta, { color: colors.muted }]}>Contas + Carteiras</Text>
            <Text style={[styles.rowTitle, tabularNumbers, { color: colors.ink }]}>
              {maskBRL(isPrivacyHidden, formatBRL((wealth?.bank_balance ?? 0) + (wealth?.cash_balance ?? 0), 0))}
            </Text>
          </View>
          <View style={[localStyles.kpiBox, { backgroundColor: colors.bg, borderColor: colors.line }]}>
            <Text style={[styles.rowMeta, { color: colors.muted }]}>Investimentos</Text>
            <Text style={[styles.rowTitle, tabularNumbers, { color: colors.acc }]}>
              {maskBRL(isPrivacyHidden, formatBRL(wealth?.investments_total ?? 0, 0))}
            </Text>
          </View>
          <View style={[localStyles.kpiBox, { backgroundColor: colors.bg, borderColor: colors.line }]}>
            <Text style={[styles.rowMeta, { color: colors.muted }]}>Passivos</Text>
            <Text style={[styles.rowTitle, tabularNumbers, { color: colors.red }]}>
              {maskBRL(isPrivacyHidden, formatBRL(wealth?.liabilities_total ?? 0, 0))}
            </Text>
          </View>
        </View>
      </StaggerItem>

      {allocation.length > 0 && (
        <StaggerItem index={1}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Alocação</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {allocation.map((al, idx) => (
              <View key={al.asset_type} style={[styles.txRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]}>{al.asset_type}</Text>
                  <Text style={[styles.rowMeta, { color: colors.muted }]}>{al.percentage.toFixed(1)}% dos investimentos</Text>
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
        <StaggerItem index={2}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Ativos ({investments.length})</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {investments.map((inv, idx) => (
              <View key={inv.pluggy_investment_id} style={[styles.txRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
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
        <StaggerItem index={3}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Empréstimos ({loans.length})</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {loans.map((l, idx) => (
              <View key={l.pluggy_loan_id} style={[styles.txRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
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
        <StaggerItem index={4}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Evolução mensal</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {history.slice(-6).map((snap, idx) => (
              <View key={snap.snapshot_month} style={[styles.txRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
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
  kpiGrid: { flexDirection: 'row', gap: 8, marginTop: 14 },
  kpiBox: { flex: 1, padding: 10, borderRadius: 12, borderWidth: 1, gap: 4 },
});
