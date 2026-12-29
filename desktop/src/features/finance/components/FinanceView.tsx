import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { api } from '@/services/api';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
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

  const handleMuteLimit = (id: string) => {
    void api.finance.muteLimit(id).then(() => void loadAll());
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[var(--bg)] text-[var(--ink)] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Finanças</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {summary?.connected_institutions_count ?? 0} instituição(ões) conectada(s) · Open Finance BYOK
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg-surface-alt)] transition-colors"
          >
            <Download size={14} /> Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('metas');
              setShowNewLimit((v) => (activeTab === 'metas' ? !v : true));
            }}
            className="px-3.5 py-2 rounded-xl bg-[var(--fin)] text-[var(--bg-surface)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity"
          >
            <Plus size={14} /> Novo limite
          </button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as FinanceTab)} className="space-y-4">
        <TabsList aria-label="Seções de Finanças" className="flex-wrap h-auto">
          <TabsTrigger value="geral">Geral</TabsTrigger>
          <TabsTrigger value="cartoes">Cartões</TabsTrigger>
          <TabsTrigger value="extrato">Extrato</TabsTrigger>
          <TabsTrigger value="metas">Metas</TabsTrigger>
          <TabsTrigger value="bancos">Bancos</TabsTrigger>
        </TabsList>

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
  );
};
