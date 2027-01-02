import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VitoEmptyState } from '../../../../components/ui';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import type { RecurringBillItem } from '../../../../services/recurringBillsApi';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { FinanceAccount, SubscriptionItem } from '../../types/finance';
import { cleanMerchantName } from '../../utils/transactionHygiene';
import {
  fmtMoneyNum,
  getCardLast4,
  normalizeFinText,
} from '../../utils/financeProtoFormat';
import {
  FinancePluggyBanner,
  type FinanceStatusPill,
} from './FinanceProtoPrimitives';
import { LiveCardsDeck } from './LiveCardsDeck';
import { TransactionSemanticBadge } from '../shared/FinanceSemanticIcons';

export interface LensSubscriptionRow {
  id: string;
  name: string;
  category?: string;
  amount: number;
  renewsLabel: string;
  frequencyLabel: string;
  remindBefore: boolean;
  cardLabel: string;
}

export interface FinanceCardsTabProps {
  accounts: FinanceAccount[];
  subscriptions: SubscriptionItem[];
  recurringItems: RecurringBillItem[];
  reminderOverrides: Record<string, boolean>;
  syncLabel: string;
  isSyncing: boolean;
  isPrivacyHidden: boolean;
  onRefresh: () => void;
  onSelectCard: (card: FinanceAccount) => void;
  onSelectSubscription: (sub: LensSubscriptionRow) => void;
  onConnectBank: () => void;
}

function formatNextChargeLabel(lastChargedAt?: string, frequency?: string, dueDay?: number): string {
  if (lastChargedAt) {
    const d = new Date(lastChargedAt);
    if (!Number.isNaN(d.getTime())) {
      const next = new Date(d.getFullYear(), d.getMonth() + (frequency === 'yearly' ? 12 : 1), d.getDate());
      const dd = String(next.getDate()).padStart(2, '0');
      const mm = String(next.getMonth() + 1).padStart(2, '0');
      return `${dd}/${mm}`;
    }
  }
  if (dueDay && dueDay > 0) {
    return `dia ${String(dueDay).padStart(2, '0')}`;
  }
  return 'mensal';
}

