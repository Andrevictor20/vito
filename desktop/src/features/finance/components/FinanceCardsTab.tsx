import React from 'react';
import { CreditCard, Plus } from 'lucide-react';
import { CurrencyValue } from '@/components/ui/CurrencyValue';
import type {
  DesktopFinanceLimitStatus,
  DesktopFinanceSummary,
} from '@/services/api/finance/financeApi';
import {
  formatCardBankName,
  getStatusBarClass,
  getStatusTextClass,
  translateStatus,
} from './financeFormatters';

export interface FinanceCardsTabProps {
  summary: DesktopFinanceSummary | null;
  limits: DesktopFinanceLimitStatus[];
  onGoToGoals: () => void;
}

export const FinanceCardsTab: React.FC<FinanceCardsTabProps> = ({
  summary,
  limits,
  onGoToGoals,
}) => {
  const cardLimits = limits.filter((l) => l.rule.scope_type === 'CARD');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="v5-card p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Faturas abertas (total)</span>
            <CreditCard size={15} className="text-[var(--fin)]" />
          </div>
          <div className="text-2xl">
            <CurrencyValue value={summary?.open_invoices_total ?? 0} />
          </div>
          <div className="text-xs text-[var(--text-secondary)]">
            {summary?.connected_institutions_count ?? 0} instituição(ões) sincronizada(s)
          </div>
        </div>

        <div className="v5-card p-5 space-y-1">
          <div className="text-xs text-[var(--text-secondary)]">Cartões monitorados</div>
          <div className="text-2xl font-medium tabular-nums text-[var(--text-primary)]">
            {cardLimits.length}
          </div>
          <div className="text-xs text-[var(--text-secondary)]">
            Cada cartão exibe o nome da instituição para evitar duplicidade visual
          </div>
        </div>
      </div>

      {cardLimits.length === 0 ? (
        <div className="v5-card p-8 text-center space-y-3">
          <CreditCard size={28} className="mx-auto text-[var(--text-secondary)] opacity-70" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Nenhum cartão com limite configurado
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Crie uma meta com escopo Cartão para acompanhar faturas e consumo por instituição.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToGoals}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fin)] text-[var(--bg-surface)] text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            <Plus size={14} /> Criar limite de cartão
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cardLimits.map((st, idx) => {
            const pct = Math.min(100, Math.max(0, st.percent_used));
            const { bankName, cardLabel, accountHint } = formatCardBankName(st.rule, idx);

            return (
              <div
                key={st.rule.id || `${st.rule.title}-${idx}`}
                className="v5-card p-5 space-y-3 border border-[var(--border-hairline)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--fin)]">
                      {bankName}
                    </div>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      {cardLabel}
                    </h3>
                    <div className="text-xs text-[var(--text-secondary)]">{accountHint}</div>
                  </div>
                  <CreditCard size={18} className="text-[var(--text-secondary)] shrink-0 mt-0.5" />
                </div>

                <div className="flex items-baseline justify-between text-sm">
                  <CurrencyValue value={st.spent_amount} className="text-lg" />
                  <span className="text-xs text-[var(--text-secondary)] flex items-center gap-1">
                    de <CurrencyValue value={st.rule.target_amount} className="text-xs" />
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

                <div className="flex items-center justify-between text-xs">
                  <span className={getStatusTextClass(st.status_label)}>
                    {Math.round(st.percent_used)}% · {translateStatus(st.status_label)}
                  </span>
                  <span className="text-[var(--text-secondary)] flex items-center gap-1">
                    Disponível:{' '}
                    <CurrencyValue
                      value={Math.max(0, st.remaining_amount)}
                      className="text-xs"
                    />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
