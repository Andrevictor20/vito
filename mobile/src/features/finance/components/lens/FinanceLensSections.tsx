import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../../../../components/glass';
import { v5Radii } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import type { FinanceTransaction } from '../../types/finance';
import { MerchantBrandIcon } from '../shared/MerchantBrandIcon';
import { formatBRL } from '../../utils/financeHelpers';
import { cleanMerchantName, translateCategoryPtBr } from '../../utils/transactionHygiene';

export interface LensAttentionItem {
  id: string;
  title: string;
  cta: string;
  onPress: () => void;
}

export const FinanceLensLoadingCard: React.FC = () => {
  const { colors } = useTheme();
  return (
    <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
      <ActivityIndicator size="small" color={colors.ink} />
      <Text style={[styles.subText, { color: colors.muted, marginTop: 8 }]}>
        Carregando finanças...
      </Text>
    </VitoGlassSurface>
  );
};

export const FinanceLensEmptyCard: React.FC<{ onConnect: () => void }> = ({ onConnect }) => {
  const { colors } = useTheme();
  return (
    <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
      <Text style={[styles.cardTitle, { color: colors.ink }]}>Conecte seus bancos</Text>
      <Text style={[styles.subText, { color: colors.muted, marginTop: 4 }]}>
        Sincronize via Pluggy BYOK para acompanhar saldo livre, faturas e alertas em tempo real.
      </Text>
      <TouchableOpacity
        style={[styles.connectBtn, { backgroundColor: colors.ink }]}
        onPress={onConnect}
      >
        <Text style={[styles.connectBtnText, { color: colors.bg }]}>Conectar banco</Text>
      </TouchableOpacity>
    </VitoGlassSurface>
  );
};

interface PulseBlockProps {
  freeBalance: number;
  bankTotal: number;
  billsTotal: number;
  dailyPace: number;
  flowRatio: number;
  paceColor: string;
  isPrivacyHidden: boolean;
}

export const FinanceLensPulseBlock: React.FC<PulseBlockProps> = ({
  freeBalance,
  bankTotal,
  billsTotal,
  dailyPace,
  flowRatio,
  paceColor,
  isPrivacyHidden,
}) => {
  const { colors } = useTheme();
  const displayFree = isPrivacyHidden ? 'R$ ••••,••' : formatBRL(freeBalance);
  return (
    <View style={styles.pulseBlock}>
      <Text style={[styles.pulseLabel, { color: colors.muted }]}>Saldo livre estimado</Text>
      <Text style={[styles.pulseValue, { color: colors.ink }]}>{displayFree}</Text>
      <Text style={[styles.pulseComp, { color: colors.muted }]}>
        {isPrivacyHidden
          ? 'Valores ocultos'
          : `Em conta ${formatBRL(bankTotal)} - Faturas ${formatBRL(billsTotal)}`}
      </Text>
      <View style={[styles.pacePill, { backgroundColor: colors.btn, borderColor: colors.line }]}>
        <View style={[styles.paceDot, { backgroundColor: paceColor }]} />
        <Text style={[styles.paceText, { color: colors.ink }]}>
          {isPrivacyHidden ? 'Ritmo diário protegido' : `Ritmo de ${formatBRL(dailyPace)}/dia`}
        </Text>
      </View>
      <View style={[styles.progressTrack, { backgroundColor: colors.btn }]}>
        <View
          style={[
            styles.progressFill,
            { width: `${Math.max(6, Math.round(flowRatio * 100))}%`, backgroundColor: paceColor },
          ]}
        />
      </View>
    </View>
  );
};

export const FinanceLensAttentionList: React.FC<{ items: LensAttentionItem[] }> = ({ items }) => {
  const { colors } = useTheme();
  if (items.length === 0) return null;
  return (
    <View style={styles.sectionGap}>
      {items.map((item) => (
        <VitoGlassSurface
          key={item.id}
          variant="card"
          borderRadius={v5Radii.card}
          style={styles.attentionRow}
        >
          <ProtoUiIcon name="warning-amber" size={20} color={colors.orange} />
          <View style={styles.flexOne}>
            <Text style={[styles.attentionLabel, { color: colors.ink }]}>Atenção agora</Text>
            <Text style={[styles.attentionTitle, { color: colors.muted }]} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.ctaChip, { borderColor: colors.line, backgroundColor: colors.btn }]}
            onPress={item.onPress}
          >
            <Text style={[styles.ctaChipText, { color: colors.ink }]}>{item.cta}</Text>
          </TouchableOpacity>
        </VitoGlassSurface>
      ))}
    </View>
  );
};

