import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { VitoMascot } from '../../../../components/common/VitoMascot';
import { VitoMorphLoading, VitoOrgControl, VitoSplitButton } from '../../../../components/ui';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import type { FinanceAccount, FinanceConnection, FinanceTransaction, FinancialSummary } from '../../types/finance';
import { RecurringBillsHubCard } from '../overview/RecurringBillsHubCard';
import { FinanceGoalsProjection } from './FinanceGoalsProjection';
import { financeLensTabsStyles as styles } from './FinanceLensTabs.styles';
import type { RecurringBillItem } from '../../../../services/recurringBillsApi';
import { cleanMerchantName, translateCategoryPtBr } from '../../utils/transactionHygiene';

const MONTHS_PT = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function fmtMoney(value: number, hidden: boolean): string {
  if (hidden) return 'R$ ••••';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

interface FlatRowProps {
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  leading?: React.ReactNode;
  onPress?: () => void;
}

const FlatRow: React.FC<FlatRowProps> = ({ title, subtitle, trailing, leading, onPress }) => {
  const { colors } = useTheme();
  const body = (
    <View style={[styles.row, { borderBottomColor: colors.hairline }]}>
      {leading ? <View style={styles.rowLeading}>{leading}</View> : null}
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: colors.muted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? <View style={styles.rowTrailing}>{trailing}</View> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}>
      {body}
    </Pressable>
  );
};

