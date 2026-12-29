import React, { useState } from 'react';
import { Sparkles, RefreshCw, WifiOff, Undo2 } from 'lucide-react';
import { useRoutines } from '../hooks/useRoutines';
import { BotTemplate, SkillPackage } from '../types/routine';
import { BotCard } from './RoutineCard';
import { BotCatalogTab } from './RoutineCatalogTab';
import { BotDetailView } from './RoutineDetailView';
import { NewBotSheet, SkillDetailSheet, TemplateSheet } from './RoutineCatalogSheets';
import { RoutineTimeline24h } from './RoutineTimeline24h';
import { getBotsHeaderSubtitle, VITO_CHIP_PROMPTS } from './routineHelpers';

interface RoutinesViewProps {
  onOpenChatWithPrompt?: (prompt: string, botId?: string) => void;
}

export const RoutinesView: React.FC<RoutinesViewProps> = ({ onOpenChatWithPrompt }) => {
  const {
    bots,
    templates,
    skills,
    apps,
    selectedBotId,
    setSelectedBotId,
    selectedBot,
    memories,
    loading,
    error,
    isOffline,
    busyBotIds,
    happyBotIds,
    undoToast,
    dismissUndoToast,
    refresh,
    createBot,
    updateBot,
    toggleBot,
    deleteBot,
    runBot,
    addAction,
    updateActionPolicy,
    addSkill,
    removeSkill,
    upgradeSkill,
    addMemory,
    deleteMemory,
    resolvePending,
    updateModel,
    suggestApp,
  } = useRoutines();

  const [mainTab, setMainTab] = useState<'mine' | 'catalog'>('mine');
  const [naturalPrompt, setNaturalPrompt] = useState('');
  const [showNewBotSheet, setShowNewBotSheet] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<BotTemplate | null>(null);
  const [activeSkill, setActiveSkill] = useState<SkillPackage | null>(null);

  const handleNaturalCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const text = naturalPrompt.trim();
    if (!text) {
      setShowNewBotSheet(true);
      return;
    }
    setNaturalPrompt('');
    if (onOpenChatWithPrompt) {
      onOpenChatWithPrompt(`Vito, cria uma rotina para: ${text}`);
    } else {
      setShowNewBotSheet(true);
    }
  };

  const activeCount = bots.filter((b) => b.status !== 'paused').length;
  const subtitle = getBotsHeaderSubtitle(bots);

  return (
    <div className="h-full flex flex-col bg-[var(--page)]/20">
      {/* Cabeçalho */}
      <header className="px-6 py-4 border-b border-[var(--line)] bg-[var(--bg)] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--ink)] tracking-tight">Rotinas</h1>
          <p className="text-xs font-medium text-[var(--muted)] mt-0.5">{subtitle}</p>
        </div>

        <div className="flex items-center gap-3">
          {/* Segmento 2 abas: Minhas rotinas · Catálogo */}
          <div className="inline-flex rounded-xl bg-[var(--surf)] p-1 border border-[var(--line)]">
            <button
              type="button"
              onClick={() => setMainTab('mine')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                mainTab === 'mine'
                  ? 'bg-[var(--bg)] text-[var(--ink)] shadow-2xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Minhas rotinas ({bots.length})
            </button>
            <button
              type="button"
              onClick={() => setMainTab('catalog')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                mainTab === 'catalog'
                  ? 'bg-[var(--bg)] text-[var(--ink)] shadow-2xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Catálogo
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowNewBotSheet(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ink)] text-[var(--bg)] text-xs font-bold hover:opacity-90 transition-opacity"
          >
            <Sparkles size={14} />
            Nova rotina
          </button>
        </div>
      </header>

      {/* Banner offline (cache) */}
      {isOffline && (
        <div className="px-6 py-2 bg-[var(--orange-bg)] border-b border-[var(--orange)]/30 flex items-center justify-between text-xs text-[var(--orange)] font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff size={14} /> Modo offline: exibindo dados salvos em cache.
          </span>
          <button type="button" onClick={refresh} className="underline font-bold">
            Tentar novamente
          </button>
        </div>
      )}

      {/* Conteúdo principal */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Coluna esquerda / principal */}
        <div className={`flex-1 min-w-0 overflow-y-auto p-6 space-y-6 ${selectedBot ? 'lg:max-w-[460px] lg:border-r lg:border-[var(--line)]' : ''}`}>
          {loading ? (
            <div className="space-y-3" aria-label="Carregando bots">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-28 rounded-2xl border border-[var(--line)] bg-[var(--surf)] animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <div className="p-6 rounded-2xl border border-[var(--red)]/30 bg-[var(--red-bg)] text-center space-y-3">
              <p className="text-sm font-bold text-[var(--red)]">{error}</p>
              <button
                type="button"
                onClick={refresh}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ink)] text-[var(--bg)] text-xs font-bold"
              >
                <RefreshCw size={13} /> Tentar novamente
              </button>
            </div>
          ) : mainTab === 'catalog' ? (
            <BotCatalogTab
              templates={templates}
              skills={skills}
              onCreateFromScratch={() =>
                onOpenChatWithPrompt?.('Vito, me ajude a criar uma nova rotina personalizada.')
              }
              onSelectTemplate={(tpl) => setActiveTemplate(tpl)}
              onSelectSkill={(sk) => setActiveSkill(sk)}
              onSuggestApp={suggestApp}
            />
          ) : (
            <>
              {/* Criador natural inline + chips rápidos */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Peça ao Vito
                </div>
                <form onSubmit={handleNaturalCreate} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={naturalPrompt}
                    onChange={(e) => setNaturalPrompt(e.target.value)}
                    placeholder="Ex.: toda segunda às 8h resumir meus e-mails pendentes"
                    aria-label="Descreva a rotina que você quer criar"
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[var(--line)] bg-[var(--surf)] text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--ink)]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--ink)] text-[var(--bg)] text-xs font-bold hover:opacity-90 transition-opacity shrink-0"
                  >
                    <Sparkles size={14} />
                    Criar com Vito
                  </button>
                </form>
                <div className="flex flex-wrap gap-2">
                  {VITO_CHIP_PROMPTS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => onOpenChatWithPrompt?.(chip.prompt)}
                      className="px-3 py-1.5 rounded-full border border-[var(--line)] bg-[var(--bg)] hover:border-[var(--ink)] text-xs font-semibold text-[var(--ink)] transition-colors"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </section>

              {/* Timeline 24h */}
              {bots.length > 0 && (
                <RoutineTimeline24h
                  bots={bots}
                  onSelectBot={(b) => setSelectedBotId(b.id)}
                />
              )}

              {/* Seção Ativos x de y */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                    Ativos {activeCount} de {bots.length}
                  </h2>
                </div>

                {bots.length === 0 ? (
                  <div className="p-8 rounded-3xl border border-dashed border-[var(--line)] bg-[var(--bg)] text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-[var(--surf)] text-[var(--blue)] flex items-center justify-center mx-auto">
                      <Sparkles size={24} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[var(--ink)]">Nenhuma rotina ativa ainda</h3>
                      <p className="text-xs text-[var(--muted)] mt-1">
                        O Vito pode acompanhar passagens, boletos, notícias e follow-ups por você.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMainTab('catalog')}
                      className="px-4 py-2 rounded-xl bg-[var(--ink)] text-[var(--bg)] text-xs font-bold"
                    >
                      Explorar catálogo
                    </button>
                  </div>
                ) : (
                  <div
                    className={
                      selectedBot
                        ? 'grid grid-cols-1 gap-3'
                        : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
                    }
                  >
                    {bots.map((bot) => (
                      <BotCard
                        key={bot.id}
                        bot={bot}
                        globalApps={apps}
                        selected={selectedBotId === bot.id}
                        busy={Boolean(busyBotIds[bot.id])}
                        happy={Boolean(happyBotIds[bot.id])}
                        onSelect={(b) => setSelectedBotId(b.id)}
                        onToggle={toggleBot}
                        onResolvePending={resolvePending}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Coluna direita: Detalhe do Bot selecionado */}
        {selectedBot && (
          <div className="flex-1 min-w-0 p-4 lg:p-6 overflow-hidden">
            <BotDetailView
              bot={selectedBot}
              memories={memories}
              allSkills={skills}
              busy={Boolean(busyBotIds[selectedBot.id])}
              onBack={() => setSelectedBotId(null)}
              onToggle={toggleBot}
              onRunNow={runBot}
              onAddAction={addAction}
              onUpdateActionPolicy={updateActionPolicy}
              onAddSkill={addSkill}
              onRemoveSkill={removeSkill}
              onUpgradeSkill={upgradeSkill}
              onToggleQuiet={(id, quiet) => updateBot(id, { quiet_only_on_change: quiet }).then(() => undefined)}
              onUpdateModel={updateModel}
              onAddMemory={addMemory}
              onDeleteMemory={deleteMemory}
              onDeleteBot={deleteBot}
              onOpenMainChat={(prompt, botId) => onOpenChatWithPrompt?.(prompt || '', botId)}
            />
          </div>
        )}
      </div>

      {/* Toast Desfazer (AC-10) */}
      {undoToast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl bg-[var(--ink)] text-[var(--bg)] text-xs font-semibold shadow-lg">
          <span>{undoToast.message}</span>
          <button
            type="button"
            onClick={async () => {
              await undoToast.onUndo();
              dismissUndoToast();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg)] text-[var(--ink)] font-bold"
          >
            <Undo2 size={12} /> Desfazer
          </button>
        </div>
      )}

      {showNewBotSheet && (
        <NewBotSheet
          onClose={() => setShowNewBotSheet(false)}
          onChooseCatalog={() => setMainTab('catalog')}
          onAskVito={() =>
            onOpenChatWithPrompt?.('Vito, me ajude a criar uma nova rotina para acompanhar algo importante.')
          }
        />
      )}

      {activeTemplate && (
        <TemplateSheet
          template={activeTemplate}
          apps={apps}
          skills={skills}
          onClose={() => setActiveTemplate(null)}
          onActivate={async (templateKey) => {
            await createBot({
              template_key: templateKey,
            });
            setMainTab('mine');
          }}
        />
      )}

      {activeSkill && (
        <SkillDetailSheet
          skill={activeSkill}
          bots={bots}
          apps={apps}
          onClose={() => setActiveSkill(null)}
          onAddToBot={addSkill}
        />
      )}
    </div>
  );
};
