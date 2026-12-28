import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VitoListRow, VitoOrgControl, VitoSplitButton } from '../../../../components/ui';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import type { FinanceAccount, FinanceConnection, FinanceTransaction, FinancialSummary } from '../../types/finance';
import { RecurringBillsHubCard } from '../overview/RecurringBillsHubCard';
import type { RecurringBillItem } from '../../../../services/recurringBillsApi';

function fmtMoney(value: number, hidden: boolean): string {
  if (hidden) return 'R$ ••••';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const FinanceCardsTab: React.FC<{
  accounts: FinanceAccount[];
  recurringItems: RecurringBillItem[];
  recurringTotalCents: number;
  isPrivacyHidden: boolean;
  onOpenBanksSheet: () => void;
  onAddRecurring: () => void;
  onConfirmRecurring: (id: string) => void;
  onDismissRecurring: (id: string) => void;
}> = ({
  accounts,
  recurringItems,
  recurringTotalCents,
  isPrivacyHidden,
  onOpenBanksSheet,
  onAddRecurring,
  onConfirmRecurring,
  onDismissRecurring,
}) => {
  const { colors } = useTheme();
  const cards = useMemo(() => accounts.filter((a) => a.account_type === 'CREDIT'), [accounts]);

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.muted }]}>Cartões conectados (só leitura)</Text>
      {cards.length === 0 ? (
        <Text style={[styles.emptyText, { color: colors.muted }]}>Nenhum cartão de crédito conectado ainda.</Text>
      ) : (
        <View style={[styles.flatList, { borderTopColor: colors.line }]}>
          {cards.map((card) => (
            <VitoListRow
              key={card.id}
              title={card.name}
              subtitle={card.institution_name || 'Cartão de crédito'}
              onPress={onOpenBanksSheet}
              trailing={
                <Text style={[styles.money, tabularNumbers, { color: colors.ink }]}>
                  {fmtMoney(Math.abs(card.balance || 0), isPrivacyHidden)}
                </Text>
              }
            />
          ))}
        </View>
      )}
      <RecurringBillsHubCard
        items={recurringItems}
        monthlyTotalCents={recurringTotalCents}
        isPrivacyHidden={isPrivacyHidden}
        onAddPress={onAddRecurring}
        onConfirm={onConfirmRecurring}
        onDismiss={onDismissRecurring}
      />
    </View>
  );
};

export const FinanceStatementTab: React.FC<{
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onSelectTransaction: (tx: FinanceTransaction) => void;
  onOpenFullStatement: () => void;
}> = ({ transactions, isPrivacyHidden, onSelectTransaction, onOpenFullStatement }) => {
  const { colors } = useTheme();
  const [filter, setFilter] = useState<'all' | 'in' | 'out'>('all');

  const filtered = useMemo(() => {
    return transactions.filter((tx) => {
      const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
      if (filter === 'in') return isIncome;
      if (filter === 'out') return !isIncome;
      return true;
    }).slice(0, 40);
  }, [transactions, filter]);

  return (
    <View style={styles.section}>
      <VitoOrgControl
        variant="segmented"
        value={filter}
        onChange={setFilter}
        options={[
          { key: 'all', label: 'Tudo' },
          { key: 'in', label: 'Entradas' },
          { key: 'out', label: 'Saídas' },
        ]}
      />
      <View style={[styles.flatList, { borderTopColor: colors.line }]}>
        {filtered.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>Nenhum lançamento neste filtro.</Text>
        ) : (
          filtered.map((tx) => {
            const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
            const label = tx.clean_merchant_name || tx.description || 'Lançamento';
            const subtitle = [tx.category || 'Outros', tx.occurred_at?.slice(0, 10) || '']
              .filter(Boolean)
              .join(' · ');
            return (
              <VitoListRow
                key={tx.id}
                title={label}
                subtitle={subtitle}
                onPress={() => onSelectTransaction(tx)}
                trailing={
                  <Text
                    style={[
                      styles.money,
                      tabularNumbers,
                      { color: isIncome ? colors.acc : colors.ink },
                    ]}
                  >
                    {fmtMoney(Math.abs(tx.amount || 0), isPrivacyHidden)}
                  </Text>
                }
              />
            );
          })
        )}
      </View>
      <Pressable
        onPress={onOpenFullStatement}
        accessibilityRole="button"
        style={[styles.secondaryBtn, { backgroundColor: colors.surfaceContainer }]}
      >
        <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Abrir extrato completo e filtros</Text>
      </Pressable>
    </View>
  );
};

