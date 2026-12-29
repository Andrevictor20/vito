import React from 'react';
import { Building2, Lock, ShieldCheck } from 'lucide-react';
import type { DesktopFinanceSummary } from '@/services/api/finance/financeApi';
import { FinanceProPanels } from './FinanceProPanels';

export interface FinanceBanksTabProps {
  summary: DesktopFinanceSummary | null;
}

export const FinanceBanksTab: React.FC<FinanceBanksTabProps> = ({ summary }) => {
  const connectedCount = summary?.connected_institutions_count ?? 0;

  return (
    <div className="space-y-4">
      <div className="v5-card p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-[var(--fin-bg)] text-[var(--fin)]">
            <Building2 size={20} />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Open Finance · Pluggy BYOK (somente leitura)
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {connectedCount === 0
                ? 'Nenhuma instituição financeira conectada no momento.'
                : `${connectedCount} instituição(ões) financeira(s) conectada(s) e sincronizada(s).`}
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] text-xs text-[var(--text-secondary)]">
          <Lock size={12} className="text-[var(--emerald-fg)] dark:text-[var(--emerald)]" />
          Somente leitura
        </div>
      </div>

      <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]/50 flex items-start gap-3 text-xs text-[var(--text-secondary)]">
        <ShieldCheck
          size={16}
          className="text-[var(--emerald-fg)] dark:text-[var(--emerald)] shrink-0 mt-0.5"
        />
        <p className="leading-relaxed">
          <strong className="text-[var(--text-primary)]">Privacidade em primeiro lugar:</strong>{' '}
          suas credenciais ficam sob seu controle (BYOK). O Vito acessa saldos, faturas e extratos
          exclusivamente em modo somente leitura para organizar seus gastos e nunca realiza
          transferências, pagamentos ou alterações bancárias.
        </p>
      </div>

      <FinanceProPanels defaultTab="bills" title="Central de Boletos, IRPF & Consultor" />
    </div>
  );
};
