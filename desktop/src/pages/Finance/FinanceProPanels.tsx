import React, { useEffect, useState } from 'react';
import { Check, Copy, Landmark, ReceiptText, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../../services/api';

const fmtBRL = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);

type ProTab = 'wealth' | 'bills' | 'tax_leaks' | 'advisor';

export const FinanceProPanels: React.FC = () => {
  const [tab, setTab] = useState<ProTab>('wealth');
  const [wealth, setWealth] = useState<{ net_worth: number; investments_total: number; liabilities_total: number; emergency_fund_months: number } | null>(null);
  const [bills, setBills] = useState<Array<{ id: string; title: string; amount: number; due_date: string; status: string; barcode_line?: string; pix_copy_paste?: string }>>([]);
  const [leaks, setLeaks] = useState<{ total_12m: number; groups: Array<{ group: string; total: number; count: number }> } | null>(null);
  const [tax, setTax] = useState<{ year: number; total_deductible: number; missing_receipts: number } | null>(null);
  const [raiox, setRaiox] = useState<{ savings_rate_pct: number; net_savings: number; limits_met: number; limits_breached: number; recommended_action: string } | null>(null);
  const [copiedId, setCopiedId] = useState('');

  const [buyAmount, setBuyAmount] = useState('');
  const [buyInstallments, setBuyInstallments] = useState(1);
  const [buyCategory, setBuyCategory] = useState('');
  const [buyRes, setBuyRes] = useState<{ verdict: string; summary: string; safe_to_spend_before: number; safe_to_spend_after: number } | null>(null);

  const loadPro = async () => {
    const [w, b, l, t, r] = await Promise.allSettled([
      api.finance.getWealthSummary(),
      api.finance.listPayableBills(),
      api.finance.getLeaksAudit(),
      api.finance.getTaxSummary(new Date().getFullYear()),
      api.finance.getFinanceRaioX(),
    ]);
    if (w.status === 'fulfilled') setWealth(w.value);
    if (b.status === 'fulfilled') setBills(b.value);
    if (l.status === 'fulfilled') setLeaks(l.value);
    if (t.status === 'fulfilled') setTax(t.value);
    if (r.status === 'fulfilled') setRaiox(r.value);
  };

  useEffect(() => {
    void loadPro();
  }, []);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(buyAmount.replace(',', '.'));
    if (Number.isNaN(amt) || amt <= 0) return;
    const res = await api.finance.evaluateCanIBuy(amt, buyInstallments, buyCategory);
    setBuyRes(res);
  };

  return (
    <div className="v5-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-[var(--fin)]" />
          <h2 className="font-semibold">Vito Finance Pro</h2>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ['wealth', 'Patrimônio'],
              ['bills', 'Boletos'],
              ['tax_leaks', 'IRPF & Vazamentos'],
              ['advisor', 'Posso comprar? & Raio-X'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3 py-1 rounded-full border ${
                tab === k
                  ? 'border-[var(--fin)] bg-[var(--fin-bg)] text-[var(--fin)] font-medium'
                  : 'border-[var(--line)] text-[var(--muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'wealth' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl border border-[var(--line)]">
            <div className="text-xs text-[var(--muted)] flex items-center gap-1"><Landmark size={13} /> Patrimônio Líquido</div>
            <div className="text-xl font-semibold tabular-nums mt-1">{fmtBRL(wealth?.net_worth ?? 0)}</div>
          </div>
          <div className="p-3.5 rounded-xl border border-[var(--line)]">
            <div className="text-xs text-[var(--muted)]">Investimentos</div>
            <div className="text-xl font-semibold tabular-nums text-emerald-500 mt-1">{fmtBRL(wealth?.investments_total ?? 0)}</div>
          </div>
          <div className="p-3.5 rounded-xl border border-[var(--line)]">
            <div className="text-xs text-[var(--muted)]">Reserva de Emergência</div>
            <div className="text-xl font-semibold tabular-nums mt-1">{(wealth?.emergency_fund_months ?? 0).toFixed(1)} meses</div>
          </div>
        </div>
      )}

      {tab === 'bills' && (
        <div className="space-y-2">
          {bills.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Nenhum boleto cadastrado no radar.</p>
          ) : (
            bills.slice(0, 10).map((b) => (
              <div key={b.id} className="p-3 rounded-xl border border-[var(--line)] flex items-center justify-between gap-3 text-sm">
                <div>
                  <div className="font-medium">{b.title}</div>
                  <div className="text-xs text-[var(--muted)]">Vence em {b.due_date} · {b.status}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">{fmtBRL(b.amount)}</span>
                  {(b.barcode_line || b.pix_copy_paste) && (
                    <button
                      onClick={() => {
                        void navigator.clipboard?.writeText(b.barcode_line || b.pix_copy_paste || '');
                        setCopiedId(b.id);
                        setTimeout(() => setCopiedId(''), 1500);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[var(--line)] text-xs flex items-center gap-1"
                    >
                      <Copy size={12} /> {copiedId === b.id ? 'Copiado' : 'Código'}
                    </button>
                  )}
                  {b.status !== 'PAID' && (
                    <button
                      onClick={() => void api.finance.markPayableBillPaid(b.id).then(() => void loadPro())}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 text-xs flex items-center gap-1"
                    >
                      <Check size={12} /> Pago
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'tax_leaks' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl border border-[var(--line)] space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs text-[var(--muted)] flex items-center gap-1"><ReceiptText size={13} /> Pasta IRPF ({tax?.year})</div>
              <button
                type="button"
                onClick={() => {
                  const yr = tax?.year ?? new Date().getFullYear();
                  void api.finance.downloadTaxExportZip(yr).then((blob) => {
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `irpf_${yr}.zip`;
                    a.click();
                    URL.revokeObjectURL(url);
                  });
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--surf)] border border-[var(--line)] text-xs font-medium"
              >
                Exportar ZIP + CSV
              </button>
            </div>
            <div className="text-xl font-semibold tabular-nums">{fmtBRL(tax?.total_deductible ?? 0)}</div>
            <div className="text-xs text-[var(--muted)]">{tax?.missing_receipts ?? 0} recibo(s) pendente(s)</div>
          </div>
          <div className="p-4 rounded-xl border border-[var(--line)] space-y-1">
            <div className="text-xs text-[var(--muted)] flex items-center gap-1"><ShieldCheck size={13} /> Vazamentos (12M)</div>
            <div className="text-xl font-semibold tabular-nums text-rose-500">{fmtBRL(leaks?.total_12m ?? 0)}</div>
            <div className="text-xs text-[var(--muted)]">
              {(leaks?.groups ?? []).map((g) => `${g.group}: ${fmtBRL(g.total)}`).join(' · ') || 'Sem tarifas ou juros detectados'}
            </div>
          </div>
        </div>
      )}

      {tab === 'advisor' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleSimulate(e)} className="flex flex-wrap gap-2 items-end">
            <input
              value={buyAmount}
              onChange={(e) => setBuyAmount(e.target.value)}
              placeholder="Valor (R$)"
              className="w-32 px-3 py-2 rounded-lg bg-[var(--surf)] border border-[var(--line)] text-sm"
            />
            <select
              value={buyInstallments}
              onChange={(e) => setBuyInstallments(Number(e.target.value))}
              className="px-3 py-2 rounded-lg bg-[var(--surf)] border border-[var(--line)] text-sm"
            >
              {[1, 2, 3, 6, 10, 12].map((n) => (
                <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>
              ))}
            </select>
            <input
              value={buyCategory}
              onChange={(e) => setBuyCategory(e.target.value)}
              placeholder="Categoria (opcional)"
              className="flex-1 min-w-[160px] px-3 py-2 rounded-lg bg-[var(--surf)] border border-[var(--line)] text-sm"
            />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[var(--fin)] text-black text-sm font-semibold">
              Simular compra
            </button>
          </form>

          {buyRes && (
            <div className="p-3.5 rounded-xl border border-[var(--line)] text-sm space-y-1">
              <div className="font-semibold">Veredito: {buyRes.verdict}</div>
              <div>{buyRes.summary}</div>
              <div className="text-xs text-[var(--muted)]">
                Livre por dia: {fmtBRL(buyRes.safe_to_spend_before)} → {fmtBRL(buyRes.safe_to_spend_after)}/dia
              </div>
            </div>
          )}

          {raiox && (
            <div className="p-3.5 rounded-xl border border-[var(--line)] text-sm space-y-1">
              <div className="font-semibold">Raio-X Mensal · Poupança {raiox.savings_rate_pct.toFixed(1)}% ({fmtBRL(raiox.net_savings)})</div>
              <div className="text-xs text-[var(--muted)]">
                Limites: {raiox.limits_met} cumpridos / {raiox.limits_breached} estourados · {raiox.recommended_action}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
