import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { ProtoRingChart } from '../../../../charts/ProtoRingChart';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import { hapticFeedback } from '../../../../theme/motion';
import { AnimatedSegmentedBar, CountUpText, PressableScale } from '../../../../theme/vitoMotion';
import type {
  BestCardTodayResponse,
  FinanceAccount,
  FinanceConnection,
  FinanceSubScreenKey,
  FinanceWealthSummary,
  FinancialSummary,
} from '../../types/finance';
import { getBankBrand, partitionBankAccounts } from '../../utils/bankBrands';
import {
  computeCreditCardStats,
  formatBRL,
  maskBRL,
  withHexAlpha,
} from '../../utils/financeHelpers';
import { cleanMerchantName, formatCardDisplayName } from '../../utils/transactionHygiene';
import { MerchantBrandIcon } from '../shared/MerchantBrandIcon';
import { FinanceWebhookCard } from '../subscreens/FinanceWebhookCard';

interface FinanceAccountsTabProps {
  totalBalance: number;
  summary: FinancialSummary;
  wealthSummary?: FinanceWealthSummary | null;
  accounts: FinanceAccount[];
  connections: FinanceConnection[];
  bestCard?: BestCardTodayResponse | null;
  isPrivacyHidden: boolean;
  onPressAddBank: () => void;
  onPressAddWallet: () => void;
  onOpenSubScreen: (key: FinanceSubScreenKey) => void;
  onSelectAccount: (acc: FinanceAccount) => void;
}

function formatReserveDuration(months: number): string {
  if (months <= 0) return 'Sem reserva mapeada ainda';
  if (months < 1) {
    const days = Math.max(1, Math.round(months * 30));
    return `Cobre cerca de ${days} ${days === 1 ? 'dia' : 'dias'} dos seus gastos · Meta: 6 meses`;
  }
  return `Cobre ${months.toFixed(1).replace('.', ',')} meses dos seus gastos · Meta: 6 meses`;
}

