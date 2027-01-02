import React from 'react';
import type {
  FinanceAccount,
  FinanceTransaction,
  FinancialSummary,
} from '../../types/finance';
import { FinanceBudgetSheet, type EditableBudgetItem } from '../sheets/FinanceBudgetSheet';
import { FinanceCardDetailSheet } from '../sheets/FinanceCardDetailSheet';
import { FinanceCategoryDetailSheet } from '../sheets/FinanceCategoryDetailSheet';
import type { CategoryComparisonItem } from '../../utils/financeInsightsEngine';
import {
  FinanceBankDetailSheet,
  FinanceBankSplitMenuSheet,
  FinanceGoalDetailSheet,
  FinanceNewGoalSheet,
  FinancePluggyInfoSheet,
} from '../sheets/FinanceGoalsAndBanksSheets';
import { FinanceRecapSheet } from '../sheets/FinanceRecapSheet';
import { FinanceStatementFilterSheet } from '../sheets/FinanceStatementFilterSheet';
import { FinanceSubscriptionSheet } from '../sheets/FinanceSubscriptionSheet';
import type { LensBankRowItem } from './FinanceBanksTab';
import type { LensSubscriptionRow } from './FinanceCardsTab';
import type { LensGoalRowItem } from './FinanceGoalsTab';
import type { StatementFilterState } from './FinanceStatementTab';

export interface FinanceLensSheetsHostProps {
  summary: FinancialSummary;
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  selectedCategory: CategoryComparisonItem | null;
  onCloseCategory: () => void;
  onViewCategoryInStatement: (category: string) => void;
  recapSheetVisible: boolean;
  recapMonth?: { year: number; month: number };
  onCloseRecap: () => void;
  selectedCard: FinanceAccount | null;
  onCloseCard: () => void;
  onViewCardTransactions: (card: FinanceAccount) => void;
  selectedSub: LensSubscriptionRow | null;
  onCloseSub: () => void;
  onToggleSubReminder: (subId: string, nextValue: boolean) => void;
  statementFilterVisible: boolean;
  statementMonth: { year: number; month: number };
  statementFilter: StatementFilterState;
  statementQuery: string;
  onCloseStatementFilter: () => void;
  onApplyStatementFilter: (next: StatementFilterState) => void;
  selectedGoal: LensGoalRowItem | null;
  onCloseGoal: () => void;
  onSaveGoalContribution: (goalId: string, next: number) => void;
  newGoalVisible: boolean;
  onCloseNewGoal: () => void;
  onCreateGoal: (payload: { title: string; target: number; monthlyContribution: number }) => Promise<void>;
  selectedBank: LensBankRowItem | null;
  onCloseBank: () => void;
  onRemoveBank: (bank: LensBankRowItem) => void;
  hasConnections: boolean;
  onRemoveAllBanks: () => void;
  onOpenCalendarSync: () => void;
  pluggyInfoVisible: boolean;
  onClosePluggyInfo: () => void;
  bankSplitMenuVisible: boolean;
  onCloseBankSplitMenu: () => void;
  onOpenPluggyInfo: () => void;
  budgetSheetVisible: boolean;
  editingBudget: EditableBudgetItem | null;
  onCloseBudget: () => void;
  onSaveBudget: (payload: { category: string; limit: number; alertAt80: boolean }) => void;
  onRemoveBudget: (category: string) => void;
  onSwitchTab: (tab: 'geral' | 'cartoes' | 'extrato' | 'metas' | 'bancos') => void;
  onRefresh: () => void;
  onConnectBank: () => void;
  onAskVito: (prompt: string) => void;
}

