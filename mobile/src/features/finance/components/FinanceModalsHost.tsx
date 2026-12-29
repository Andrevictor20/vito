import React from 'react';
import type {
  FinanceAccount,
  FinanceConnection,
  FinanceSubScreenKey,
  FinanceTransaction,
  FinanceWealthSummary,
  FinancialSummary,
} from '../types/finance';
import { FinanceAskSheet } from '../components/subscreens/FinanceAskSheet';
import { FinanceSubScreenModal } from '../components/subscreens/FinanceSubScreenModal';
import { TransactionDetailSheet } from '../components/sheets/TransactionDetailSheet';
import { TransactionSplitSheet } from '../components/sheets/TransactionSplitSheet';
import { LinkReimbursementSheet } from '../components/sheets/LinkReimbursementSheet';
import { ManualWalletFormSheet, QuickManualExpenseSheet } from '../components/sheets/ManualWalletSheets';
import { SpendingLimitFormSheet } from '../components/sheets/SpendingLimitFormSheet';
import { FinanceCalendarSyncSheet } from '../components/sheets/FinanceCalendarSyncSheet';
import { CanIBuySimulatorSheet } from '../components/sheets/CanIBuySimulatorSheet';
import { PluggyConnectModal } from '../screens/PluggyConnectModal';

interface FinanceModalsHostProps {
  summary: FinancialSummary;
  wealthSummary: FinanceWealthSummary | null;
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  connections: FinanceConnection[];
  isPrivacyHidden: boolean;
  askSheetVisible: boolean;
  subScreenKey: FinanceSubScreenKey | null;
  selectedTx: FinanceTransaction | null;
  splitTx: FinanceTransaction | null;
  reimbTx: FinanceTransaction | null;
  manualWalletVisible: boolean;
  manualExpenseVisible: boolean;
  newLimitVisible: boolean;
  calendarSyncVisible: boolean;
  canIBuyVisible: boolean;
  connectModalVisible: boolean;
  onCloseAsk: () => void;
  onSetSubScreen: (key: FinanceSubScreenKey | null) => void;
  onSetSelectedTx: (tx: FinanceTransaction | null) => void;
  onSetSplitTx: (tx: FinanceTransaction | null) => void;
  onSetReimbTx: (tx: FinanceTransaction | null) => void;
  onSetManualWallet: (v: boolean) => void;
  onSetManualExpense: (v: boolean) => void;
  onSetNewLimit: (v: boolean) => void;
  onSetCalendarSync: (v: boolean) => void;
  onSetCanIBuy: (v: boolean) => void;
  onSetConnectModal: (v: boolean) => void;
  onAskVito: (prompt: string) => void;
  onReloadFinance: () => void;
}

export const FinanceModalsHost: React.FC<FinanceModalsHostProps> = ({
  summary,
  wealthSummary,
  accounts,
  transactions,
  connections,
  isPrivacyHidden,
  askSheetVisible,
  subScreenKey,
  selectedTx,
  splitTx,
  reimbTx,
  manualWalletVisible,
  manualExpenseVisible,
  newLimitVisible,
  calendarSyncVisible,
  canIBuyVisible,
  connectModalVisible,
  onCloseAsk,
  onSetSubScreen,
  onSetSelectedTx,
  onSetSplitTx,
  onSetReimbTx,
  onSetManualWallet,
  onSetManualExpense,
  onSetNewLimit,
  onSetCalendarSync,
  onSetCanIBuy,
  onSetConnectModal,
  onAskVito,
  onReloadFinance,
}) => (
  <>
    <FinanceAskSheet
      visible={askSheetVisible}
      onClose={onCloseAsk}
      onSelectQuestion={onAskVito}
    />

    {subScreenKey && (
      <FinanceSubScreenModal
        visible={Boolean(subScreenKey)}
        screenKey={subScreenKey}
        summary={summary}
        wealthSummary={wealthSummary}
        accounts={accounts}
        transactions={transactions}
        connections={connections}
        isPrivacyHidden={isPrivacyHidden}
        onClose={() => onSetSubScreen(null)}
        onAskVito={onAskVito}
        onOpenPluggyModal={() => onSetConnectModal(true)}
        onChangeSubScreen={(k) => onSetSubScreen(k)}
        onSelectTransaction={(tx) => {
          onSetSubScreen(null);
          setTimeout(() => onSetSelectedTx(tx), 60);
        }}
        onOpenManualWallet={() => {
          onSetSubScreen(null);
          setTimeout(() => onSetManualWallet(true), 60);
        }}
        onOpenManualExpense={() => {
          onSetSubScreen(null);
          setTimeout(() => onSetManualExpense(true), 60);
        }}
        onOpenNewLimit={() => {
          onSetSubScreen(null);
          setTimeout(() => onSetNewLimit(true), 60);
        }}
        onOpenCalendarSync={() => {
          onSetSubScreen(null);
          setTimeout(() => onSetCalendarSync(true), 60);
        }}
      />
    )}

    <TransactionDetailSheet
      visible={Boolean(selectedTx)}
      transaction={selectedTx}
      accountLabel={(() => {
        if (!selectedTx) return undefined;
        const acc = accounts.find((a) => a.id === selectedTx.account_id);
        if (!acc) return undefined;
        if (acc.account_type === 'CREDIT') {
          const digits = (acc.pluggy_account_id || acc.id).replace(/\D/g, '').slice(-4);
          return `${acc.name}${digits ? ` · •••• ${digits}` : ''}`;
        }
        return `${acc.institution_name || acc.name} · conta`;
      })()}
      isPrivacyHidden={isPrivacyHidden}
      onClose={() => onSetSelectedTx(null)}
      onOpenSplit={(tx) => onSetSplitTx(tx)}
      onOpenReimbursement={(tx) => onSetReimbTx(tx)}
      onAskVito={onAskVito}
    />
    <TransactionSplitSheet visible={Boolean(splitTx)} transaction={splitTx} onClose={() => onSetSplitTx(null)} />
    <LinkReimbursementSheet visible={Boolean(reimbTx)} transaction={reimbTx} onClose={() => onSetReimbTx(null)} />
    <ManualWalletFormSheet visible={manualWalletVisible} onClose={() => onSetManualWallet(false)} />
    <QuickManualExpenseSheet visible={manualExpenseVisible} accounts={accounts} onClose={() => onSetManualExpense(false)} />
    <SpendingLimitFormSheet visible={newLimitVisible} onClose={() => onSetNewLimit(false)} />
    <FinanceCalendarSyncSheet visible={calendarSyncVisible} onClose={() => onSetCalendarSync(false)} />
    <CanIBuySimulatorSheet visible={canIBuyVisible} isPrivacyHidden={isPrivacyHidden} onClose={() => onSetCanIBuy(false)} />

    <PluggyConnectModal
      visible={connectModalVisible}
      onClose={() => onSetConnectModal(false)}
      onConnectionSuccess={onReloadFinance}
      onOpenCustomLimits={() => {
        onSetConnectModal(false);
        onSetSubScreen('goal');
      }}
    />
  </>
);
