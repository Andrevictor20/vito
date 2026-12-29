import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { FinanceAccount, FinanceConnection } from '../../types/finance';
import { formatBRL } from '../../utils/financeHelpers';
import { formatCardDisplayName } from '../../utils/transactionHygiene';

interface FinanceBanksAndCardsSheetProps {
  visible: boolean;
  accounts: FinanceAccount[];
  connections: FinanceConnection[];
  isPrivacyHidden: boolean;
  onClose: () => void;
  onConnectBank: () => void;
  onOpenManualWallet: () => void;
}

export const FinanceBanksAndCardsSheet: React.FC<FinanceBanksAndCardsSheetProps> = ({
  visible,
  accounts,
  connections,
  isPrivacyHidden,
  onClose,
  onConnectBank,
  onOpenManualWallet,
}) => {
  const { colors } = useTheme();
  const bankAccounts = accounts.filter((a) => a.account_type !== 'CREDIT');
  const cardAccounts = accounts.filter((a) => a.account_type === 'CREDIT');
  const mask = (v: number) => (isPrivacyHidden ? 'R$ ••••' : formatBRL(v));

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Bancos e Cartões">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
            {bankAccounts.map((acc) => {
              const title = acc.institution_name || acc.name || 'Conta corrente';
              return (
                <View key={acc.id} style={[styles.row, { borderBottomColor: colors.line }]}>
                  <View
                    style={[
                      styles.iconBox,
                      {
                        backgroundColor: colors.surfaceContainerLow,
                        borderColor: colors.line,
                      },
                    ]}
                  >
                    <ProtoUiIcon name="account-balance" size={20} color={colors.ink} />
                  </View>
                  <View style={styles.rowMeta}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                      {title}
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>
                      Conta corrente · {mask(acc.balance)}
                    </Text>
                  </View>
                  <View style={[styles.dot, { backgroundColor: colors.acc }]} />
                </View>
              );
            })}

            {cardAccounts.map((card) => {
              const display = formatCardDisplayName(card);
              const sub = card.closing_day
                ? `Cartão · Fecha dia ${card.closing_day}`
                : card.due_day
                  ? `Cartão · Vence dia ${card.due_day}`
                  : 'Cartão de crédito';
              return (
                <View key={card.id} style={[styles.row, { borderBottomColor: colors.line }]}>
                  <View
                    style={[
                      styles.iconBox,
                      {
                        backgroundColor: colors.surfaceContainerLow,
                        borderColor: colors.line,
                      },
                    ]}
                  >
                    <ProtoUiIcon name="credit-card" size={20} color={colors.ink} />
                  </View>
                  <View style={styles.rowMeta}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                      {display}
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>
                      {sub}
                    </Text>
                  </View>
                  <Text style={[styles.cardAmount, tabularNumbers, { color: colors.ink }]}>
                    {mask(Math.abs(card.balance))}
                  </Text>
                </View>
              );
            })}

            {accounts.length === 0 && connections.length === 0 && (
              <Text style={[styles.empty, { color: colors.muted }]}>
                Nenhum banco conectado ainda. Conecte via Pluggy BYOK ou adicione uma carteira manual.
              </Text>
            )}
          </ScrollView>

          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
            onPress={() => {
              onClose();
              setTimeout(onConnectBank, 80);
            }}
          >
            <ProtoUiIcon name="add" size={18} color={colors.bg} />
            <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Conectar banco</Text>
          </TouchableOpacity>

      <TouchableOpacity
        style={[styles.secondaryBtn, { borderColor: colors.line }]}
        onPress={() => {
          onClose();
          setTimeout(onOpenManualWallet, 80);
        }}
      >
        <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Adicionar conta manual</Text>
      </TouchableOpacity>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  list: { paddingBottom: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMeta: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  cardAmount: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  empty: { fontFamily: 'Inter_400Regular', fontSize: 13, textAlign: 'center', paddingVertical: 20, lineHeight: 19 },
  primaryBtn: {
    marginTop: 8,
    height: 48,
    borderRadius: v5Radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  secondaryBtn: {
    marginTop: 8,
    height: 42,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
});