export const FinanceLensSheetsHost: React.FC<FinanceLensSheetsHostProps> = ({
  summary,
  accounts,
  transactions,
  isPrivacyHidden,
  selectedCategory,
  onCloseCategory,
  onViewCategoryInStatement,
  recapSheetVisible,
  recapMonth,
  onCloseRecap,
  selectedCard,
  onCloseCard,
  onViewCardTransactions,
  selectedSub,
  onCloseSub,
  onToggleSubReminder,
  statementFilterVisible,
  statementMonth,
  statementFilter,
  statementQuery,
  onCloseStatementFilter,
  onApplyStatementFilter,
  selectedGoal,
  onCloseGoal,
  onSaveGoalContribution,
  newGoalVisible,
  onCloseNewGoal,
  onCreateGoal,
  selectedBank,
  onCloseBank,
  onRemoveBank,
  hasConnections,
  onRemoveAllBanks,
  onOpenCalendarSync,
  pluggyInfoVisible,
  onClosePluggyInfo,
  bankSplitMenuVisible,
  onCloseBankSplitMenu,
  onOpenPluggyInfo,
  budgetSheetVisible,
  editingBudget,
  onCloseBudget,
  onSaveBudget,
  onRemoveBudget,
  onSwitchTab,
  onRefresh,
  onConnectBank,
  onAskVito,
}) => (
  <>
    <FinanceRecapSheet
      visible={recapSheetVisible}
      selectedMonth={recapMonth}
      summary={summary}
      transactions={transactions}
      isPrivacyHidden={isPrivacyHidden}
      onClose={onCloseRecap}
      onViewStatement={() => onSwitchTab('extrato')}
      onViewGoals={() => onSwitchTab('metas')}
    />

    <FinanceCardDetailSheet
      visible={Boolean(selectedCard)}
      card={selectedCard}
      isPrivacyHidden={isPrivacyHidden}
      onClose={onCloseCard}
      onViewCardTransactions={onViewCardTransactions}
      onSyncNow={onRefresh}
      onManageConsent={() => onSwitchTab('bancos')}
    />

    <FinanceSubscriptionSheet
      visible={Boolean(selectedSub)}
      subscription={selectedSub}
      transactions={transactions}
      isPrivacyHidden={isPrivacyHidden}
      onClose={onCloseSub}
      onToggleReminder={onToggleSubReminder}
      onAskVitoCancel={onAskVito}
    />

    <FinanceStatementFilterSheet
      visible={statementFilterVisible}
      monthDate={statementMonth}
      transactions={transactions}
      accounts={accounts}
      filter={statementFilter}
      query={statementQuery}
      onClose={onCloseStatementFilter}
      onApply={onApplyStatementFilter}
    />

    <FinanceGoalDetailSheet
      visible={Boolean(selectedGoal)}
      goal={selectedGoal}
      onClose={onCloseGoal}
      onSaveContribution={onSaveGoalContribution}
      onAskVitoTrack={(title) => onAskVito(`Acompanha a evolução da minha meta "${title}" comigo.`)}
    />

    <FinanceNewGoalSheet
      visible={newGoalVisible}
      onClose={onCloseNewGoal}
      onCreate={onCreateGoal}
    />

    <FinanceBankDetailSheet
      visible={Boolean(selectedBank)}
      bank={selectedBank}
      onClose={onCloseBank}
      onSyncNow={onRefresh}
      onViewCards={() => onSwitchTab('cartoes')}
      onRemoveBank={onRemoveBank}
    />

    <FinancePluggyInfoSheet
      visible={pluggyInfoVisible}
      onClose={onClosePluggyInfo}
      onConnectBank={onConnectBank}
    />

    <FinanceBankSplitMenuSheet
      visible={bankSplitMenuVisible}
      hasConnections={hasConnections}
      onClose={onCloseBankSplitMenu}
      onViewCards={() => onSwitchTab('cartoes')}
      onSyncNow={onRefresh}
      onOpenCalendarSync={onOpenCalendarSync}
      onOpenPluggyInfo={onOpenPluggyInfo}
      onRemoveAllBanks={onRemoveAllBanks}
    />

    <FinanceBudgetSheet
      visible={budgetSheetVisible}
      budget={editingBudget}
      onClose={onCloseBudget}
      onSave={onSaveBudget}
      onRemove={onRemoveBudget}
    />

    <FinanceCategoryDetailSheet
      visible={Boolean(selectedCategory)}
      item={selectedCategory}
      isPrivacyHidden={isPrivacyHidden}
      onClose={onCloseCategory}
      onViewInStatement={onViewCategoryInStatement}
    />
  </>
);
