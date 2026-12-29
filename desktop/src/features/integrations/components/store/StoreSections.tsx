import React from 'react';
import { Check } from 'lucide-react';
import { api } from '@/services/api';
import {
  BillingCycle,
  ExportFilterPayload,
  ExportPeriod,
  PrivacyPermissionsState,
  PrivacySettingsState,
  UserSubscriptionState,
} from '@/services/api/system/storeComplianceApi';
import { DEVICE_PERMISSION_ROWS, formatBrl, STORE_PLANS } from './StoreCatalogData';
import { Button } from '@/components/ui/Button';

interface StorePlansViewProps {
  subscription: UserSubscriptionState;
  selectedPlan: 'pro' | 'ultra';
  billing: BillingCycle;
  onSelectPlan: (plan: 'pro' | 'ultra') => void;
  onBillingChange: (cycle: BillingCycle) => void;
  onSubscribed: (sub: UserSubscriptionState) => void;
  onToast: (msg: string) => void;
}

export const StorePlansView: React.FC<StorePlansViewProps> = ({
  subscription,
  selectedPlan,
  billing,
  onSelectPlan,
  onBillingChange,
  onSubscribed,
  onToast,
}) => {
  const isYearly = billing === 'year';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-[var(--bg-surface)] p-4 rounded-2xl border border-[var(--border-hairline)]">
        <div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">Vito Pro e Ultra</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Teste grátis por 7 dias. Cancele quando quiser.
          </p>
        </div>
        <div className="flex rounded-full bg-[var(--bg-surface-alt)] p-1 border border-[var(--border-hairline)]">
          {[
            ['month', 'Mensal'],
            ['year', 'Anual · -30%'],
          ].map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => onBillingChange(id as BillingCycle)}
              className={`px-3 h-7 rounded-full text-xs font-semibold transition-[color,background-color,transform] duration-200 motion-reduce:transition-none ${
                billing === id ? 'bg-[var(--text-primary)] text-[var(--bg-surface)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {STORE_PLANS.map((p) => {
          const selected = selectedPlan === p.id;
          const price = isYearly ? p.yearlyPrice : p.monthlyPrice;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPlan(p.id)}
              className={`text-left p-5 rounded-2xl border-2 transition-[color,background-color,border-color,opacity] duration-200 motion-reduce:transition-none ${
                selected
                  ? 'border-[var(--text-primary)] bg-[var(--bg-surface)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] opacity-85'
              }`}
            >
              <div className="flex items-center justify-between">
                <b className="text-lg font-bold text-[var(--text-primary)]">{p.name}</b>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--emerald)] text-white">
                  {p.badge}
                </span>
              </div>
              <div className="text-2xl font-bold mt-2 tabular-nums text-[var(--text-primary)]">
                {formatBrl(price)}
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {isYearly ? ' /ano' : ' /mês'}
                </span>
              </div>
              <ul className="mt-3 space-y-1.5">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                    <Check size={14} className="text-[var(--emerald)] shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="pri"
          size="md"
          pill
          onClick={async () => {
            const sub = await api.store
              .subscribe(selectedPlan, billing)
              .catch(() => ({ plan: selectedPlan, billing_cycle: billing, status: 'trialing' }));
            onSubscribed(sub);
            onToast(`Teste grátis do Vito ${selectedPlan === 'pro' ? 'Pro' : 'Ultra'} ativado`);
          }}
        >
          {subscription.plan === selectedPlan
            ? `Plano ${selectedPlan.toUpperCase()} ativo`
            : `Testar ${selectedPlan === 'pro' ? 'Pro' : 'Ultra'} por 7 dias grátis`}
        </Button>
        <Button
          variant="outline"
          size="md"
          pill
          onClick={async () => {
            await api.store.restorePurchases().catch(() => {});
            onToast('Verificação de compras concluída');
          }}
        >
          Restaurar compras
        </Button>
      </div>
    </div>
  );
};

interface StorePrivacyViewProps {
  privacy: PrivacySettingsState;
  onPrivacyChange: (next: PrivacySettingsState) => void;
  exportPeriod: ExportPeriod;
  exportFrom: string;
  exportTo: string;
  exportBusy: boolean;
  onExportPeriodChange: (period: ExportPeriod) => void;
  onExportFromChange: (value: string) => void;
  onExportToChange: (value: string) => void;
  onExportBusyChange: (busy: boolean) => void;
  deleteOpen: boolean;
  deleteText: string;
  onDeleteOpenToggle: () => void;
  onDeleteTextChange: (value: string) => void;
  onDeleteConfirm: () => void;
  onToast: (msg: string) => void;
}

export const StorePrivacyView: React.FC<StorePrivacyViewProps> = ({
  privacy,
  onPrivacyChange,
  exportPeriod,
  exportFrom,
  exportTo,
  exportBusy,
  onExportPeriodChange,
  onExportFromChange,
  onExportToChange,
  onExportBusyChange,
  deleteOpen,
  deleteText,
  onDeleteOpenToggle,
  onDeleteTextChange,
  onDeleteConfirm,
  onToast,
}) => {
  const buildFilter = (): ExportFilterPayload | null => {
    const filter: ExportFilterPayload =
      exportPeriod === 'custom'
        ? { period: 'custom', from: exportFrom, to: exportTo }
        : { period: exportPeriod };
    if (filter.period === 'custom' && (!filter.from || !filter.to || filter.from > filter.to)) {
      onToast('Informe um intervalo de datas válido.');
      return null;
    }
    return filter;
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-[var(--blue-bg)] text-xs leading-relaxed text-[var(--text-primary)]">
        Seus dados são criptografados e nunca vendidos. O Vito é uma IA e pode errar: confira informações importantes.
      </div>

      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
        {DEVICE_PERMISSION_ROWS.map((r) => {
          const on = Boolean(privacy.permissions[r.key]);
          return (
            <div key={r.key} className="p-4 flex items-center justify-between gap-4">
              <div>
                <b className="text-sm text-[var(--text-primary)] block">{r.label}</b>
                <span className="text-xs text-[var(--text-secondary)]">{r.desc}</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const next: PrivacySettingsState = {
                    ...privacy,
                    permissions: {
                      ...privacy.permissions,
                      [r.key]: !on,
                    } as PrivacyPermissionsState,
                  };
                  onPrivacyChange(next);
                  await api.store.updatePrivacySettings(next).catch(() => {});
                }}
                className={`w-11 h-6 rounded-full p-0.5 transition-[background-color] duration-200 motion-reduce:transition-none ${
                  on ? 'bg-[var(--emerald)]' : 'bg-[var(--border-hairline)]'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${
                    on ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
        {[
          {
            label: 'Processar com provedores de IA',
            desc: 'Seu texto e voz são enviados a OpenAI, Google ou Anthropic para gerar respostas',
            on: privacy.ai_processing_enabled,
            toggle: async () => {
              const next = { ...privacy, ai_processing_enabled: !privacy.ai_processing_enabled };
              onPrivacyChange(next);
              await api.store.updatePrivacySettings(next).catch(() => {});
            },
          },
          {
            label: 'Análises e diagnósticos',
            desc: 'Dados anônimos para corrigir erros',
            on: privacy.analytics_enabled,
            toggle: async () => {
              const next = { ...privacy, analytics_enabled: !privacy.analytics_enabled };
              onPrivacyChange(next);
              await api.store.updatePrivacySettings(next).catch(() => {});
            },
          },
        ].map((row) => (
          <div key={row.label} className="p-4 flex items-center justify-between gap-4">
            <div>
              <b className="text-sm text-[var(--text-primary)] block">{row.label}</b>
              <span className="text-xs text-[var(--text-secondary)]">{row.desc}</span>
            </div>
            <button
              type="button"
              onClick={row.toggle}
              className={`w-11 h-6 rounded-full p-0.5 transition-[background-color] duration-200 motion-reduce:transition-none ${
                row.on ? 'bg-[var(--emerald)]' : 'bg-[var(--border-hairline)]'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${
                  row.on ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        ))}
      </div>

      <div className="p-4 rounded-2xl bg-[var(--bg-surface-alt)] space-y-3 border border-[var(--border-hairline)]">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Baixar meus dados (LGPD)</p>
          <p className="text-xs text-[var(--text-secondary)]">
            Escolha o período do histórico. Dados atuais da conta sempre entram; segredos são omitidos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {([
            { key: '30d', label: '30 dias' },
            { key: '90d', label: '90 dias' },
            { key: '1y', label: '1 ano' },
            { key: 'custom', label: 'Personalizado' },
            { key: 'all', label: 'Desde o começo' },
          ] as { key: ExportPeriod; label: string }[]).map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => onExportPeriodChange(opt.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-[color,background-color] duration-200 motion-reduce:transition-none ${
                exportPeriod === opt.key
                  ? 'bg-[var(--text-primary)] text-[var(--bg-surface)] border-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {exportPeriod === 'custom' && (
          <div className="flex flex-wrap gap-2">
            <input
              type="date"
              value={exportFrom}
              onChange={(e) => onExportFromChange(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <input
              type="date"
              value={exportTo}
              onChange={(e) => onExportToChange(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
          </div>
        )}
        {exportPeriod === 'all' && (
          <p className="text-xs text-[var(--text-secondary)]">
            Pode gerar um arquivo maior e levar alguns segundos a mais.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            variant="pri"
            size="md"
            pill
            disabled={exportBusy}
            onClick={async () => {
              const filter = buildFilter();
              if (!filter) return;
              onExportBusyChange(true);
              try {
                const link = await api.store.createExportPdfLink(filter);
                window.open(link.downloadUrl, '_blank', 'noopener,noreferrer');
                onToast(`Download do PDF iniciado (${link.filename})`);
              } catch {
                onToast('Não foi possível gerar o PDF agora. Tente novamente.');
              } finally {
                onExportBusyChange(false);
              }
            }}
          >
            {exportBusy ? 'Preparando…' : 'Baixar meus dados (PDF)'}
          </Button>
          <Button
            variant="outline"
            size="md"
            pill
            disabled={exportBusy}
            onClick={async () => {
              const filter = buildFilter();
              if (!filter) return;
              onExportBusyChange(true);
              try {
                const res = await api.store.exportAccountData(filter);
                if (!res?.data) {
                  onToast('Não foi possível exportar seus dados agora. Tente novamente.');
                  return;
                }
                const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                const stamp = new Date().toISOString().slice(0, 10);
                a.href = url;
                a.download = `vito-dados-${stamp}.json`;
                a.click();
                URL.revokeObjectURL(url);
                onToast(`Exportação concluída (vito-dados-${stamp}.json)`);
              } catch {
                onToast('Não foi possível exportar seus dados agora. Tente novamente.');
              } finally {
                onExportBusyChange(false);
              }
            }}
          >
            Exportar JSON (portabilidade)
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          size="md"
          pill
          onClick={onDeleteOpenToggle}
          className="text-[var(--red)] border-[var(--red)]"
        >
          Excluir minha conta
        </Button>
      </div>

      {deleteOpen && (
        <div className="p-4 rounded-2xl bg-[var(--red-bg)] border border-[var(--red)] space-y-3">
          <p className="text-xs font-medium">
            Esta ação remove conversas, agenda, tarefas, bots e integrações em até 30 dias. Digite{' '}
            <b>EXCLUIR</b> para confirmar:
          </p>
          <div className="flex gap-2">
            <input
              value={deleteText}
              onChange={(e) => onDeleteTextChange(e.target.value)}
              placeholder="Digite EXCLUIR"
              className="flex-1 h-10 px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)]"
            />
            <Button
              variant="pri"
              size="sm"
              pill
              disabled={deleteText.trim().toUpperCase() !== 'EXCLUIR'}
              onClick={onDeleteConfirm}
            >
              Confirmar exclusão
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
