import React, { useState } from 'react';
import { Sparkles, Plus, Send, Check, Lock } from 'lucide-react';
import { ACTION_CATALOG, BotAppStatus, BotTemplate, SkillPackage } from '../types/routine';
import { RoutineIconBadge } from './RoutineIconBadge';
import { getAppMeta } from './routineHelpers';

type CatalogFilter = 'all' | 'interests' | 'finance' | 'communication' | 'projects';

const CATALOG_FILTERS: ReadonlyArray<{ id: CatalogFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'interests', label: 'Interesses' },
  { id: 'finance', label: 'Finanças' },
  { id: 'communication', label: 'Comunicação' },
  { id: 'projects', label: 'Rotina & Projetos' },
];

function matchesFilter(tpl: BotTemplate, filter: CatalogFilter): boolean {
  if (filter === 'all') return true;
  const hay = `${tpl.category} ${tpl.name} ${tpl.goal}`.toLowerCase();
  switch (filter) {
    case 'interests':
      return /passag|voo|pre[çc]o|promo|oferta|jogo|not[íi]cia|edital|concurso/.test(hay);
    case 'finance':
      return /finan|gasto|cobran|boleto|fatura|conta|or[çc]amento/.test(hay);
    case 'communication':
      return /comunica|follow|mensag|e-mail|gmail|whatsapp|resposta/.test(hay);
    case 'projects':
      return /projeto|trello|prazo|rotina|sair|agenda|compromisso/.test(hay);
  }
}

interface BotCatalogTabProps {
  templates: BotTemplate[];
  apps?: BotAppStatus[];
  skills?: SkillPackage[];
  onCreateFromScratch: () => void;
  onSelectTemplate: (template: BotTemplate) => void;
  onSelectSkill?: (skill: SkillPackage) => void;
  onSuggestApp: (name: string, reason: string) => Promise<void>;
}

export const BotCatalogTab: React.FC<BotCatalogTabProps> = ({
  templates,
  apps = [],
  onCreateFromScratch,
  onSelectTemplate,
  onSuggestApp,
}) => {
  const [filter, setFilter] = useState<CatalogFilter>('all');
  const [showSuggest, setShowSuggest] = useState(false);
  const [appName, setAppName] = useState('');
  const [appReason, setAppReason] = useState('');
  const [suggestSent, setSuggestSent] = useState(false);
  const filteredTemplates = templates.filter((tpl) => matchesFilter(tpl, filter));

  const handleSuggest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appName.trim()) return;
    await onSuggestApp(appName.trim(), appReason.trim());
    setAppName('');
    setAppReason('');
    setSuggestSent(true);
    setTimeout(() => {
      setSuggestSent(false);
      setShowSuggest(false);
    }, 1800);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {/* Filtros do Catálogo */}
        <div className="flex flex-wrap gap-1.5">
          {CATALOG_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                filter === f.id
                  ? 'bg-[var(--ink)] text-[var(--bg)]'
                  : 'bg-[var(--surf)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Card destaque: Criar rotina do zero com o Vito */}
        <button
          type="button"
          onClick={onCreateFromScratch}
          className="w-full text-left p-4 rounded-2xl border border-dashed border-[var(--blue)]/40 bg-[var(--blue-bg)]/50 hover:bg-[var(--blue-bg)] transition-colors flex items-center gap-3.5"
        >
          <RoutineIconBadge icon="auto-awesome" color="blue" size="md" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-[var(--ink)] flex items-center gap-1.5">
              Criar rotina do zero com o Vito
              <Sparkles size={14} className="text-[var(--blue)]" />
            </div>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Descreva o que deseja acompanhar e defina os canais.
            </p>
          </div>
        </button>

        {/* Grade unificada de Rotinas Prontas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredTemplates.map((tpl) => {
            const reqApps = Array.from(
              new Set(
                (tpl.actions || [])
                  .map((k) => ACTION_CATALOG.find((a) => a.action_key === k)?.app_key)
                  .filter((k): k is string => Boolean(k) && k !== 'vito' && k !== 'web')
              )
            );
            const missingCount = reqApps.filter((k) => {
              const st = apps.find((a) => a.app_key === k);
              return st ? !st.connected : true;
            }).length;

            return (
              <button
                key={tpl.key}
                type="button"
                onClick={() => onSelectTemplate(tpl)}
                className="text-left p-4 rounded-2xl border border-[var(--line)] bg-[var(--bg)] hover:border-[var(--ink)]/50 transition-[color,background-color,border-color,opacity] flex items-start gap-3"
              >
                <RoutineIconBadge icon={tpl.icon} color={tpl.color} category={tpl.category} size="md" />
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    {tpl.category}
                  </span>
                  <h4 className="text-sm font-bold text-[var(--ink)] truncate">{tpl.name}</h4>
                  <p className="text-xs text-[var(--muted)] mt-1 line-clamp-2">{tpl.goal}</p>
                  {reqApps.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {missingCount === 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--green-bg)] text-[var(--acc)] text-[10px] font-bold">
                          <Check size={10} /> Conectado
                        </span>
                      ) : (
                        reqApps.map((ak) => {
                          const st = apps.find((a) => a.app_key === ak);
                          const ok = st ? st.connected : false;
                          return (
                            <span
                              key={ak}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                ok
                                  ? 'bg-[var(--green-bg)] text-[var(--acc)]'
                                  : 'bg-[var(--orange-bg)] text-[var(--orange)]'
                              }`}
                            >
                              {ok ? <Check size={10} /> : <Lock size={10} />}
                              {getAppMeta(ak).label} {ok ? 'Conectado' : 'Conectar'}
                            </span>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rodapé: Sugerir um app */}
      <div className="pt-2 border-t border-[var(--line)]">
        {!showSuggest ? (
          <button
            type="button"
            onClick={() => setShowSuggest(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] transition-colors"
          >
            <Plus size={14} />
            Sugerir um app para integrar às rotinas
          </button>
        ) : (
          <form onSubmit={handleSuggest} className="p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surf)] space-y-2.5">
            <div className="text-xs font-bold text-[var(--ink)]">Sugerir novo app</div>
            <input
              type="text"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              placeholder="Nome do app (ex: Notion, Slack)"
              className="w-full px-3 py-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] text-xs text-[var(--ink)]"
              required
            />
            <input
              type="text"
              value={appReason}
              onChange={(e) => setAppReason(e.target.value)}
              placeholder="Como você gostaria de usar em uma rotina?"
              className="w-full px-3 py-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] text-xs text-[var(--ink)]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSuggest(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-xs font-semibold"
              >
                <Send size={12} />
                {suggestSent ? 'Enviado!' : 'Enviar sugestão'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
