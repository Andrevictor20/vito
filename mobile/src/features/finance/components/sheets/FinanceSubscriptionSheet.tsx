import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { VitoSwitch } from '../../../../components/ui/VitoSwitch';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { FinanceTransaction } from '../../types/finance';
import { cleanMerchantName } from '../../utils/transactionHygiene';
import {
  MONTHS_SHORT_PT,
  fmtMoneyNum,
  normalizeFinText,
  parseTxDate,
} from '../../utils/financeProtoFormat';
import type { LensSubscriptionRow } from '../lens/FinanceCardsTab';
import { FinanceOriginNote, FinanceSheetKV } from '../lens/FinanceProtoPrimitives';
import { TransactionSemanticBadge } from '../shared/FinanceSemanticIcons';

export interface FinanceSubscriptionSheetProps {
  visible: boolean;
  subscription: LensSubscriptionRow | null;
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onClose: () => void;
  onToggleReminder: (subId: string, nextValue: boolean) => void;
  onAskVitoCancel: (prompt: string) => void;
}

export const FinanceSubscriptionSheet: React.FC<FinanceSubscriptionSheetProps> = ({
  visible,
  subscription,
  transactions,
  isPrivacyHidden,
  onClose,
  onToggleReminder,
  onAskVitoCancel,
}) => {
  const { colors, isDark } = useTheme();

  const recentCharges = useMemo(() => {
    if (!subscription) return [];
    const targetKey = normalizeFinText(subscription.name);
    return transactions
      .filter((tx) => {
        const merchant = normalizeFinText(cleanMerchantName(tx.clean_merchant_name || tx.description));
        return merchant.includes(targetKey) || targetKey.includes(merchant);
      })
      .slice(0, 3)
      .map((tx) => {
        const d = parseTxDate(tx);
        const dateLabel = d ? `${d.getDate()} de ${MONTHS_SHORT_PT[d.getMonth()]}` : 'Recente';
        return { id: tx.id, dateLabel, amount: Math.abs(tx.amount || 0) };
      });
  }, [subscription, transactions]);

  if (!subscription) return null;

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={subscription.name}
      subtitle="Assinatura detectada nos lançamentos"
    >
      <View style={styles.container}>
        <View>
          <FinanceSheetKV isFirst label="Valor mensal" value={fmtMoneyNum(subscription.amount, isPrivacyHidden)} />
          <FinanceSheetKV label="Próxima cobrança" value={subscription.renewsLabel} />
          <FinanceSheetKV label="Cobrado em" value={subscription.cardLabel} />
          <FinanceSheetKV label="Detectada" value={subscription.frequencyLabel} />
        </View>

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Cobranças recentes</Text>
        <View>
          {recentCharges.length > 0 ? (
            recentCharges.map((ch) => (
              <View key={ch.id} style={[styles.row, { borderBottomColor: colors.hairline }]}>
                <TransactionSemanticBadge
                  merchant={subscription.name}
                  category={subscription.category}
                  isDark={isDark}
                  size={38}
                  rounded
                />
                <View style={styles.flexOne}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>{subscription.name}</Text>
                  <Text style={[styles.rowSub, { color: colors.muted }]}>{ch.dateLabel}</Text>
                </View>
                <Text style={[styles.rowMoney, tabularNumbers, { color: colors.ink }]}>
                  {isPrivacyHidden ? '••••' : `−${fmtMoneyNum(ch.amount)}`}
                </Text>
              </View>
            ))
          ) : (
            <Text style={[styles.rowSub, { color: colors.muted, paddingVertical: 6 }]}>
              Última cobrança de {fmtMoneyNum(subscription.amount, isPrivacyHidden)} registrada no Pluggy.
            </Text>
          )}
        </View>

        <View style={[styles.switchRow, { borderTopColor: colors.hairline, borderBottomColor: colors.hairline }]}>
          <View style={[styles.tile, { backgroundColor: colors.finBg }]}>
            <ProtoUiIcon name="notifications" size={18} color={colors.fin} />
          </View>
          <View style={styles.flexOne}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>Lembrar antes de renovar</Text>
            <Text style={[styles.rowSub, { color: colors.muted }]}>O Vito avisa 2 dias antes da cobrança</Text>
          </View>
          <VitoSwitch
            value={subscription.remindBefore}
            onValueChange={(next) => onToggleReminder(subscription.id, next)}
            accessibilityLabel={`Lembrar antes de renovar ${subscription.name}`}
          />
        </View>

        <FinanceOriginNote
          text="A assinatura é detectada nos lançamentos do Pluggy. Cancelar é no serviço — o Vito pode te guiar."
        />

        <Pressable
          onPress={() => {
            onClose();
            onAskVitoCancel(`Me ajuda a cancelar a assinatura ${subscription.name}`);
          }}
          accessibilityRole="button"
          style={[styles.btnDark, { backgroundColor: colors.ink }]}
        >
          <Text style={[styles.btnDarkText, { color: colors.bg }]}>Pedir ao Vito para cancelar</Text>
        </Pressable>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 12, paddingBottom: 14 },
  flexOne: { flex: 1, minWidth: 0 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600', marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tile: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 13, marginTop: 1 },
  rowMoney: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  btnDark: { minHeight: 52, borderRadius: v5Radii.pill, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  btnDarkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
});
