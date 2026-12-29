import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { v5Radii } from '../../../../theme/tokens';
import type { FinanceAccount } from '../../types/finance';
import { formatCardDisplayName } from '../../utils/transactionHygiene';
import {
  fmtMoneyInt,
  fmtMoneyNum,
  formatRelativeSync,
  getCardLast4,
} from '../../utils/financeProtoFormat';
import {
  FinanceOriginNote,
  FinanceSheetKV,
  PayCardVisual,
} from '../lens/FinanceProtoPrimitives';

export interface FinanceCardDetailSheetProps {
  visible: boolean;
  card: FinanceAccount | null;
  isPrivacyHidden: boolean;
  onClose: () => void;
  onViewCardTransactions?: (card: FinanceAccount) => void;
  onSyncNow?: () => void;
  onManageConsent?: () => void;
}

export const FinanceCardDetailSheet: React.FC<FinanceCardDetailSheetProps> = ({
  visible,
  card,
  isPrivacyHidden,
  onClose,
  onViewCardTransactions,
  onSyncNow,
  onManageConsent,
}) => {
  const { colors } = useTheme();
  if (!card) return null;

  const bill = Math.abs(card.balance || 0);
  const limit = card.credit_limit ?? 0;
  const available =
    typeof card.available_credit_limit === 'number'
      ? card.available_credit_limit
      : Math.max(0, limit - bill);
  const pct = limit > 0 ? Math.round((bill / limit) * 100) : 0;
  const bestDay = card.closing_day ? (card.closing_day >= 31 ? 1 : card.closing_day + 1) : null;
  const displayName = formatCardDisplayName(card);
  const last4 = getCardLast4(card);
  const closingDue = `${card.closing_day ? `Dia ${card.closing_day}` : '—'} · ${card.due_day ? `Dia ${card.due_day}` : '—'}`;
  const syncText = formatRelativeSync(card.updated_at);

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={displayName}
      subtitle={`${card.institution_name || 'Cartão de crédito'} · •••• ${last4} · via Pluggy`}
    >
      <View style={styles.container}>
        <PayCardVisual card={card} isPrivacyHidden={isPrivacyHidden} />

        <View style={styles.kvGroup}>
          <FinanceSheetKV isFirst label="Fatura atual" value={fmtMoneyNum(bill, isPrivacyHidden)} />
          <FinanceSheetKV
            label="Limite total"
            value={limit > 0 ? fmtMoneyInt(limit, isPrivacyHidden) : '—'}
          />
          <FinanceSheetKV
            label="Usado · disponível"
            value={limit > 0 ? `${pct}% · ${fmtMoneyInt(available, isPrivacyHidden)} livres` : '—'}
          />
          <FinanceSheetKV label="Fecha · vence" value={closingDue} />
          <FinanceSheetKV
            label="Melhor dia de compra"
            value={bestDay ? `Dia ${bestDay}` : '—'}
            valueColor={bestDay ? colors.acc : colors.ink}
          />
          <FinanceSheetKV label="Última sincronização" value={syncText} />
        </View>

        <FinanceOriginNote
          text="Fatura, limite e datas vêm direto do banco pelo Pluggy — por isso não há editar cartão aqui."
        />

        <View style={styles.actions}>
          {onViewCardTransactions ? (
            <Pressable
              onPress={() => {
                onClose();
                onViewCardTransactions(card);
              }}
              accessibilityRole="button"
              style={[styles.btnDark, { backgroundColor: colors.ink }]}
            >
              <Text style={[styles.btnDarkText, { color: colors.bg }]}>Ver lançamentos deste cartão</Text>
            </Pressable>
          ) : null}

          {onSyncNow ? (
            <Pressable
              onPress={() => {
                onClose();
                onSyncNow();
              }}
              accessibilityRole="button"
              style={[styles.btnSoft, { backgroundColor: colors.surfaceContainerHigh }]}
            >
              <ProtoUiIcon name="refresh" size={18} color={colors.ink} />
              <Text style={[styles.btnSoftText, { color: colors.ink }]}>Sincronizar agora</Text>
            </Pressable>
          ) : null}

          {onManageConsent ? (
            <Pressable
              onPress={() => {
                onClose();
                onManageConsent();
              }}
              accessibilityRole="button"
              style={[styles.btnSoft, { backgroundColor: colors.surfaceContainerHigh }]}
            >
              <Text style={[styles.btnSoftText, { color: colors.ink }]}>Gerenciar consentimento</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 14, paddingBottom: 14 },
  kvGroup: { marginTop: 2 },
  actions: { gap: 10, marginTop: 4 },
  btnDark: { minHeight: 52, borderRadius: v5Radii.pill, alignItems: 'center', justifyContent: 'center' },
  btnDarkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  btnSoft: {
    minHeight: 50,
    borderRadius: v5Radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnSoftText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
});
