import React, { useCallback, useEffect, useState } from 'react';
import {
  BackHandler,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import { hapticFeedback } from '../../../../theme/motion';
import { pagerSwipeLockBus } from '../../../../services/dataSync';
import { resolveModalBottomInset, resolveModalTopInset } from '../../../../utils/device/safeArea';
import { SectionTransition } from '../../../../components/common/SectionTransition';
import { useReduceMotion } from '../../../../theme/useReduceMotion';
import type {
  FinanceAccount,
  FinanceConnection,
  FinanceSubScreenKey,
  FinanceTransaction,
  FinanceWealthSummary,
  FinancialSummary,
} from '../../types/finance';
import { ExtractSubView, SpendingSubView } from './FinanceSubScreenViews';
import { CardsSubView, CashFlowSubView } from './FinanceSubScreenFlowCardViews';
import {
  ConnectionsSubView,
  GoalsSubView,
  SubscriptionsSubView,
} from './FinanceSubScreenSecondaryViews';
import { FinanceWealthSubView } from './FinanceWealthSubView';
import { FinanceLeaksSubView } from './FinanceLeaksSubView';
import { FinanceBillsSubView } from './FinanceBillsSubView';
import { FinanceTaxSubView } from './FinanceTaxSubView';

const SUB_SCREEN_META: Record<
  FinanceSubScreenKey,
  { title: string; subtitle: string; aiPrompt: string }
> = {
  ext: {
    title: 'Extrato',
    subtitle: 'Entradas e saídas dos seus bancos',
    aiPrompt: 'Analise minhas últimas movimentações e destaque o que mais pesou.',
  },
  spend: {
    title: 'Gastos do mês',
    subtitle: 'Por categoria e por dia',
    aiPrompt: 'Como estão meus gastos por categoria este mês em relação ao meu ritmo ideal?',
  },
  flow: {
    title: 'Fluxo de caixa',
    subtitle: 'Entradas e saídas dos últimos meses',
    aiPrompt: 'Como está meu fluxo de caixa e minha taxa de poupança este mês?',
  },
  card: {
    title: 'Cartões',
    subtitle: 'Faturas, limite e histórico',
    aiPrompt: 'Quando vencem minhas faturas de cartão e quanto tenho de limite disponível?',
  },
  sub: {
    title: 'Assinaturas',
    subtitle: 'Cobranças recorrentes detectadas',
    aiPrompt: 'Quais são minhas assinaturas recorrentes ativas e houve algum reajuste?',
  },
  goal: {
    title: 'Metas e orçamentos',
    subtitle: 'Limites do mês e metas de economia',
    aiPrompt: 'Como posso ajustar meus orçamentos e criar uma meta de economia realista?',
  },
  conn: {
    title: 'Contas conectadas',
    subtitle: 'Open Finance, somente leitura',
    aiPrompt: 'Qual é o status atual das minhas contas conectadas via Open Finance?',
  },
  wealth: {
    title: 'Patrimônio líquido',
    subtitle: 'Contas, investimentos, dívidas e reserva',
    aiPrompt: 'Analise meu patrimônio líquido, minha alocação e quantos meses minha reserva cobre.',
  },
  leaks: {
    title: 'Vazamentos silenciosos',
    subtitle: 'Tarifas, anuidades, juros, IOF e duplicadas',
    aiPrompt: 'Quais tarifas, juros ou assinaturas duplicadas posso eliminar para economizar?',
  },
  bills: {
    title: 'Boletos e contas fixas',
    subtitle: 'Vencimentos pendentes, Pix e código de barras',
    aiPrompt: 'Quais boletos e contas fixas vencem nos próximos dias?',
  },
  tax: {
    title: 'Pasta IRPF & Recibos',
    subtitle: 'Dedutíveis em Saúde, Educação e comprovantes',
    aiPrompt: 'Como está minha pasta de dedutíveis para o IRPF este ano?',
  },
};

interface FinanceSubScreenModalProps {
  visible: boolean;
  screenKey: FinanceSubScreenKey;
  summary: FinancialSummary;
  wealthSummary?: FinanceWealthSummary | null;
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  connections: FinanceConnection[];
  isPrivacyHidden: boolean;
  onClose: () => void;
  onAskVito: (prompt: string) => void;
  onOpenPluggyModal: () => void;
  onSelectTransaction?: (tx: FinanceTransaction) => void;
  onOpenManualWallet?: () => void;
  onOpenManualExpense?: () => void;
  onOpenNewLimit?: () => void;
  onChangeSubScreen?: (key: FinanceSubScreenKey) => void;
  onOpenCalendarSync?: () => void;
}

export const FinanceSubScreenModal: React.FC<FinanceSubScreenModalProps> = ({
  visible,
  screenKey,
  summary,
  wealthSummary,
  accounts,
  transactions,
  connections,
  isPrivacyHidden,
  onClose,
  onAskVito,
  onOpenPluggyModal,
  onSelectTransaction,
  onOpenManualWallet,
  onOpenManualExpense,
  onOpenNewLimit,
  onChangeSubScreen,
  onOpenCalendarSync,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const meta = SUB_SCREEN_META[screenKey];
  const [modalMounted, setModalMounted] = useState(visible);

  useEffect(() => {
    if (visible) setModalMounted(true);
  }, [visible]);

  const handleTransitionExited = useCallback(() => {
    setModalMounted(false);
  }, []);

  useEffect(() => {
    if (!visible) return;
    pagerSwipeLockBus.notify(true);
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => {
      pagerSwipeLockBus.notify(false);
      sub.remove();
    };
  }, [visible, onClose]);

  const handleAsk = (prompt: string) => {
    onClose();
    setTimeout(() => onAskVito(prompt), 60);
  };

  const handleOpenPluggy = () => {
    onClose();
    setTimeout(() => onOpenPluggyModal(), 80);
  };

  if (!modalMounted) return null;

  return (
    <Modal
      visible={modalMounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <SectionTransition
        visible={visible}
        mode="push"
        reduceMotion={reduceMotion}
        onExited={handleTransitionExited}
      >
        <View
          style={[
            styles.container,
            {
              backgroundColor: colors.bg,
              paddingTop: resolveModalTopInset(insets.top, 6),
            },
          ]}
        >
        {/* Header padrão sbar: botão voltar circular, título/subtítulo e botão circular primário Spark */}
        <View style={styles.sbar}>
          <TouchableOpacity
            style={[styles.rb, { backgroundColor: colors.bg, borderColor: colors.hairline }]}
            onPress={() => {
              hapticFeedback.light();
              onClose();
            }}
            hitSlop={tokens.hitSlop.sm}
            accessibilityLabel="Voltar"
          >
            <ProtoUiIcon name="arrow-back" size={20} color={colors.ink} />
          </TouchableOpacity>

          <View style={styles.ttl}>
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
              {meta.title}
            </Text>
            <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
              {meta.subtitle}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.rb, { backgroundColor: colors.ink, borderColor: colors.ink }]}
            onPress={() => {
              hapticFeedback.selection();
              handleAsk(meta.aiPrompt);
            }}
            hitSlop={tokens.hitSlop.sm}
            accessibilityLabel="Pedir ao Vito"
          >
            <ProtoUiIcon name="auto-awesome" size={19} color={colors.bg} />
          </TouchableOpacity>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: resolveModalBottomInset(insets.bottom, 20) },
          ]}
        >
          {screenKey === 'ext' && (
            <ExtractSubView
              summary={summary}
              accounts={accounts}
              transactions={transactions}
              isPrivacyHidden={isPrivacyHidden}
              onAskVito={handleAsk}
              onSelectTransaction={onSelectTransaction}
              onOpenManualExpense={onOpenManualExpense}
              onOpenTaxFolder={() => onChangeSubScreen?.('tax')}
            />
          )}
          {screenKey === 'spend' && (
            <SpendingSubView
              summary={summary}
              accounts={accounts}
              transactions={transactions}
              isPrivacyHidden={isPrivacyHidden}
              onAskVito={handleAsk}
            />
          )}
          {screenKey === 'flow' && (
            <CashFlowSubView
              summary={summary}
              accounts={accounts}
              transactions={transactions}
              isPrivacyHidden={isPrivacyHidden}
              onAskVito={handleAsk}
            />
          )}
          {screenKey === 'card' && (
            <CardsSubView
              summary={summary}
              accounts={accounts}
              transactions={transactions}
              isPrivacyHidden={isPrivacyHidden}
              onAskVito={handleAsk}
            />
          )}
          {screenKey === 'sub' && (
            <SubscriptionsSubView
              summary={summary}
              isPrivacyHidden={isPrivacyHidden}
              onAskVito={handleAsk}
              onOpenLeaks={() => onChangeSubScreen?.('leaks')}
              onOpenBills={() => onChangeSubScreen?.('bills')}
            />
          )}
          {screenKey === 'wealth' && (
            <FinanceWealthSubView
              initialWealth={wealthSummary}
              isPrivacyHidden={isPrivacyHidden}
            />
          )}
          {screenKey === 'leaks' && (
            <FinanceLeaksSubView
              isPrivacyHidden={isPrivacyHidden}
              onAskVito={handleAsk}
            />
          )}
          {screenKey === 'bills' && (
            <FinanceBillsSubView
              isPrivacyHidden={isPrivacyHidden}
              onOpenCalendarSync={onOpenCalendarSync}
            />
          )}
          {screenKey === 'tax' && (
            <FinanceTaxSubView
              isPrivacyHidden={isPrivacyHidden}
              onAskVito={handleAsk}
            />
          )}
          {screenKey === 'goal' && (
            <GoalsSubView
              summary={summary}
              isPrivacyHidden={isPrivacyHidden}
              onAskVito={handleAsk}
              onOpenNewLimit={onOpenNewLimit}
            />
          )}
          {screenKey === 'conn' && (
            <ConnectionsSubView
              connections={connections}
              accounts={accounts}
              isPrivacyHidden={isPrivacyHidden}
              onOpenPluggyModal={handleOpenPluggy}
              onOpenManualWallet={onOpenManualWallet}
            />
          )}
        </ScrollView>
        </View>
      </SectionTransition>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  sbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  rb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ttl: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: 'Geist_500Medium',
    fontSize: 26,
    fontWeight: '500',
    letterSpacing: -0.73,
  },
  subtitle: {
    fontFamily: 'Geist',
    fontSize: 13,
    marginTop: 2,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
});