export const FinanceGoalsTab: React.FC<{
  summary: FinancialSummary;
  isPrivacyHidden: boolean;
  onOpenNewLimit: () => void;
  onOpenCanIBuy: () => void;
}> = ({ summary, isPrivacyHidden, onOpenNewLimit, onOpenCanIBuy }) => {
  const { colors } = useTheme();
  const budgets = summary.budgets || [];

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.muted }]}>Orçamentos e metas</Text>
      <View style={[styles.flatList, { borderTopColor: colors.line }]}>
        {budgets.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhum limite configurado ainda. Crie seu primeiro orçamento por categoria.
          </Text>
        ) : (
          budgets.map((b, idx) => {
            const spent = b.used_amount || 0;
            const limit = b.effective_limit || b.target_amount || 0;
            const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
            const color = pct >= 100 ? colors.error : pct >= 80 ? colors.warning : colors.acc;
            return (
              <VitoListRow
                key={`${b.title}-${idx}`}
                title={b.title}
                subtitle={`${fmtMoney(spent, isPrivacyHidden)} de ${fmtMoney(limit, isPrivacyHidden)}`}
                trailing={<Text style={[styles.money, tabularNumbers, { color }]}>{pct}%</Text>}
              />
            );
          })
        )}
      </View>
      <View style={styles.rowBtns}>
        <Pressable
          onPress={onOpenNewLimit}
          accessibilityRole="button"
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
        >
          <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>Novo orçamento</Text>
        </Pressable>
        <Pressable
          onPress={onOpenCanIBuy}
          accessibilityRole="button"
          style={[styles.secondaryBtn, styles.flexBtn, { backgroundColor: colors.surfaceContainer }]}
        >
          <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Simular compra</Text>
        </Pressable>
      </View>
    </View>
  );
};

export const FinanceBanksTab: React.FC<{
  connections: FinanceConnection[];
  accounts: FinanceAccount[];
  isPrivacyHidden: boolean;
  onConnectBank: () => void;
  onOpenBanksSheet: () => void;
  onRefresh: () => void;
}> = ({ connections, accounts, isPrivacyHidden, onConnectBank, onOpenBanksSheet, onRefresh }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <View style={[styles.banner, { backgroundColor: colors.surfaceContainer }]}>
        <Text style={[styles.bannerTitle, { color: colors.ink }]}>Pluggy · Open Finance (Só leitura)</Text>
        <Text style={[styles.bannerSub, { color: colors.muted }]}>
          O Vito apenas lê seus dados bancários. Metas, categorias e revisões ficam na camada do app.
        </Text>
      </View>
      <View style={[styles.flatList, { borderTopColor: colors.line }]}>
        {accounts.map((acc) => (
          <VitoListRow
            key={acc.id}
            title={acc.name}
            subtitle={`${acc.institution_name || 'Banco'} · ${acc.account_type === 'CREDIT' ? 'Cartão' : 'Conta'}`}
            onPress={onOpenBanksSheet}
            trailing={
              <Text style={[styles.money, tabularNumbers, { color: colors.ink }]}>
                {fmtMoney(Math.abs(acc.balance || 0), isPrivacyHidden)}
              </Text>
            }
          />
        ))}
        {connections.length === 0 && accounts.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>Nenhum banco conectado ainda.</Text>
        ) : null}
      </View>
      <VitoSplitButton
        label="Conectar banco"
        onPress={onConnectBank}
        onPressMenu={onRefresh}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  section: { gap: 14 },
  sectionTitle: { fontSize: 13, fontWeight: '500' },
  flatList: { borderTopWidth: StyleSheet.hairlineWidth },
  emptyText: { fontSize: 13.5, lineHeight: 19, paddingVertical: 14 },
  money: { fontSize: 14.5, fontWeight: '600' },
  rowBtns: { flexDirection: 'row', gap: 10 },
  flexBtn: { flex: 1 },
  primaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnText: { fontSize: 14, fontWeight: '600' },
  secondaryBtn: {
    minHeight: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '500' },
  banner: { padding: 14, borderRadius: 16, gap: 4 },
  bannerTitle: { fontSize: 14, fontWeight: '600' },
  bannerSub: { fontSize: 12.5, lineHeight: 18 },
});
