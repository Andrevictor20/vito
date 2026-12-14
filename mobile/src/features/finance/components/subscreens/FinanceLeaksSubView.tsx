import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import { CountUpText, StaggerItem } from '../../../../theme/vitoMotion';
import { api } from '../../../../services/api';
import { formatBRL, maskBRL } from '../../utils/financeHelpers';
import type { FinanceLeaksReport } from '../../types/finance';
import { subScreenStyles as styles } from './financeSubScreenStyles';

interface FinanceLeaksSubViewProps {
  isPrivacyHidden: boolean;
  onAskVito: (prompt: string) => void;
}

export const FinanceLeaksSubView: React.FC<FinanceLeaksSubViewProps> = ({
  isPrivacyHidden,
  onAskVito,
}) => {
  const { colors } = useTheme();
  const [report, setReport] = useState<FinanceLeaksReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void api.finance
      .getLeaksAudit(12)
      .then((res) => {
        if (active) setReport(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <ActivityIndicator size="small" color={colors.ink} />
      </View>
    );
  }

  const total12M = report?.total_12m ?? 0;
  const groups = report?.groups ?? [];
  const overlaps = report?.overlapping_subscriptions ?? [];

  return (
    <View>
      <StaggerItem index={0} style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <Text style={[styles.eyebrow, { color: colors.muted }]}>VAZAMENTOS DETECTADOS (12M)</Text>
        <CountUpText
          value={total12M}
          decimals={2}
          prefix="R$ "
          privacyHidden={isPrivacyHidden}
          maskedText="R$ •••••"
          style={[styles.bigValue, tabularNumbers, { color: total12M > 0 ? colors.red : colors.ink }]}
        />
        <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 8 }]}>
          Soma de tarifas bancárias, anuidades, juros/multas e IOF nos últimos 12 meses.
        </Text>
      </StaggerItem>

      {groups.length === 0 ? (
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhuma tarifa, anuidade ou juro detectado nos últimos 12 meses.
          </Text>
        </View>
      ) : (
        groups.map((grp, idx) => (
          <StaggerItem key={grp.group} index={idx + 1}>
            <View style={styles.secHeader}>
              <Text style={[styles.secTitle, { color: colors.ink }]}>{grp.group}</Text>
              <Text style={[styles.rowAmount, tabularNumbers, { color: colors.red }]}>
                {maskBRL(isPrivacyHidden, formatBRL(grp.total))}
              </Text>
            </View>
            <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              {grp.items.slice(0, 5).map((it, i) => (
                <View key={it.id} style={[styles.txRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>{it.title}</Text>
                    <Text style={[styles.rowMeta, { color: colors.muted }]}>{it.occurred_at}{it.account_name ? ` · ${it.account_name}` : ''}</Text>
                  </View>
                  <Text style={[styles.rowAmount, tabularNumbers, { color: colors.ink }]}>
                    {maskBRL(isPrivacyHidden, formatBRL(it.amount))}
                  </Text>
                </View>
              ))}
            </View>
          </StaggerItem>
        ))
      )}

      {overlaps.length > 0 && (
        <StaggerItem index={groups.length + 1}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Assinaturas sobrepostas</Text>
          </View>
          {overlaps.map((ov) => (
            <View key={ov.category} style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>{ov.category}</Text>
              <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 4 }]}>
                {ov.services.map((s) => s.merchant_name || s.name).join(' + ')} ·{' '}
                {maskBRL(isPrivacyHidden, formatBRL(ov.monthly_total))}/mês
              </Text>
            </View>
          ))}
        </StaggerItem>
      )}

      <TouchableOpacity
        style={[styles.primaryPillBtn, { backgroundColor: colors.ink, marginTop: 18 }]}
        onPress={() =>
          onAskVito(
            `Me ajude a pedir isenção de tarifas/anuidade ou cancelar assinaturas duplicadas. Meus vazamentos em 12 meses somam ${formatBRL(total12M)}.`,
          )
        }
        activeOpacity={0.82}
      >
        <Text style={[styles.primaryPillBtnText, { color: colors.bg }]}>Pedir isenção / cancelar com o Vito</Text>
      </TouchableOpacity>
    </View>
  );
};
