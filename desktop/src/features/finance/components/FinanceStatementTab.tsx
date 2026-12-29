import React, { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Download, Search, X } from 'lucide-react';
import { CurrencyValue } from '@/components/ui/CurrencyValue';
import type { DesktopFinanceTransaction } from '@/services/api/finance/financeApi';
import { formatDatePtBR, translateCategory } from './financeFormatters';

export interface FinanceStatementTabProps {
  transactions: DesktopFinanceTransaction[];
  loading: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  onExportCsv: () => void;
}

type FlowFilter = 'ALL' | 'IN' | 'OUT';

export const FinanceStatementTab: React.FC<FinanceStatementTabProps> = ({
  transactions,
  loading,
  query,
  onQueryChange,
  onExportCsv,
}) => {
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [selectedTx, setSelectedTx] = useState<DesktopFinanceTransaction | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.category) set.add(tx.category);
    }
    return Array.from(set).sort((a, b) => translateCategory(a).localeCompare(translateCategory(b)));
  }, [transactions]);

  const filtered = useMemo(() => {
    return transactions.filter((tx) => {
      const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
      if (flowFilter === 'IN' && !isIncome) return false;
      if (flowFilter === 'OUT' && isIncome) return false;
      if (categoryFilter !== 'ALL' && tx.category !== categoryFilter) return false;
      return true;
    });
  }, [transactions, flowFilter, categoryFilter]);

  const kpis = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.transaction_type === 'CREDIT' || tx.amount > 0) {
        income += Math.abs(tx.amount);
      } else {
        expense += Math.abs(tx.amount);
      }
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 56,
    overscan: 8,
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="v5-card p-4 space-y-0.5">
          <div className="text-xs text-[var(--text-secondary)]">Entradas</div>
          <div className="text-lg">
            <CurrencyValue value={kpis.income} tone="income" />
          </div>
        </div>
        <div className="v5-card p-4 space-y-0.5">
          <div className="text-xs text-[var(--text-secondary)]">Saídas</div>
          <div className="text-lg">
            <CurrencyValue
              value={kpis.expense}
              className="text-[var(--coral-fg)] dark:text-[var(--coral)]"
            />
          </div>
        </div>
        <div className="v5-card p-4 space-y-0.5">
          <div className="text-xs text-[var(--text-secondary)]">Saldo do período</div>
          <div className="text-lg">
            <CurrencyValue value={kpis.net} signed />
          </div>
        </div>
      </div>

      <div className={`grid gap-4 ${selectedTx ? 'grid-cols-1 lg:grid-cols-[1fr_320px]' : 'grid-cols-1'}`}>
        <div className="v5-card p-4 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  ['ALL', 'Tudo'],
                  ['IN', 'Entradas'],
                  ['OUT', 'Saídas'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFlowFilter(k)}
                  className={`px-2.5 py-1 rounded-full border transition-colors ${
                    flowFilter === k
                      ? 'border-[var(--fin)] bg-[var(--fin-bg)] text-[var(--fin)] font-medium'
                      : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-2 text-[var(--text-secondary)]" />
                <input
                  value={query}
                  onChange={(e) => onQueryChange(e.target.value)}
                  placeholder="Buscar lançamento..."
                  aria-label="Buscar lançamento"
                  className="w-52 pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filtrar por categoria"
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              >
                <option value="ALL">Todas as categorias</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {translateCategory(cat)}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onExportCsv}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 hover:bg-[var(--bg-surface-alt)] transition-colors"
              >
                <Download size={13} /> Exportar CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-[1fr_140px_100px_120px] gap-2 px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
            <span>Descrição</span>
            <span className="hidden sm:block">Categoria</span>
            <span>Data</span>
            <span className="text-right">Valor</span>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-[var(--text-secondary)]">Carregando extrato...</p>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
              Nenhum lançamento encontrado com os filtros atuais.
            </p>
          ) : (
            <div ref={scrollRef} className="h-[420px] overflow-y-auto">
              <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
                {virtualizer.getVirtualItems().map((vRow) => {
                  const tx = filtered[vRow.index];
                  const isIncome = tx.transaction_type === 'CREDIT' || tx.amount > 0;
                  const isSelected = selectedTx?.id === tx.id;
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => setSelectedTx(tx)}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${vRow.size}px`,
                        transform: `translateY(${vRow.start}px)`,
                      }}
                      className={`grid grid-cols-[1fr_140px_100px_120px] gap-2 items-center px-3 text-left text-sm border-b border-[var(--border-hairline)] transition-colors ${
                        isSelected
                          ? 'bg-[var(--fin-bg)]/60'
                          : 'hover:bg-[var(--bg-surface-alt)]/60'
                      }`}
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {tx.clean_merchant_name || tx.description}
                      </span>
                      <span className="hidden sm:block truncate text-xs text-[var(--text-secondary)]">
                        {translateCategory(tx.category)}
                      </span>
                      <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                        {formatDatePtBR(tx.occurred_at)}
                      </span>
                      <span className="text-right">
                        <CurrencyValue
                          value={isIncome ? Math.abs(tx.amount) : -Math.abs(tx.amount)}
                          signed
                          tone={isIncome ? 'income' : 'expense'}
                          className="text-sm"
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {selectedTx && (
          <aside className="v5-card p-4 space-y-4 h-fit border border-[var(--border-hairline)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Detalhe do lançamento
                </div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                  {selectedTx.clean_merchant_name || selectedTx.description}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                aria-label="Fechar detalhe"
                className="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]"
              >
                <X size={15} />
              </button>
            </div>

            <div className="text-xl">
              <CurrencyValue
                value={
                  selectedTx.transaction_type === 'CREDIT' || selectedTx.amount > 0
                    ? Math.abs(selectedTx.amount)
                    : -Math.abs(selectedTx.amount)
                }
                signed
                tone={
                  selectedTx.transaction_type === 'CREDIT' || selectedTx.amount > 0
                    ? 'income'
                    : 'expense'
                }
              />
            </div>

            <dl className="space-y-2.5 text-xs border-t border-[var(--border-hairline)] pt-3">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">Categoria</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {translateCategory(selectedTx.category)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">Tipo</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {selectedTx.transaction_type === 'CREDIT' ? 'Entrada' : 'Saída'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">Data</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {formatDatePtBR(selectedTx.occurred_at)}
                </dd>
              </div>
              <div className="space-y-1 pt-1">
                <dt className="text-[var(--text-secondary)]">Descrição original</dt>
                <dd className="text-[var(--text-primary)] break-words bg-[var(--bg-surface-alt)] p-2 rounded-lg">
                  {selectedTx.description}
                </dd>
              </div>
            </dl>
          </aside>
        )}
      </div>
    </div>
  );
};
