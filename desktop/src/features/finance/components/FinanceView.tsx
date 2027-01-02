import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, RefreshCw } from 'lucide-react';
import { api } from '@/services/api';
import { Tabs, TabsContent } from '@/components/ui/Tabs';
import { FinanceOverviewTab } from './FinanceOverviewTab';
import { FinanceCardsTab } from './FinanceCardsTab';
import { FinanceStatementTab } from './FinanceStatementTab';
import { FinanceGoalsTab } from './FinanceGoalsTab';
import { FinanceBanksTab } from './FinanceBanksTab';
import type {
  DesktopFinanceLimitRule,
  DesktopFinanceLimitStatus,
  DesktopFinanceSummary,
  DesktopFinanceTransaction,
} from '@/services/api/finance/financeApi';

type FinanceTab = 'geral' | 'cartoes' | 'extrato' | 'metas' | 'bancos';

export const FinanceView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<FinanceTab>('geral');
  const [summary, setSummary] = useState<DesktopFinanceSummary | null>(null);
  const [limits, setLimits] = useState<DesktopFinanceLimitStatus[]>([]);
  const [transactions, setTransactions] = useState<DesktopFinanceTransaction[]>([]);
  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showNewLimit, setShowNewLimit] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newScope, setNewScope] = useState<DesktopFinanceLimitRule['scope_type']>('CATEGORY');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [s, l, txs] = await Promise.allSettled([
        api.finance.getSummary(),
        api.finance.getLimits(),
        api.finance.searchTransactions(query, 60, 0),
      ]);
      if (s.status === 'fulfilled') setSummary(s.value);
      if (l.status === 'fulfilled') setLimits(l.value);
      if (txs.status === 'fulfilled') setTransactions(txs.value);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(newAmount.replace(',', '.'));
    if (!newTitle.trim() || Number.isNaN(target) || target <= 0) return;
    await api.finance.createLimit({
      scope_type: newScope,
      title: newTitle.trim(),
      category_filter: newScope === 'CATEGORY' ? newTitle.trim() : undefined,
      target_amount: target,
      alert_thresholds: [80, 100],
      pace_alert_enabled: true,
      notify_channels: ['in_app', 'push'],
      is_active: true,
    });
    setNewTitle('');
    setNewAmount('');
    setShowNewLimit(false);
    void loadAll();
  };

  const handleExportCsv = () => {
    const header = 'Data,Descrição,Categoria,Valor\n';
    const rows = transactions
      .map((t) => `${t.occurred_at.slice(0, 10)},"${(t.clean_merchant_name || t.description).replace(/"/g, '""')}",${t.category},${t.amount}`)
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vito-extrato.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await api.finance.syncCalendarNow().catch(() => null);
      await loadAll();
    } finally {
      setRefreshing(false);
    }
  }, [loadAll, refreshing]);

  const handleMuteLimit = (id: string) => {
    void api.finance.muteLimit(id).then(() => void loadAll());
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 lg:px-8 py-5 bg-[var(--bg-surface)] text-[var(--text-primary)]">
      <div className="max-w-[1120px] mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="vito-seg-tabs" role="tablist" aria-label="Seções de Finanças">
              {(
                [
                  { id: 'geral', label: 'Geral' },
                  { id: 'cartoes', label: 'Cartões' },
                  { id: 'extrato', label: 'Extrato' },
                  { id: 'metas', label: 'Metas' },
                  { id: 'bancos', label: 'Bancos' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={activeTab === tab.id ? 'on' : ''}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {summary?.connected_institutions_count ?? 0} instituição(ões) · Open Finance BYOK
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
              className="px-3.5 py-2 rounded-full border border-[var(--border-hairline)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              {refreshing ? 'Atualizando…' : 'Atualizar'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-full border border-[var(--border-hairline)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer"
            >
              <Download size={14} /> Exportar CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('metas');
                setShowNewLimit((v) => (activeTab === 'metas' ? !v : true));
              }}
              className="px-4 py-2 rounded-full bg-[var(--emerald)] text-white text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Plus size={14} /> Novo limite
            </button>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as FinanceTab)} className="space-y-4">

        <TabsContent value="geral">
          <FinanceOverviewTab summary={summary} transactions={transactions} />
        </TabsContent>

        <TabsContent value="cartoes">
          <FinanceCardsTab
            summary={summary}
            limits={limits}
            onGoToGoals={() => {
              setNewScope('CARD');
              setShowNewLimit(true);
              setActiveTab('metas');
            }}
          />
        </TabsContent>

        <TabsContent value="extrato">
          <FinanceStatementTab
            transactions={transactions}
            loading={loading}
            query={query}
            onQueryChange={setQuery}
            onExportCsv={handleExportCsv}
          />
        </TabsContent>

        <TabsContent value="metas">
          <FinanceGoalsTab
            limits={limits}
            scopeFilter={scopeFilter}
            onScopeFilterChange={setScopeFilter}
            showNewLimit={showNewLimit}
            newScope={newScope}
            newTitle={newTitle}
            newAmount={newAmount}
            onNewScopeChange={setNewScope}
            onNewTitleChange={setNewTitle}
            onNewAmountChange={setNewAmount}
            onCreateLimit={(e) => void handleCreateLimit(e)}
            onMuteLimit={handleMuteLimit}
          />
        </TabsContent>

        <TabsContent value="bancos">
          <FinanceBanksTab summary={summary} />
        </TabsContent>
      </Tabs>
      </div>
    </div>
  );
};
