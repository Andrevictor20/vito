import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { FinanceAccount } from '../../types/finance';
import { formatCardDisplayName } from '../../utils/transactionHygiene';

export interface FinanceCardDetailSheetProps {
  visible: boolean;
  card: FinanceAccount | null;
  isPrivacyHidden: boolean;
  onClose: () => void;
}

function fmtMoney(value: number, hidden: boolean): string {
  if (hidden) return 'R$ ••••';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const FinanceCardDetailSheet: React.FC<FinanceCardDetailSheetProps> = ({
  visible,
  card,
  isPrivacyHidden,
  onClose,
}) => {
  const { colors } = useTheme();
  if (!card) return null;

  const bill = Math.abs(card.balance || 0);
  const limit = card.credit_limit ?? 0;
  const available =
    typeof card.available_credit_limit === 'number'
      ? card.available_credit_limit
      : Math.max(0, limit - bill);
  const pct = limit > 0 ? Math.min(100, Math.round((bill / limit) * 100)) : 0;
  const bestDay = card.closing_day ? (card.closing_day >= 31 ? 1 : card.closing_day + 1) : null;
  const displayName = formatCardDisplayName(card);
  const last4 = (card.pluggy_account_id || card.id).replace(/\D/g, '').slice(-4) || card.id.slice(-4);

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={displayName}
      subtitle={`${card.institution_name || 'Cartão de crédito'} · •••• ${last4}`}
    >
      <View style={styles.container}>
        <View style={styles.hero}>
          <Text style={[styles.eyebrow, { color: colors.muted }]}>Fatura atual</Text>
          <Text style={[styles.heroValue, tabularNumbers, { color: colors.ink }]}>
            {fmtMoney(bill, isPrivacyHidden)}
          </Text>
          {limit > 0 ? (
            <>
              <View style={[styles.track, { backgroundColor: colors.surfaceContainerHighest }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${pct}%`,
                      backgroundColor: pct >= 85 ? colors.red : pct >= 70 ? colors.fin : colors.ink,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.subText, tabularNumbers, { color: colors.muted }]}>
                {`Usado ${fmtMoney(bill, isPrivacyHidden)} · Disponível ${fmtMoney(available, isPrivacyHidden)}`}
              </Text>
            </>
          ) : null}
        </View>

        <View style={styles.rows}>
          <View style={[styles.row, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.rowLabel, { color: colors.muted }]}>Limite total</Text>
            <Text style={[styles.rowValue, tabularNumbers, { color: colors.ink }]}>
              {limit > 0 ? fmtMoney(limit, isPrivacyHidden) : '—'}
            </Text>
          </View>
          <View style={[styles.row, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.rowLabel, { color: colors.muted }]}>Fecha · Vence</Text>
            <Text style={[styles.rowValue, tabularNumbers, { color: colors.ink }]}>
              {`${card.closing_day ? `Dia ${card.closing_day}` : '—'} · ${card.due_day ? `Dia ${card.due_day}` : '—'}`}
            </Text>
          </View>
          <View style={[styles.row, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.rowLabel, { color: colors.muted }]}>Melhor dia de compra</Text>
            <Text style={[styles.rowValue, tabularNumbers, { color: colors.acc }]}>
              {bestDay ? `Dia ${bestDay}` : '—'}
            </Text>
          </View>
        </View>

        <View style={[styles.badge, { borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow }]}>
          <ProtoUiIcon name="verified-user" size={16} color={colors.acc} />
          <Text style={[styles.badgeText, { color: colors.muted }]}>
            Via Pluggy · Open Finance, somente leitura
          </Text>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 16, paddingBottom: 12 },
  hero: { gap: 6 },
  eyebrow: { fontSize: 13, fontWeight: '500' },
  heroValue: { fontSize: 32, fontWeight: '700', letterSpacing: -0.6 },
  track: { height: 6, borderRadius: 999, overflow: 'hidden', marginTop: 4 },
  fill: { height: 6, borderRadius: 999 },
  subText: { fontSize: 13, marginTop: 2 },
  rows: { gap: 0 },
  row: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: { fontSize: 14 },
  rowValue: { fontSize: 14, fontWeight: '600' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
  },
  badgeText: { fontSize: 12.5, fontWeight: '500' },
});