interface LatestTransactionsCardProps {
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  onViewStatement: () => void;
  onSelectTransaction: (tx: FinanceTransaction) => void;
}

export const FinanceLensLatestTransactionsCard: React.FC<LatestTransactionsCardProps> = ({
  transactions,
  isPrivacyHidden,
  onViewStatement,
  onSelectTransaction,
}) => {
  const { colors } = useTheme();
  return (
    <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card}>
      <View style={styles.cardHeaderRow}>
        <Text style={[styles.cardTitle, { color: colors.ink }]}>Últimos lançamentos</Text>
        <TouchableOpacity onPress={onViewStatement}>
          <Text style={[styles.linkText, { color: colors.muted }]}>Ver extrato ›</Text>
        </TouchableOpacity>
      </View>
      {transactions.map((tx) => {
        const merchant = cleanMerchantName(tx.clean_merchant_name || tx.description);
        const cat = translateCategoryPtBr(tx.category);
        const isDebit = tx.transaction_type === 'DEBIT' || tx.amount < 0;
        return (
          <TouchableOpacity
            key={tx.id}
            style={[styles.listRow, { borderTopColor: colors.line }]}
            onPress={() => onSelectTransaction(tx)}
          >
            <MerchantBrandIcon name={merchant} category={cat} size={34} />
            <View style={styles.txInfo}>
              <Text style={[styles.listTitle, { color: colors.ink }]} numberOfLines={1}>
                {merchant} · <Text style={[styles.txCategory, { color: colors.muted }]}>{cat}</Text>
              </Text>
            </View>
            <Text style={[styles.listAmount, { color: isDebit ? colors.ink : colors.acc }]}>
              {isPrivacyHidden ? '••••' : `${isDebit ? '-' : '+'}${formatBRL(Math.abs(tx.amount))}`}
            </Text>
          </TouchableOpacity>
        );
      })}
      {transactions.length === 0 && (
        <Text style={[styles.subText, { color: colors.muted, paddingVertical: 8 }]}>
          Nenhum lançamento recente.
        </Text>
      )}
    </VitoGlassSurface>
  );
};

interface QuickChipsProps {
  onOpenCanIBuy: () => void;
  onAskSummary: () => void;
  onOpenCards: () => void;
}

export const FinanceLensQuickChips: React.FC<QuickChipsProps> = ({
  onOpenCanIBuy,
  onAskSummary,
  onOpenCards,
}) => {
  const { colors } = useTheme();
  return (
    <View style={styles.chipsRow}>
      <TouchableOpacity
        style={[styles.quickChip, { backgroundColor: colors.surf, borderColor: colors.line }]}
        onPress={onOpenCanIBuy}
      >
        <Text style={[styles.quickChipText, { color: colors.ink }]}>Posso comprar?</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.quickChip, { backgroundColor: colors.surf, borderColor: colors.line }]}
        onPress={onAskSummary}
      >
        <Text style={[styles.quickChipText, { color: colors.ink }]}>Resumo do mês</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.quickChip, { backgroundColor: colors.surf, borderColor: colors.line }]}
        onPress={onOpenCards}
      >
        <Text style={[styles.quickChipText, { color: colors.ink }]}>Cartões</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  txInfo: { flex: 1, minWidth: 0 },
  txCategory: { fontWeight: '400' },
  pulseBlock: { paddingHorizontal: 4, paddingVertical: 6, gap: 4 },
  pulseLabel: { fontSize: 13, fontWeight: '500' },
  pulseValue: { fontSize: 38, fontWeight: '700', letterSpacing: -1 },
  pulseComp: { fontSize: 13 },
  pacePill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  paceDot: { width: 7, height: 7, borderRadius: 4 },
  paceText: { fontSize: 12, fontWeight: '600' },
  progressTrack: { height: 7, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  progressFill: { height: '100%', borderRadius: 4 },
  sectionGap: { gap: 10 },
  attentionRow: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  attentionLabel: { fontSize: 13, fontWeight: '700' },
  attentionTitle: { fontSize: 12, marginTop: 2 },
  ctaChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  ctaChipText: { fontSize: 12, fontWeight: '600' },
  card: { padding: 14 },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  linkText: { fontSize: 12, fontWeight: '600' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  listTitle: { flex: 1, fontSize: 14, fontWeight: '600' },
  listAmount: { fontSize: 14, fontWeight: '600' },
  subText: { fontSize: 13, lineHeight: 18 },
  connectBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: v5Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectBtnText: { fontSize: 14, fontWeight: '600' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  quickChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickChipText: { fontSize: 13, fontWeight: '600' },
});