export const FinanceAccountsTab: React.FC<FinanceAccountsTabProps> = ({
  totalBalance,
  summary,
  wealthSummary,
  accounts,
  connections,
  bestCard,
  isPrivacyHidden,
  onPressAddBank,
  onPressAddWallet,
  onOpenSubScreen,
  onSelectAccount,
}) => {
  const { colors, isDark } = useTheme();
  const { bankAccounts } = partitionBankAccounts(accounts);
  const creditStats = computeCreditCardStats(accounts, summary);

  const bankPlusCash = wealthSummary
    ? (wealthSummary.bank_balance ?? 0) + (wealthSummary.cash_balance ?? 0)
    : totalBalance;
  const investmentsTotal = wealthSummary?.investments_total ?? 0;
  const assetsTotal = Math.max(0, bankPlusCash + investmentsTotal);
  const debtTotal = wealthSummary?.liabilities_total ?? creditStats.totalBill;
  const netWorth = wealthSummary ? wealthSummary.net_worth : bankPlusCash - debtTotal;
  const reserveMonths = wealthSummary?.emergency_fund_months ?? 0;
  const reserveProgress = Math.max(0, Math.min(1, reserveMonths / 6));

  const ringColor =
    creditStats.usedPercent >= 85
      ? colors.red
      : creditStats.usedPercent >= 60
        ? colors.orange
        : colors.acc;

  return (
    <View style={styles.root}>
      {/* Card 1: Saldo real explicado para leigos */}
      <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <TouchableOpacity
          style={styles.cardHeader}
          onPress={() => {
            hapticFeedback.light();
            onOpenSubScreen('wealth');
          }}
          activeOpacity={0.78}
        >
          <View style={styles.titleLeft}>
            <View style={[styles.iconBox, { backgroundColor: withHexAlpha(colors.acc, 0.14) }]}>
              <ProtoUiIcon name="account-balance" size={18} color={colors.acc} />
            </View>
            <View>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Seu saldo real</Text>
              <Text style={[styles.cardSub, { color: colors.muted }]}>
                O que você tem − o que você deve
              </Text>
            </View>
          </View>
          <View style={styles.linkRow}>
            <Text style={[styles.linkText, { color: colors.muted }]}>Detalhes</Text>
            <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
          </View>
        </TouchableOpacity>

        <CountUpText
          value={netWorth}
          decimals={2}
          prefix="R$ "
          signed={netWorth < 0}
          privacyHidden={isPrivacyHidden}
          maskedText="R$ •••••"
          style={[styles.bigAmount, tabularNumbers, { color: colors.ink }]}
        />

        {(assetsTotal > 0 || debtTotal > 0) && (
          <AnimatedSegmentedBar
            style={styles.compBar}
            height={8}
            borderRadius={4}
            segmentRadius={4}
            gap={3}
            segments={[
              { key: 'assets', flex: Math.max(1, assetsTotal), color: colors.acc },
              ...(debtTotal > 0 ? [{ key: 'debt', flex: debtTotal, color: colors.red }] : []),
            ]}
          />
        )}

        <View style={styles.kpiGrid}>
          <View style={[styles.kpiBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}>
            <Text style={[styles.kpiLabel, { color: colors.muted }]}>Em contas</Text>
            <Text style={[styles.kpiValue, tabularNumbers, { color: colors.ink }]}>
              {maskBRL(isPrivacyHidden, formatBRL(bankPlusCash, 0))}
            </Text>
          </View>
          <View style={[styles.kpiBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}>
            <Text style={[styles.kpiLabel, { color: colors.muted }]}>Guardado</Text>
            <Text style={[styles.kpiValue, tabularNumbers, { color: colors.acc }]}>
              {maskBRL(isPrivacyHidden, formatBRL(investmentsTotal, 0))}
            </Text>
          </View>
          <View style={[styles.kpiBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}>
            <Text style={[styles.kpiLabel, { color: colors.muted }]}>O que deve</Text>
            <Text style={[styles.kpiValue, tabularNumbers, { color: debtTotal > 0 ? colors.red : colors.muted }]}>
              {maskBRL(isPrivacyHidden, formatBRL(debtTotal, 0))}
            </Text>
          </View>
        </View>

        <View style={[styles.reserveBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}>
          <View style={styles.reserveHead}>
            <Text style={[styles.reserveTitle, { color: colors.ink }]}>Reserva de segurança</Text>
            <Text style={[styles.reservePct, { color: colors.acc }]}>
              {isPrivacyHidden ? '••%' : `${Math.round(reserveProgress * 100)}%`}
            </Text>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: withHexAlpha(colors.ink, 0.08) }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(reserveProgress * 100)}%`, backgroundColor: colors.acc },
              ]}
            />
          </View>
          <Text style={[styles.reserveDesc, { color: colors.muted }]}>
            {isPrivacyHidden ? 'Reserva ocultada no modo privado' : formatReserveDuration(reserveMonths)}
          </Text>
        </View>
      </View>

      {/* Card 2: Bancos e carteiras */}
      <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.sectionTitle, { color: colors.ink }]}>
            Bancos e carteiras ({bankAccounts.length})
          </Text>
          <TouchableOpacity onPress={() => onOpenSubScreen('conn')}>
            <Text style={[styles.linkAccent, { color: colors.acc }]}>Gerenciar</Text>
          </TouchableOpacity>
        </View>

        {bankAccounts.length === 0 ? (
          <Text style={[styles.emptyHint, { color: colors.muted }]}>
            Nenhuma conta bancária conectada ainda.
          </Text>
        ) : (
          bankAccounts.map((acc, idx) => {
            const brand = getBankBrand(acc.institution_name);
            const conn = connections.find(
              (c) => c.id === acc.connection_id || c.institution_name === acc.institution_name
            );
            const outdated = Boolean(conn && conn.status !== 'UPDATED');
            return (
              <TouchableOpacity
                key={acc.id || `bacc_${idx}`}
                style={[
                  styles.listRow,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                ]}
                onPress={() => (outdated ? onOpenSubScreen('conn') : onSelectAccount(acc))}
                activeOpacity={0.75}
              >
                <MerchantBrandIcon name={cleanMerchantName(acc.name || brand.name)} size={34} />
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                    {cleanMerchantName(acc.name || brand.name)}
                  </Text>
                  <Text style={[styles.rowSub, { color: outdated ? colors.orange : colors.muted }]}>
                    {outdated ? 'Precisa reconectar' : acc.source === 'MANUAL' ? 'Carteira manual' : 'Atualizada'}
                  </Text>
                </View>
                <Text style={[styles.rowVal, tabularNumbers, { color: colors.ink }]}>
                  {maskBRL(isPrivacyHidden, formatBRL(acc.balance))}
                </Text>
              </TouchableOpacity>
            );
          })
        )}

        <View style={styles.ctaRow}>
          <PressableScale
            containerStyle={styles.flexBtn}
            style={[styles.primaryCta, { backgroundColor: colors.ink }]}
            onPress={onPressAddBank}
          >
            <ProtoUiIcon name="add" size={16} color={colors.bg} />
            <Text style={[styles.primaryCtaText, { color: colors.bg }]}>Adicionar banco</Text>
          </PressableScale>
          <PressableScale containerStyle={styles.flexBtn} onPress={onPressAddWallet}>
            <View style={[styles.secondaryCta, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <Text style={[styles.secondaryCtaText, { color: colors.ink }]}>+ Carteira</Text>
            </View>
          </PressableScale>
        </View>
      </View>

      {/* Card 3: Cartões de crédito */}
      <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <TouchableOpacity
          style={styles.cardHeader}
          onPress={() => {
            hapticFeedback.light();
            onOpenSubScreen('card');
          }}
          activeOpacity={0.8}
        >
          <View style={styles.titleLeft}>
            <View style={[styles.iconBox, { backgroundColor: withHexAlpha(colors.blue, 0.14) }]}>
              <ProtoUiIcon name="credit-card" size={18} color={colors.blue} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.ink }]}>
              Cartões{creditStats.creditAccounts.length > 0 ? ` · ${creditStats.creditAccounts.length}` : ''}
            </Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
        </TouchableOpacity>

        {bestCard && (
          <View style={[styles.bestBadge, { backgroundColor: withHexAlpha(colors.acc, 0.14) }]}>
            <Text style={[styles.bestBadgeText, { color: colors.acc }]}>
              Melhor cartão hoje: {formatCardDisplayName({ institution_name: bestCard.institution_name, name: bestCard.card_name })} ({bestCard.days_until_due}d p/ pagar)
            </Text>
          </View>
        )}

        <View style={styles.ringRow}>
          <ProtoRingChart
            pct={isPrivacyHidden ? 0 : creditStats.usedPercent}
            size={68}
            strokeWidth={7}
            color={ringColor}
            label={isPrivacyHidden ? '••%' : `${creditStats.usedPercent}%`}
            animateLabel={!isPrivacyHidden}
            isDark={isDark}
          />
          <View style={styles.rowBody}>
            <Text style={[styles.rowSub, { color: colors.muted }]}>Fatura atual</Text>
            <Text style={[styles.ringVal, tabularNumbers, { color: colors.ink }]}>
              {maskBRL(isPrivacyHidden, formatBRL(creditStats.totalBill))}
            </Text>
            <Text style={[styles.rowSub, { color: colors.acc }]}>
              {isPrivacyHidden
                ? 'Limite disponível oculto'
                : `${formatBRL(creditStats.totalAvailable, 0)} disponíveis`}
            </Text>
          </View>
        </View>

        {creditStats.creditAccounts.map((card, idx) => {
          const siblingBank = bankAccounts.find((b) => b.connection_id && b.connection_id === card.connection_id);
          const resolvedInst =
            !card.institution_name || /^meu\s*pluggy$/i.test(card.institution_name.trim())
              ? siblingBank?.name || siblingBank?.institution_name || card.institution_name
              : card.institution_name;
          return (
            <View
              key={card.id || `cc_${idx}`}
              style={[
                styles.listRow,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
              ]}
            >
              <MerchantBrandIcon name={cleanMerchantName(resolvedInst || card.name)} size={30} />
              <View style={styles.rowBody}>
                <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                  {formatCardDisplayName({ ...card, institution_name: resolvedInst })}
                </Text>
              </View>
              <Text style={[styles.rowVal, tabularNumbers, { color: colors.ink }]}>
                {maskBRL(isPrivacyHidden, formatBRL(Math.abs(card.balance), 0))}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Card 4: Atualização automática (Webhook Pluggy & Tempo Real) */}
      <FinanceWebhookCard />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { gap: 14 },
  card: { padding: 16, gap: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: v5Radii.card },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBox: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: 'Inter_500Medium', fontSize: 16 },
  cardSub: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  sectionTitle: { fontFamily: 'Inter_500Medium', fontSize: 15.5 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  linkText: { fontFamily: 'Inter_400Regular', fontSize: 12.5 },
  linkAccent: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  bigAmount: { fontFamily: 'Inter_500Medium', fontSize: 30, letterSpacing: -0.9 },
  compBar: { marginTop: 2 },
  kpiGrid: { flexDirection: 'row', gap: 8 },
  kpiBox: { flex: 1, padding: 10, borderRadius: 14, gap: 3 },
  kpiLabel: { fontFamily: 'Inter_400Regular', fontSize: 11.5 },
  kpiValue: { fontFamily: 'Inter_500Medium', fontSize: 14 },
  reserveBox: { padding: 12, borderRadius: 14, gap: 7 },
  reserveHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reserveTitle: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  reservePct: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  progressTrack: { height: 6, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  reserveDesc: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 16 },
  emptyHint: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  bankDot: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: 'Inter_500Medium', fontSize: 14 },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  rowVal: { fontFamily: 'Inter_500Medium', fontSize: 14.5 },
  ctaRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  flexBtn: { flex: 1 },
  primaryCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderRadius: 999 },
  primaryCtaText: { fontFamily: 'Inter_500Medium', fontSize: 13.5 },
  secondaryCta: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  secondaryCtaText: { fontFamily: 'Inter_500Medium', fontSize: 13.5 },
  bestBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  bestBadgeText: { fontFamily: 'Inter_500Medium', fontSize: 11.5 },
  ringRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ringVal: { fontFamily: 'Inter_500Medium', fontSize: 22, letterSpacing: -0.6 },
});