export const FinanceCardsTab: React.FC<FinanceCardsTabProps> = ({
  accounts,
  subscriptions,
  recurringItems,
  reminderOverrides,
  syncLabel,
  isSyncing,
  isPrivacyHidden,
  onRefresh,
  onSelectCard,
  onSelectSubscription,
  onConnectBank,
}) => {
  const { colors, isDark } = useTheme();
  const cards = useMemo(() => accounts.filter((a) => a.account_type === 'CREDIT'), [accounts]);
  const primaryCard = cards[0];
  const primaryCardLabel = primaryCard
    ? `${primaryCard.name} · •••• ${getCardLast4(primaryCard)}`
    : 'Cartão conectado';

  const mergedSubs = useMemo<LensSubscriptionRow[]>(() => {
    const seen = new Set<string>();
    const list: LensSubscriptionRow[] = [];

    for (const s of subscriptions) {
      const cleanName = cleanMerchantName(s.merchant_name || s.name || 'Assinatura');
      const key = normalizeFinText(cleanName);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const id = s.id || `sub_${key}`;
      list.push({
        id,
        name: cleanName,
        category: s.category,
        amount: Math.abs(s.amount || 0),
        renewsLabel: formatNextChargeLabel(s.last_charged_at, s.frequency),
        frequencyLabel: s.frequency ? `${s.frequency} via Pluggy` : 'Detectada nos lançamentos',
        remindBefore: reminderOverrides[id] ?? true,
        cardLabel: primaryCardLabel,
      });
    }

    for (const r of recurringItems) {
      if (r.status !== 'active') continue;
      const cleanName = cleanMerchantName(r.name || 'Conta fixa');
      const key = normalizeFinText(cleanName);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const id = r.id || `rec_${key}`;
      list.push({
        id,
        name: cleanName,
        category: r.kind === 'telecom' ? 'Internet e celular' : r.kind === 'utility' ? 'Moradia' : undefined,
        amount: Math.abs((r.expected_amount_cents || 0) / 100),
        renewsLabel: formatNextChargeLabel(undefined, 'monthly', r.due_day),
        frequencyLabel: 'Detectada nos lançamentos',
        remindBefore: reminderOverrides[id] ?? true,
        cardLabel: primaryCardLabel,
      });
    }

    return list;
  }, [subscriptions, recurringItems, reminderOverrides, primaryCardLabel]);

  const subsTotal = useMemo(() => mergedSubs.reduce((sum, s) => sum + s.amount, 0), [mergedSubs]);
  const nextSubRenewal = mergedSubs[0]?.renewsLabel;

  return (
    <View style={styles.section}>
      {accounts.length > 0 ? (
        <FinancePluggyBanner syncText={syncLabel} isSyncing={isSyncing} onSync={onRefresh} />
      ) : null}

      {cards.length > 0 ? (
        <LiveCardsDeck
          cards={cards}
          isPrivacyHidden={isPrivacyHidden}
          onSelectCard={onSelectCard}
        />
      ) : (
        <VitoEmptyState
          title="Nenhum cartão conectado"
          subtitle="Conecte sua conta bancária e seus cartões aparecem aqui automaticamente."
          actionLabel="Conectar banco"
          onAction={onConnectBank}
        />
      )}

      <View style={styles.sectionHead}>
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>Assinaturas</Text>
        <Text style={[styles.sectionTotal, tabularNumbers, { color: colors.ink }]}>
          {`${fmtMoneyNum(subsTotal, isPrivacyHidden)}/mês`}
        </Text>
      </View>

      {mergedSubs.length === 0 ? (
        <View style={[styles.emptyBox, { borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow }]}>
          <ProtoUiIcon name="repeat" size={22} color={colors.muted} />
          <View style={styles.flexOne}>
            <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nenhuma assinatura detectada</Text>
            <Text style={[styles.emptyDesc, { color: colors.muted }]}>
              Quando uma cobrança se repetir nos lançamentos, o Vito mostra aqui.
            </Text>
          </View>
        </View>
      ) : (
        <View>
          {mergedSubs.map((sub, idx) => (
            <Pressable
              key={sub.id}
              onPress={() => onSelectSubscription(sub)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: colors.hairline, opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <TransactionSemanticBadge
                merchant={sub.name}
                category={sub.category}
                isDark={isDark}
                index={idx}
                size={40}
                rounded
              />
              <View style={styles.flexOne}>
                <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                  {sub.name}
                </Text>
                <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>
                  {`Renova ${sub.renewsLabel}${sub.remindBefore ? ' · lembrete' : ''}`}
                </Text>
              </View>
              <Text style={[styles.rowMoney, tabularNumbers, { color: colors.ink }]}>
                {`${fmtMoneyNum(sub.amount, isPrivacyHidden)}/mês`}
              </Text>
              <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      )}

      <Text style={[styles.caption, { color: colors.muted }]}>
        {nextSubRenewal
          ? `Detectadas nos seus lançamentos · próxima renovação em ${nextSubRenewal}`
          : 'Detectadas nos seus lançamentos · atualização automática'}
      </Text>

      {cards.length > 0 ? (
        <Pressable
          onPress={onConnectBank}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.row,
            { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline, borderBottomColor: colors.hairline, opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <View style={[styles.tile, { backgroundColor: colors.tealBg }]}>
            <ProtoUiIcon name="account-balance" size={20} color={colors.teal} />
          </View>
          <View style={styles.flexOne}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>Conectar outro banco</Text>
            <Text style={[styles.rowSub, { color: colors.muted }]}>Cartões entram sozinhos</Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
};

// Mantém referência de tipo importado caso necessário em extensões futuras.
export type { FinanceStatusPill };

const styles = StyleSheet.create({
  section: { gap: 12 },
  flexOne: { flex: 1, minWidth: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: 11,
    paddingHorizontal: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tile: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 19, marginTop: 1 },
  rowMoney: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 2,
  },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  sectionTotal: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  emptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  emptyDesc: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, marginTop: 2 },
  caption: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 18, textAlign: 'center', marginTop: 2 },
});
