import { useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  MessageSquare,
  Repeat,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';

type TabId = 'conversa' | 'planos' | 'financas' | 'rotinas';

const TABS: { id: TabId; label: string; icon: typeof MessageSquare }[] = [
  { id: 'conversa', label: 'Conversa', icon: MessageSquare },
  { id: 'planos', label: 'Planos', icon: CalendarCheck },
  { id: 'financas', label: 'Finanças', icon: Wallet },
  { id: 'rotinas', label: 'Rotinas', icon: Repeat },
];

export default function HeroAppDemo() {
  const [activeTab, setActiveTab] = useState<TabId>('conversa');

  return (
    <div className="mx-auto mt-10 w-full max-w-5xl rounded-card border border-hairline bg-surface shadow-soft overflow-hidden">
      {/* Barra superior estilo Linear */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface-alt/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-hairline" />
          <span className="h-2.5 w-2.5 rounded-full bg-hairline" />
          <span className="h-2.5 w-2.5 rounded-full bg-hairline" />
          <span className="ml-2 font-mono text-xs text-ink-muted">vito — workspace local</span>
        </div>
        <div role="tablist" aria-label="Visualizações do Vito" className="flex flex-wrap items-center gap-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  active
                    ? 'bg-accent text-on-accent'
                    : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Área de 3 painéis */}
      <div className="grid grid-cols-1 md:grid-cols-12 min-h-[300px]">
        {/* Painel esquerdo — navegação compacta */}
        <aside className="hidden md:flex md:col-span-3 flex-col justify-between border-r border-hairline bg-surface-alt/40 p-4">
          <div className="space-y-1">
            <p className="px-2 pb-2 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              Hoje · 29 dez
            </p>
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors duration-150 ${
                    active
                      ? 'bg-surface text-ink font-medium shadow-sm border border-hairline'
                      : 'text-ink-secondary hover:bg-surface-hover hover:text-ink border border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink-secondary">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ink" />
            <span>Self-hosted · HITL ativo</span>
          </div>
        </aside>

        {/* Painel central — conteúdo da aba */}
        <div className="md:col-span-6 p-5 sm:p-6">
          {activeTab === 'conversa' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-hairline bg-surface-alt px-4 py-3 text-sm text-ink">
                “Resume os pontos da call de produto e sugere uma resposta para o Rafael no WhatsApp.”
              </div>
              <div className="rounded-lg border border-hairline bg-surface p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Vito · rascunho aguardando confirmação</span>
                </div>
                <p className="text-sm leading-relaxed text-ink">
                  Três decisões fechadas: priorizar onboarding local, manter Pluggy em leitura e publicar
                  a documentação em português nesta semana.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <span className="rounded-full border border-hairline bg-surface-alt px-2.5 py-1 text-xs text-ink-secondary">
                    Aprovar envio
                  </span>
                  <span className="rounded-full border border-hairline px-2.5 py-1 text-xs text-ink-muted">
                    Editar rascunho
                  </span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'planos' && (
            <div className="space-y-3">
              <p className="font-mono text-xs text-ink-muted">BLOCOS DE HOJE</p>
              {[
                { time: '09:00', title: 'Revisar PR da API local', tag: 'Foco' },
                { time: '11:30', title: 'Alinhamento rápido com design', tag: 'Agenda' },
                { time: '15:00', title: 'Atualizar backup no Raspberry Pi', tag: 'Infra' },
              ].map((item) => (
                <div
                  key={item.time}
                  className="flex items-center justify-between gap-3 rounded-lg border border-hairline bg-surface-alt/60 px-3.5 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-ink-muted tabular-nums shrink-0">{item.time}</span>
                    <span className="text-sm font-medium text-ink truncate">{item.title}</span>
                  </div>
                  <span className="rounded-full border border-hairline bg-surface px-2 py-0.5 text-[11px] text-ink-secondary shrink-0">
                    {item.tag}
                  </span>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'financas' && (
            <div className="space-y-4">
              <p className="font-mono text-xs text-ink-muted">RESUMO DO MÊS (LEITURA)</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-hairline bg-surface-alt/60 p-3.5">
                  <p className="text-xs text-ink-secondary">Entradas</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-emerald">
                    R$ 8.420<sup className="text-xs font-normal">,50</sup>
                  </p>
                </div>
                <div className="rounded-lg border border-hairline bg-surface-alt/60 p-3.5">
                  <p className="text-xs text-ink-secondary">Saídas</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
                    R$ 3.190<sup className="text-xs font-normal">,00</sup>
                  </p>
                </div>
              </div>
              <div className="rounded-lg border border-hairline px-3.5 py-2.5 text-xs text-ink-secondary">
                Conectado via Pluggy BYOK em modo somente leitura. Nenhuma movimentação é executada.
              </div>
            </div>
          )}

          {activeTab === 'rotinas' && (
            <div className="space-y-3">
              <p className="font-mono text-xs text-ink-muted">ROTINAS ATIVAS</p>
              {[
                { label: 'Resumo matinal da agenda', freq: 'Diário · 08:00' },
                { label: 'Revisão semanal de pendências', freq: 'Sexta · 17:00' },
                { label: 'Checagem de faturas próximas', freq: 'Todo dia 05' },
              ].map((r) => (
                <div
                  key={r.label}
                  className="flex items-center justify-between gap-3 rounded-lg border border-hairline bg-surface-alt/60 px-3.5 py-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-ink-secondary" />
                    <span className="text-sm text-ink truncate">{r.label}</span>
                  </div>
                  <span className="font-mono text-[11px] text-ink-muted shrink-0">{r.freq}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Painel direito — contexto vivo */}
        <aside className="hidden md:flex md:col-span-3 flex-col gap-3 border-l border-hairline bg-surface-alt/30 p-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">Contexto</p>
          <div className="rounded-lg border border-hairline bg-surface p-3 space-y-1">
            <p className="text-xs font-medium text-ink">Aprovações HITL</p>
            <p className="text-xs text-ink-secondary">1 rascunho de mensagem aguardando seu ok.</p>
          </div>
          <div className="rounded-lg border border-hairline bg-surface p-3 space-y-1">
            <p className="text-xs font-medium text-ink">Privacidade</p>
            <p className="text-xs text-ink-secondary">Memória armazenada no seu servidor local.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
