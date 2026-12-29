import React, { useMemo } from 'react';
import { Wallet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CurrencyValue } from '@/components/ui/CurrencyValue';
import type {
  DesktopFinanceSummary,
  DesktopFinanceTransaction,
} from '@/services/api/finance/financeApi';
import { translateCategory } from './financeFormatters';
import { FinanceProPanels } from './FinanceProPanels';

export interface FinanceOverviewTabProps {
  summary: DesktopFinanceSummary | null;
  transactions: DesktopFinanceTransaction[];
}

export const FinanceOverviewTab: React.FC<FinanceOverviewTabProps> = ({
  summary,
  transactions,
}) => {
  const categoryData = useMemo(() => {
    const map = new Map<string, { name: string; entradas: number; saidas: number }>();
    for (const tx of transactions) {
      const cat = translateCategory(tx.category);
      const curr = map.get(cat) ?? { name: cat, entradas: 0, saidas: 0 };
      if (tx.transaction_type === 'CREDIT' || tx.amount > 0) {
        curr.entradas += Math.abs(tx.amount);
      } else {
        curr.saidas += Math.abs(tx.amount);
      }
      map.set(cat, curr);
    }
    const items = Array.from(map.values())
      .sort((a, b) => b.saidas + b.entradas - (a.saidas + a.entradas))
      .slice(0, 6);

    if (items.length === 0) {
      return [
        {
          name: 'Mês atual',
          entradas: summary?.month_income ?? 0,
          saidas: summary?.month_expenses ?? 0,
        },
      ];
    }
    return items;
  }, [transactions, summary]);

  const fmtTooltip = (value: unknown) => {
    const num = typeof value === 'number' ? value : Number(value) || 0;
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(num);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="v5-card p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Saldo consolidado</span>
            <Wallet size={15} className="text-[var(--fin)]" />
          </div>
          <div className="text-2xl">
            <CurrencyValue value={summary?.consolidated_balance ?? 0} />
          </div>
          <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1">
            <span>Faturas abertas:</span>
            <CurrencyValue value={summary?.open_invoices_total ?? 0} className="text-xs font-semibold" />
          </div>
        </div>

        <div className="v5-card p-5 space-y-1">
          <div className="text-xs text-[var(--text-secondary)]">Disponível por dia</div>
          <div className="text-2xl">
            <CurrencyValue
              value={summary?.safe_to_spend_daily ?? 0}
              className="text-[var(--fin)]"
            />
          </div>
          <div className="text-xs text-[var(--text-secondary)]">
            {summary?.days_remaining_in_month ?? 0} dias restantes no mês
          </div>
        </div>

        <div className="v5-card p-5 space-y-1">
          <div className="text-xs text-[var(--text-secondary)]">Fluxo do mês</div>
          <div className="text-sm flex justify-between items-center pt-1">
            <span className="text-[var(--text-secondary)]">Entradas</span>
            <CurrencyValue value={summary?.month_income ?? 0} tone="income" className="text-sm font-semibold" />
          </div>
          <div className="text-sm flex justify-between items-center">
            <span className="text-[var(--text-secondary)]">Saídas</span>
            <CurrencyValue
              value={summary?.month_expenses ?? 0}
              className="text-sm font-semibold text-[var(--coral-fg)] dark:text-[var(--coral)]"
            />
          </div>
        </div>
      </div>

      <div className="v5-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Entradas vs. Saídas por categoria
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Distribuição dos lançamentos carregados no período
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--chart-1)]" />
              Entradas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--chart-2)]" />
              Saídas
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={categoryData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--border-hairline)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
                axisLine={{ stroke: 'var(--border-hairline)' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                formatter={(value) => fmtTooltip(value)}
                contentStyle={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: '10px',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="entradas" name="Entradas" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="saidas" name="Saídas" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <FinanceProPanels defaultTab="wealth" title="Resumo Patrimonial & Inteligência" />
    </div>
  );
};
