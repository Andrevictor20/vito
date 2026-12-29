import React from 'react';
import { ShieldAlert, VolumeX } from 'lucide-react';
import { CurrencyValue } from '@/components/ui/CurrencyValue';
import type {
  DesktopFinanceLimitRule,
  DesktopFinanceLimitStatus,
} from '@/services/api/finance/financeApi';
import {
  getStatusBarClass,
  getStatusTextClass,
  translateScope,
  translateStatus,
} from './financeFormatters';

const FILTER_SCOPES = ['ALL', 'CARD', 'CATEGORY', 'SUBSCRIPTIONS', 'MERCHANT', 'GLOBAL_MONTHLY'] as const;

export interface FinanceGoalsTabProps {
  limits: DesktopFinanceLimitStatus[];
  scopeFilter: string;
  onScopeFilterChange: (scope: string) => void;
  showNewLimit: boolean;
  newScope: DesktopFinanceLimitRule['scope_type'];
  newTitle: string;
  newAmount: string;
  onNewScopeChange: (scope: DesktopFinanceLimitRule['scope_type']) => void;
  onNewTitleChange: (title: string) => void;
  onNewAmountChange: (amount: string) => void;
  onCreateLimit: (e: React.FormEvent) => void;
  onMuteLimit: (id: string) => void;
}

export const FinanceGoalsTab: React.FC<FinanceGoalsTabProps> = ({
  limits,
  scopeFilter,
  onScopeFilterChange,
  showNewLimit,
  newScope,
  newTitle,
  newAmount,
  onNewScopeChange,
  onNewTitleChange,
  onNewAmountChange,
  onCreateLimit,
  onMuteLimit,
}) => {
  const filteredLimits = limits.filter((l) =>
    scopeFilter === 'ALL' ? true : l.rule.scope_type === scopeFilter
  );

  return (
    <div className="space-y-4">
      {showNewLimit && (
        <form onSubmit={onCreateLimit} className="v5-card p-4 flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Escopo</label>
            <select
              value={newScope}
              onChange={(e) => onNewScopeChange(e.target.value as DesktopFinanceLimitRule['scope_type'])}
              className="px-3 py-2 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
            >
              <option value="CATEGORY">Categoria</option>
              <option value="CARD">Cartão</option>
              <option value="SUBSCRIPTIONS">Assinaturas</option>
              <option value="MERCHANT">Estabelecimento</option>
              <option value="GLOBAL_MONTHLY">Total mensal</option>
            </select>
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs text-[var(--text-secondary)] mb-1">
              Nome / Categoria
            </label>
            <input
              value={newTitle}
              onChange={(e) => onNewTitleChange(e.target.value)}
              placeholder="Ex.: Delivery, Cartão Nubank"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div className="w-36">
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Teto (R$)</label>
            <input
              value={newAmount}
              onChange={(e) => onNewAmountChange(e.target.value)}
              placeholder="1500"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[var(--fin)] text-[var(--bg-surface)] text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Salvar
          </button>
        </form>
      )}

      <div className="v5-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert size={16} className="text-[var(--fin)]" />
            <h2 className="font-semibold text-[var(--text-primary)]">Limites de gasto</h2>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {FILTER_SCOPES.map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => onScopeFilterChange(sc)}
                className={`px-2.5 py-1 rounded-full border transition-colors ${
                  scopeFilter === sc
                    ? 'border-[var(--fin)] bg-[var(--fin-bg)] text-[var(--fin)] font-medium'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {translateScope(sc)}
              </button>
            ))}
          </div>
        </div>

        {filteredLimits.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            Nenhum limite configurado neste filtro.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredLimits.map((st) => {
              const pct = Math.min(100, Math.max(0, st.percent_used));
              return (
                <div
                  key={st.rule.id || st.rule.title}
                  className="p-3.5 rounded-xl border border-[var(--border-hairline)] space-y-2"
                >
                  <div className="flex justify-between items-center gap-2 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium text-[var(--text-primary)] truncate block">
                        {st.rule.title}
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        {translateScope(st.rule.scope_type)}
                      </span>
                    </div>
                    <span className="text-xs flex items-center gap-1 shrink-0">
                      <CurrencyValue value={st.spent_amount} className="text-xs" />
                      <span className="text-[var(--text-secondary)]">/</span>
                      <CurrencyValue value={st.rule.target_amount} className="text-xs" />
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--bg-surface-alt)] overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-300 ${getStatusBarClass(
                        st.status_label
                      )}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className={getStatusTextClass(st.status_label)}>
                      {Math.round(st.percent_used)}% · {translateStatus(st.status_label)}
                    </span>
                    {st.rule.id && (
                      <button
                        type="button"
                        onClick={() => onMuteLimit(st.rule.id!)}
                        className="flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <VolumeX size={12} /> Silenciar ciclo
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
