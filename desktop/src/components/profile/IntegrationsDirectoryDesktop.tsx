import React, { useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronRight, Link2 } from 'lucide-react';
import type { ComposioCatalogItem, IntegrationProviderSpec } from '../../types';

export interface DesktopIntegrationRow {
  id: string;
  name: string;
  desc: string;
  category: string;
  connected: boolean;
  logo?: string;
  provider?: IntegrationProviderSpec;
  composio?: ComposioCatalogItem;
}

const POPULAR_IDS = [
  'gcal',
  'composio_googlecalendar',
  'composio_gmail',
  'wa',
  'composio_fathom',
  'composio_notion',
  'composio_slack',
  'composio_googledrive',
  'composio_github',
  'composio_todoist',
];

const CATEGORY_ORDER = [
  'Essenciais',
  'Reuniões & Agenda',
  'Projetos & Tarefas',
  'Arquivos & Nuvem',
  'Comunicação & Social',
  'Design, Vendas & Dev',
];

const AppLogo: React.FC<{ item: DesktopIntegrationRow; size?: number }> = ({ item, size = 18 }) => {
  const [failed, setFailed] = useState(false);
  if (item.logo && !failed) {
    return (
      <img
        src={item.logo}
        alt={item.name}
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
        className="rounded object-contain shrink-0"
      />
    );
  }
  if (item.provider || item.composio) {
    return <Link2 size={Math.max(12, size - 2)} className="text-[var(--blue)] shrink-0" />;
  }
  return <Calendar size={Math.max(12, size - 2)} className="text-[var(--blue)] shrink-0" />;
};

interface IntegrationsDirectoryDesktopProps {
  items: DesktopIntegrationRow[];
  query: string;
  renderAction: (item: DesktopIntegrationRow) => React.ReactNode;
}

export const IntegrationsDirectoryDesktop: React.FC<IntegrationsDirectoryDesktopProps> = ({
  items,
  query,
  renderAction,
}) => {
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});
  const q = query.trim().toLowerCase();

  const filtered = useMemo(
    () => (!q ? items : items.filter((x) => `${x.name} ${x.desc} ${x.category}`.toLowerCase().includes(q))),
    [items, q]
  );
  const connectedItems = useMemo(() => items.filter((x) => x.connected), [items]);
  const popularItems = useMemo(() => {
    const byId = new Map(items.map((it) => [it.id, it]));
    return POPULAR_IDS.map((id) => byId.get(id)).filter((x): x is DesktopIntegrationRow => Boolean(x));
  }, [items]);
  const grouped = useMemo(() => {
    const buckets = new Map<string, DesktopIntegrationRow[]>();
    for (const it of items) {
      const cat = CATEGORY_ORDER.includes(it.category) ? it.category : 'Essenciais';
      buckets.set(cat, [...(buckets.get(cat) || []), it]);
    }
    return CATEGORY_ORDER.filter((c) => (buckets.get(c)?.length || 0) > 0).map((name) => ({
      name,
      list: buckets.get(name) || [],
    }));
  }, [items]);

  const renderCard = (it: DesktopIntegrationRow) => (
    <div key={it.id} className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--line)] flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="w-8 h-8 rounded-xl bg-white border border-black/10 flex items-center justify-center shrink-0">
          <AppLogo item={it} size={18} />
        </div>
        {renderAction(it)}
      </div>
      <div className="min-w-0">
        <b className="text-sm block truncate">{it.name}</b>
        <span className="text-xs text-[var(--muted)] line-clamp-2">{it.desc}</span>
      </div>
    </div>
  );

  if (q) {
    return (
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
          Resultados ({filtered.length})
        </h3>
        {filtered.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">{filtered.map(renderCard)}</div>
        ) : (
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--line)] p-4 text-xs text-[var(--muted)]">
            Nenhuma integração encontrada.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {connectedItems.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
            Conectadas ({connectedItems.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {connectedItems.map((it) => (
              <div
                key={it.id}
                className="px-3 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--line)] flex items-center gap-2 text-xs font-semibold"
              >
                <span className="w-5 h-5 rounded-md bg-white border border-black/10 flex items-center justify-center shrink-0">
                  <AppLogo item={it} size={13} />
                </span>
                <span>{it.name}</span>
                <span className="w-2 h-2 rounded-full bg-[var(--acc)]" />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Populares</h3>
        <div className="grid grid-cols-3 gap-3">{popularItems.map(renderCard)}</div>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
          Explorar por categoria ({grouped.length} grupos)
        </h3>
        <div className="space-y-2">
          {grouped.map(({ name, list }) => {
            const isOpen = Boolean(expandedCats[name]);
            return (
              <div key={name} className="rounded-2xl bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedCats((prev) => ({ ...prev, [name]: !prev[name] }))}
                  className="w-full p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--surf)]/50 transition-colors"
                >
                  <div className="text-left">
                    <b className="text-sm block">{name}</b>
                    <span className="text-xs text-[var(--muted)]">{list.length} apps</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1">
                      {list.slice(0, 4).map((p) => (
                        <div key={p.id} className="w-6 h-6 rounded-lg bg-white border border-black/10 flex items-center justify-center">
                          <AppLogo item={p} size={14} />
                        </div>
                      ))}
                    </div>
                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </div>
                </button>
                {isOpen && (
                  <div className="p-3 grid grid-cols-2 gap-3 border-t border-[var(--line)] bg-[var(--surf)]/30">
                    {list.map(renderCard)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
