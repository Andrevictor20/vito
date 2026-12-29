import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Code2,
  FolderOpen,
  Link2,
  Mail,
  MessageCircle,
  Plug,
} from 'lucide-react';
import type { ComposioCatalogItem, IntegrationProviderSpec } from '@/types';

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

const LOCAL_SVG_ICONS: Array<[string[], string]> = [
  [['whatsapp', 'wa'], 'whatsapp'],
  [['telegram'], 'telegram'],
  [['slack'], 'slack'],
  [['teams'], 'teams'],
  [['outlook'], 'outlook'],
  [['linkedin'], 'linkedin'],
  [['google_meet', 'google meet', 'gmeet'], 'google-meet'],
  [['zoom'], 'zoom'],
  [['fathom'], 'fathom'],
  [['cal.com', 'calcom'], 'calcom'],
  [['google_tasks', 'google tasks'], 'google-tasks'],
  [['todoist'], 'todoist'],
  [['trello'], 'trello'],
  [['notion'], 'notion'],
  [['linear'], 'linear'],
  [['attio'], 'attio'],
  [['onedrive'], 'onedrive'],
  [['figma'], 'figma'],
  [['miro'], 'miro'],
  [['github'], 'github'],
  [['gitlab'], 'gitlab'],
  [['sentry'], 'sentry'],
  [['stripe'], 'stripe'],
  [['supabase'], 'supabase'],
];

const resolveLocalIconUrl = (item: DesktopIntegrationRow): string | null => {
  const key = `${item.id} ${item.name}`.toLowerCase();
  for (const [tokens, slug] of LOCAL_SVG_ICONS) {
    if (tokens.some((tok) => key === tok || key.includes(tok))) {
      const base = (import.meta as { env?: Record<string, string> }).env?.BASE_URL || '/app/';
      return `${base.replace(/\/$/, '')}/icons/${slug}.svg`;
    }
  }
  return null;
};

const AppLogo: React.FC<{ item: DesktopIntegrationRow; size?: number }> = ({ item, size = 22 }) => {
  const [failed, setFailed] = useState(false);
  const iconSize = Math.max(14, size - 2);
  const localSrc = resolveLocalIconUrl(item);
  const src = localSrc || (!failed && item.logo ? item.logo : null);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={item.name}
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
        className="rounded-md object-contain shrink-0"
      />
    );
  }
  const key = `${item.id} ${item.name}`.toLowerCase();
  if (item.id === 'wa' || key.includes('whatsapp')) {
    return <MessageCircle size={iconSize} className="text-[var(--emerald)] shrink-0" />;
  }
  if (key.includes('gmail') || key.includes('mail') || key.includes('e-mail')) {
    return <Mail size={iconSize} className="text-[var(--coral)] shrink-0" />;
  }
  if (key.includes('gcal') || key.includes('calendar') || key.includes('agenda')) {
    return <Calendar size={iconSize} className="text-[var(--sky)] shrink-0" />;
  }
  if (key.includes('drive') || key.includes('arquiv') || key.includes('dropbox') || key.includes('onedrive')) {
    return <FolderOpen size={iconSize} className="text-[var(--sky)] shrink-0" />;
  }
  if (key.includes('github') || key.includes('gitlab') || key.includes('linear') || key.includes('dev')) {
    return <Code2 size={iconSize} className="text-[var(--text-primary)] shrink-0" />;
  }
  if (item.provider || item.composio) {
    return <Link2 size={iconSize} className="text-[var(--text-secondary)] shrink-0" />;
  }
  return <Plug size={iconSize} className="text-[var(--text-secondary)] shrink-0" />;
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
    <div
      key={it.id}
      className="vito-card !p-4 flex flex-col gap-2.5 transition-[color,background-color,transform] duration-200 motion-reduce:transition-none hover:-translate-y-0.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="w-11 h-11 rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
          <AppLogo item={it} size={22} />
        </div>
        {renderAction(it)}
      </div>
      <div className="min-w-0">
        <b className="text-[13.5px] font-semibold text-[var(--text-primary)] block truncate">{it.name}</b>
        <span className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">{it.desc}</span>
      </div>
    </div>
  );

  if (q) {
    return (
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Resultados ({filtered.length})
        </h3>
        {filtered.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">{filtered.map(renderCard)}</div>
        ) : (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 text-xs text-[var(--text-secondary)]">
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
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Conectadas ({connectedItems.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {connectedItems.map((it) => (
              <div
                key={it.id}
                className="px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]"
              >
                <span className="w-5 h-5 rounded-md bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
                  <AppLogo item={it} size={13} />
                </span>
                <span>{it.name}</span>
                <span className="w-2 h-2 rounded-full bg-[var(--emerald)]" />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">Populares</h3>
        <div className="grid grid-cols-3 gap-3">{popularItems.map(renderCard)}</div>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Explorar por categoria ({grouped.length} {grouped.length === 1 ? 'grupo' : 'grupos'})
        </h3>
        <div className="space-y-2">
          {grouped.map(({ name, list }) => {
            const isOpen = Boolean(expandedCats[name]);
            return (
              <div
                key={name}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedCats((prev) => ({ ...prev, [name]: !prev[name] }))}
                  className="w-full p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--bg-surface-alt)] transition-[color,background-color,transform] duration-200 motion-reduce:transition-none"
                >
                  <div className="text-left">
                    <b className="text-sm text-[var(--text-primary)] block">{name}</b>
                    <span className="text-xs text-[var(--text-secondary)]">
                      {list.length} {list.length === 1 ? 'app' : 'apps'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1">
                      {list.slice(0, 4).map((p) => (
                        <div
                          key={p.id}
                          className="w-6 h-6 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] flex items-center justify-center"
                        >
                          <AppLogo item={p} size={14} />
                        </div>
                      ))}
                    </div>
                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </div>
                </button>
                {isOpen && (
                  <div className="p-3 grid grid-cols-2 gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]">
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
