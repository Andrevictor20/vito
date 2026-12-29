import React, { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/services/api';
import { MemoriesResponse } from '@/services/api/chat/memoriesApi';
import { Button } from '@/components/ui/Button';
import { ResetMemoriesConfirm } from './ResetMemoriesConfirm';

type MemTab = 'themes' | 'episodes' | 'facts';

export const MemoryPanel: React.FC = () => {
  const [data, setData] = useState<MemoriesResponse>({ themes: [], episodes: [], facts: [] });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<MemTab>('themes');
  const [adding, setAdding] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [factCat, setFactCat] = useState('Preferência');
  const [factText, setFactText] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const handleResetMemories = async (confirmation: string) => {
    await api.memoriesApi.resetAllMemories(confirmation);
    setData({ themes: [], episodes: [], facts: [] });
    setConfirmingReset(false);
    setResetSuccess(true);
  };

  useEffect(() => {
    setLoading(true);
    api.memoriesApi
      .listMemories()
      .then((res) => setData(res || { themes: [], episodes: [], facts: [] }))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSaveFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factText.trim()) return;
    const newFact = {
      id: `f_${Date.now()}`,
      user_id: 'me',
      category: factCat.trim() || 'Preferência',
      content: factText.trim(),
      source: 'manual',
      confidence: 1,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setData((prev) => ({ ...prev, facts: [newFact, ...prev.facts] }));
    setFactText('');
    setAdding(false);
    setTab('facts');
    await api.request('/api/v1/memories/facts', {
      method: 'POST',
      body: JSON.stringify({ category: newFact.category, content: newFact.content }),
    }).catch(() => {});
  };

  const activeItems =
    tab === 'themes' ? data.themes : tab === 'episodes' ? data.episodes : data.facts;

  const virtualizer = useVirtualizer({
    count: activeItems.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => (tab === 'facts' ? 76 : 104),
    overscan: 6,
  });

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [tab]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Memória do Vito</h2>
          <p className="text-xs text-[var(--muted)]">O que o Vito sabe sobre mim</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setResetSuccess(false);
              setConfirmingReset((v) => !v);
            }}
            className="text-xs font-medium text-[var(--muted)] hover:text-[var(--red)] transition-colors px-2 py-1"
          >
            Resetar memórias
          </button>
          <Button variant="pri" size="sm" pill onClick={() => setAdding((v) => !v)} leftIcon={<Plus size={14} />}>
            Novo fato
          </Button>
        </div>
      </div>

      {resetSuccess && (
        <p className="text-xs text-[var(--acc)] font-medium">
          Memórias resetadas.
        </p>
      )}

      {confirmingReset && (
        <ResetMemoriesConfirm
          onConfirm={handleResetMemories}
          onCancel={() => setConfirmingReset(false)}
        />
      )}

      {adding && (
        <form onSubmit={handleSaveFact} className="p-4 rounded-2xl bg-[var(--bg)] border border-[var(--line)] space-y-2.5">
          <div className="flex gap-2">
            <input
              value={factCat}
              onChange={(e) => setFactCat(e.target.value)}
              placeholder="Categoria"
              className="w-40 h-9 px-3 rounded-xl border border-[var(--line)] bg-[var(--surf)] text-xs"
            />
            <input
              value={factText}
              onChange={(e) => setFactText(e.target.value)}
              placeholder="Ex.: Não marcar reuniões às sextas depois das 16h"
              className="flex-1 h-9 px-3 rounded-xl border border-[var(--line)] bg-[var(--surf)] text-xs"
            />
          </div>
          <Button variant="pri" size="sm" pill type="submit">
            Salvar na memória
          </Button>
        </form>
      )}

      <div className="flex rounded-full bg-[var(--bg)] p-1 border border-[var(--line)] w-fit">
        {(
          [
            ['themes', `Temas (${data.themes.length})`],
            ['episodes', `Episódios (${data.episodes.length})`],
            ['facts', `Fatos (${data.facts.length})`],
          ] as Array<[MemTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 h-8 rounded-full text-xs font-semibold ${
              tab === id ? 'bg-[var(--ink)] text-[var(--bg)]' : 'text-[var(--muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-xs text-[var(--muted)]">Carregando memórias…</p>
      ) : activeItems.length === 0 ? (
        <p className="text-xs text-[var(--muted)]">
          {tab === 'themes'
            ? 'Nenhum resumo temático consolidado ainda.'
            : tab === 'episodes'
              ? 'Nenhum episódio registrado ainda.'
              : 'Nenhum fato atômico aprendido ainda.'}
        </p>
      ) : (
        <div
          ref={scrollContainerRef}
          className="max-h-[480px] overflow-y-auto pr-1"
        >
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const style: React.CSSProperties = {
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${virtualRow.start}px)`,
              };

              if (tab === 'themes') {
                const t = data.themes[virtualRow.index];
                if (!t) return null;
                return (
                  <div key={t.id} data-index={virtualRow.index} ref={virtualizer.measureElement} style={style} className="pb-2.5">
                    <div className="p-4 rounded-2xl bg-[var(--bg)] border border-[var(--border-hairline)]">
                      <div className="flex items-center justify-between gap-2">
                        <b className="text-sm">{t.theme_title}</b>
                        <button
                          type="button"
                          onClick={() => {
                            setData((p) => ({ ...p, themes: p.themes.filter((x) => x.theme_slug !== t.theme_slug) }));
                            api.memoriesApi.deleteThematicSummary(t.theme_slug).catch(() => {});
                          }}
                          className="text-[var(--muted)] hover:text-[var(--red)] shrink-0"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <p className="text-xs text-[var(--muted)] mt-1">{t.consolidated_summary}</p>
                    </div>
                  </div>
                );
              }

              if (tab === 'episodes') {
                const ep = data.episodes[virtualRow.index];
                if (!ep) return null;
                return (
                  <div key={ep.id} data-index={virtualRow.index} ref={virtualizer.measureElement} style={style} className="pb-2.5">
                    <div className="p-4 rounded-2xl bg-[var(--bg)] border border-[var(--border-hairline)]">
                      <div className="flex items-center justify-between gap-2">
                        <b className="text-sm">{ep.title}</b>
                        <button
                          type="button"
                          onClick={() => {
                            setData((p) => ({ ...p, episodes: p.episodes.filter((x) => x.id !== ep.id) }));
                            api.memoriesApi.deleteEpisode(ep.id).catch(() => {});
                          }}
                          className="text-[var(--muted)] hover:text-[var(--red)] shrink-0"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <p className="text-xs text-[var(--muted)] mt-1">{ep.narrative_summary}</p>
                    </div>
                  </div>
                );
              }

              const f = data.facts[virtualRow.index];
              if (!f) return null;
              return (
                <div key={f.id} data-index={virtualRow.index} ref={virtualizer.measureElement} style={style} className="pb-2">
                  <div className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase text-[var(--blue)]">{f.category}</span>
                      <b className="block text-sm font-medium">{f.content}</b>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setData((p) => ({ ...p, facts: p.facts.filter((x) => x.id !== f.id) }));
                        api.memoriesApi.deleteFact(f.id).catch(() => {});
                      }}
                      className="text-[var(--muted)] hover:text-[var(--red)] shrink-0"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