export const FinanceCardsTab: React.FC<{
  accounts: FinanceAccount[];
  recurringItems: RecurringBillItem[];
  recurringTotalCents: number;
  isPrivacyHidden: boolean;
  onOpenBanksSheet: () => void;
  onSelectCard?: (card: FinanceAccount) => void;
  onAddRecurring: () => void;
  onConfirmRecurring: (id: string) => void;
  onDismissRecurring: (id: string) => void;
}> = ({
  accounts,
  recurringItems,
  recurringTotalCents,
  isPrivacyHidden,
  onOpenBanksSheet,
  onSelectCard,
  onAddRecurring,
  onConfirmRecurring,
  onDismissRecurring,
}) => {
  const { colors } = useTheme();
  const cards = useMemo(() => accounts.filter((a) => a.account_type === 'CREDIT'), [accounts]);
  const primaryCard = cards[0];
  const secondaryCards = cards.slice(1);
  const primaryBalance = primaryCard ? Math.abs(primaryCard.balance || 0) : 0;
  const primaryLimit = primaryCard?.credit_limit ?? 0;
  const primaryPct = primaryLimit > 0 ? Math.round((primaryBalance / primaryLimit) * 100) : null;
  const primaryLast4 = primaryCard
    ? (primaryCard.pluggy_account_id || primaryCard.id).replace(/\D/g, '').slice(-4) ||
      primaryCard.id.slice(-4)
    : '';
  const closingText = primaryCard?.closing_day
    ? ` · Fecha dia ${primaryCard.closing_day}`
    : '';

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.muted }]}>Cartões conectados (só leitura)</Text>
      {!primaryCard ? (
        <Text style={[styles.emptyText, { color: colors.muted }]}>Nenhum cartão de crédito conectado ainda.</Text>
      ) : (
        <View>
          <Pressable
            onPress={() => (onSelectCard ? onSelectCard(primaryCard) : onOpenBanksSheet())}
            accessibilityRole="button"
            accessibilityLabel={primaryCard.name}
            style={[
              styles.cardHero,
              {
                backgroundColor: colors.surfaceContainerLow,
                borderColor: colors.line,
              },
            ]}
          >
            <View style={styles.cardHeroHeader}>
              <View style={styles.flexOne}>
                <Text style={[styles.cardHeroBank, { color: colors.muted }]} numberOfLines={1}>
                  {primaryCard.institution_name || 'Cartão de crédito'}
                </Text>
                <Text style={[styles.cardHeroTitle, { color: colors.ink }]} numberOfLines={1}>
                  {primaryCard.name}
                </Text>
              </View>
              <VitoMascot size={36} state="idle" />
            </View>

            <View style={styles.cardHeroBillBlock}>
              <Text style={[styles.cardHeroLabel, { color: colors.muted }]}>
                {`Fatura atual${closingText}`}
              </Text>
              <Text style={[styles.cardHeroValue, tabularNumbers, { color: colors.ink }]}>
                {fmtMoney(primaryBalance, isPrivacyHidden)}
              </Text>
            </View>

            {primaryPct !== null ? (
              <View style={[styles.cardHeroTrack, { backgroundColor: colors.surfaceContainerHighest }]}>
                <View
                  style={[
                    styles.cardHeroFill,
                    {
                      width: `${Math.min(100, Math.max(0, primaryPct))}%`,
                      backgroundColor: primaryPct >= 85 ? colors.red : colors.ink,
                    },
                  ]}
                />
              </View>
            ) : null}

            <View style={styles.cardHeroFooter}>
              <Text style={[styles.cardHeroFooterText, tabularNumbers, { color: colors.muted }]}>
                {primaryPct !== null
                  ? `•••• ${primaryLast4} · ${primaryPct}% do limite`
                  : `•••• ${primaryLast4}`}
              </Text>
            </View>
          </Pressable>

          {secondaryCards.map((card) => (
            <FlatRow
              key={card.id}
              title={card.name}
              subtitle={card.institution_name || 'Cartão de crédito'}
              leading={<ProtoUiIcon name="credit-card" size={20} color={colors.muted} />}
              onPress={() => (onSelectCard ? onSelectCard(card) : onOpenBanksSheet())}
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
  const [query, setQuery] = useState('');
  const [monthOffset, setMonthOffset] = useState(0);

  const activeMonth = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + monthOffset);
    return { label: `${MONTHS_PT[d.getMonth()]} ${d.getFullYear()}`, prefix: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` };
  }, [monthOffset]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (monthOffset !== 0 && tx.occurred_at && !tx.occurred_at.startsWith(activeMonth.prefix)) return false;
      const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
      if ((filter === 'in' && !isIncome) || (filter === 'out' && isIncome)) return false;
      if (!q) return true;
      return cleanMerchantName(tx.clean_merchant_name || tx.description).toLowerCase().includes(q)
        || translateCategoryPtBr(tx.category).toLowerCase().includes(q);
    }).slice(0, 60);
  }, [transactions, filter, query, monthOffset, activeMonth.prefix]);

  return (
    <View style={styles.section}>
      <View style={styles.monthNavRow}>
        <Pressable onPress={() => setMonthOffset((v) => v - 1)} accessibilityRole="button" accessibilityLabel="Mês anterior" style={styles.monthNavBtn}>
          <Text style={[styles.monthNavArrow, { color: colors.ink }]}>←</Text>
        </Pressable>
        <Text style={[styles.monthNavLabel, { color: colors.ink }]}>{activeMonth.label}</Text>
        <Pressable onPress={() => setMonthOffset((v) => Math.min(0, v + 1))} accessibilityRole="button" accessibilityLabel="Próximo mês" style={styles.monthNavBtn}>
          <Text style={[styles.monthNavArrow, { color: monthOffset === 0 ? colors.muted : colors.ink }]}>→</Text>
        </Pressable>
      </View>

      <TextInput
        value={query} onChangeText={setQuery} placeholder="Buscar por loja ou categoria..." placeholderTextColor={colors.muted}
        style={[styles.searchInput, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow }]}
      />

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
      <View>
        {filtered.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>Nenhum lançamento neste filtro.</Text>
        ) : (
          filtered.map((tx) => {
            const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
            const label = cleanMerchantName(tx.clean_merchant_name || tx.description);
            const subtitle = [translateCategoryPtBr(tx.category), tx.occurred_at?.slice(0, 10) || '']
              .filter(Boolean)
              .join(' · ');
            return (
              <FlatRow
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
        style={styles.flatLinkBtn}
      >
        <Text style={[styles.flatLinkText, { color: colors.ink }]}>
          Abrir extrato completo e filtros
        </Text>
        <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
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
  const budgets = useMemo(() => {
    const raw = summary.budgets || [];
    const seen = new Map<string, (typeof raw)[number]>();
    for (const item of raw) {
      const key = (item.title || '').trim().toLowerCase();
      if (!key) continue;
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, item);
        continue;
      }
      const existingLimit = existing.effective_limit || existing.target_amount || 0;
      const itemLimit = item.effective_limit || item.target_amount || 0;
      const existingSpent = existing.used_amount || 0;
      const itemSpent = item.used_amount || 0;
      if (itemLimit > existingLimit || (itemLimit === existingLimit && itemSpent > existingSpent)) {
        seen.set(key, item);
      }
    }
    return Array.from(seen.values());
  }, [summary.budgets]);

  return (
    <View style={styles.section}>
      <FinanceGoalsProjection summary={summary} isPrivacyHidden={isPrivacyHidden} />

      <Text style={[styles.sectionTitle, { color: colors.muted }]}>Orçamentos e metas</Text>
      <View>
        {budgets.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhum limite configurado ainda. Crie seu primeiro orçamento por categoria.
          </Text>
        ) : (
          budgets.map((b, idx) => {
            const spent = b.used_amount || 0;
            const limit = b.effective_limit || b.target_amount || 0;
            const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
            const barWidth = Math.min(100, Math.max(0, pct));
            const toneColor = pct >= 100 ? colors.red : pct >= 80 ? colors.fin : colors.acc;
            return (
              <View
                key={`${b.title}-${idx}`}
                style={[styles.goalRow, { borderBottomColor: colors.hairline }]}
              >
                <View style={styles.goalHead}>
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                      {b.title}
                    </Text>
                    <Text style={[styles.rowSubtitle, tabularNumbers, { color: colors.muted }]}>
                      {fmtMoney(spent, isPrivacyHidden)} de {fmtMoney(limit, isPrivacyHidden)}
                    </Text>
                  </View>
                  <Text style={[styles.money, tabularNumbers, { color: toneColor }]}>{pct}%</Text>
                </View>
                <View style={[styles.progressTrack, { backgroundColor: colors.surfaceContainerHighest }]}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${barWidth}%`, backgroundColor: toneColor },
                    ]}
                  />
                </View>
              </View>
            );
          })
        )}
      </View>
      <View style={styles.rowBtns}>
        <Pressable
          onPress={onOpenNewLimit}
          accessibilityRole="button"
          style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
        >
          <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Novo orçamento</Text>
        </Pressable>
        <Pressable
          onPress={onOpenCanIBuy}
          accessibilityRole="button"
          style={[styles.secondaryBtn, styles.flexBtn, { borderColor: colors.line }]}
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
  isSyncing?: boolean;
  onConnectBank: () => void;
  onOpenBanksSheet: () => void;
  onRefresh: () => void;
}> = ({ connections, accounts, isPrivacyHidden, isSyncing, onConnectBank, onOpenBanksSheet, onRefresh }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      {isSyncing ? (
        <View style={styles.syncWrap}>
          <VitoMorphLoading size={36} label="Sincronizando bancos..." />
        </View>
      ) : null}
      <View style={[styles.sourceNote, { borderTopColor: colors.hairline, borderBottomColor: colors.hairline }]}>
        <ProtoUiIcon name="verified-user" size={20} color={colors.acc} />
        <View style={styles.flexOne}>
          <Text style={[styles.sourceTitle, { color: colors.ink }]}>Pluggy · Open Finance</Text>
          <Text style={[styles.sourceSub, { color: colors.muted }]}>
            Só leitura · O Vito apenas lê seus dados bancários. Metas, categorias e revisões ficam na camada do app.
          </Text>
        </View>
      </View>
      <View>
        {accounts.map((acc) => (
          <FlatRow
            key={acc.id}
            title={acc.name}
            subtitle={`${acc.institution_name || 'Banco'} · ${acc.account_type === 'CREDIT' ? 'Cartão' : 'Conta'}`}
            leading={<ProtoUiIcon name="account-balance" size={20} color={colors.muted} />}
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
