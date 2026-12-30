import React, { useState } from 'react';
import { Sparkles, RefreshCw, WifiOff, Undo2, AlertCircle, Check, X } from 'lucide-react';
import { useRoutines } from '../hooks/useRoutines';
import { Bot, BotPendingConfirmation, BotTemplate, CompileRoutineResult, SkillPackage } from '../types/routine';
import { BotCard } from './RoutineCard';
import { BotCatalogTab } from './RoutineCatalogTab';
import { BotDetailView } from './RoutineDetailView';
import { NewBotSheet, SkillDetailSheet, TemplateSheet } from './RoutineCatalogSheets';
import { RoutineTimeline24h } from './RoutineTimeline24h';
import { getBotArchetype, getBotsHeaderSubtitle, VITO_CHIP_PROMPTS } from './routineHelpers';

interface RoutinesViewProps {
  onOpenChatWithPrompt?: (prompt: string, botId?: string) => void;
}

export const RoutinesView: React.FC<RoutinesViewProps> = ({ onOpenChatWithPrompt }) => {
  const {
    bots, templates, skills, apps, selectedBotId, setSelectedBotId, selectedBot,
    memories, loading, error, isOffline, busyBotIds, happyBotIds, undoToast,
    dismissUndoToast, refresh, createBot, updateBot, toggleBot, deleteBot, runBot,
    addAction, updateActionPolicy, addSkill, removeSkill, upgradeSkill, addMemory,
    deleteMemory, resolvePending, updateModel, suggestApp, habitTick, adjustRoutine, compileRoutine,
  } = useRoutines();

  const [mainTab, setMainTab] = useState<'mine' | 'catalog'>('mine');
  const [naturalPrompt, setNaturalPrompt] = useState('');
  const [compiling, setCompiling] = useState(false);
  const [dryRunPreview, setDryRunPreview] = useState<{ prompt: string; result: CompileRoutineResult } | null>(null);
  const [showNewBotSheet, setShowNewBotSheet] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<BotTemplate | null>(null);
  const [activeSkill, setActiveSkill] = useState<SkillPackage | null>(null);

  const handleNaturalCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = naturalPrompt.trim();
    if (!text) {
      setShowNewBotSheet(true);
      return;
    }
    setCompiling(true);
    try {
      const result = await compileRoutine({ prompt: text, confirm_persist: false });
      setDryRunPreview({ prompt: text, result });
    } catch {
      setNaturalPrompt('');
      if (onOpenChatWithPrompt) {
        onOpenChatWithPrompt(`Vito, cria uma rotina para: ${text}`);
      } else {
        setShowNewBotSheet(true);
      }
    } finally {
      setCompiling(false);
    }
  };

  const handleConfirmDryRun = async () => {
    if (!dryRunPreview) return;
    setCompiling(true);
    try {
      await compileRoutine({ prompt: dryRunPreview.prompt, confirm_persist: true });
      setDryRunPreview(null);
      setNaturalPrompt('');
      await refresh();
    } catch {
      if (onOpenChatWithPrompt) {
        onOpenChatWithPrompt(`Vito, cria uma rotina para: ${dryRunPreview.prompt}`);
      }
      setDryRunPreview(null);
    } finally {
      setCompiling(false);
    }
  };

  const pendingItems: Array<{ bot: Bot; pending: BotPendingConfirmation }> = [];
  for (const b of bots) {
    for (const p of b.pending || []) {
      pendingItems.push({ bot: b, pending: p });
    }
  }
  const habitBots = bots.filter((b) => getBotArchetype(b) === 'habit');
  const monitorAndAgentBots = bots.filter((b) => getBotArchetype(b) !== 'habit');
  const subtitle = getBotsHeaderSubtitle(bots);

  return (
    <div className="h-full flex flex-col bg-[var(--bg-surface)]">
      {/* Subbar protótipo: tabs segmentadas + ação */}
      <header className="px-6 lg:px-8 pt-5 pb-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] shrink-0">
        <div className="max-w-[1120px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="vito-seg-tabs" role="tablist" aria-label="Rotinas">
              <button
                type="button"
                role="tab"
                aria-selected={mainTab === 'mine'}
                onClick={() => setMainTab('mine')}
                className={mainTab === 'mine' ? 'on' : ''}
              >
                Minhas rotinas ({bots.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mainTab === 'catalog'}
                onClick={() => setMainTab('catalog')}
                className={mainTab === 'catalog' ? 'on' : ''}
              >
                Catálogo
              </button>
            </div>
            <p className="text-xs font-medium text-[var(--text-muted)]">{subtitle}</p>
          </div>

          <button
            type="button"
            onClick={() => setShowNewBotSheet(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--text-primary)] text-[var(--on-accent-primary)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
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
              apps={apps}
              onCreateFromScratch={() =>
                onOpenChatWithPrompt?.('Vito, me ajude a criar uma nova rotina personalizada.')
              }
              onSelectTemplate={(tpl) => setActiveTemplate(tpl)}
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
                    disabled={compiling}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--ink)] text-[var(--bg)] text-xs font-bold hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
                  >
                    <Sparkles size={14} />
                    {compiling ? 'Analisando...' : 'Criar com Vito'}
                  </button>
                </form>
                {dryRunPreview && (
                  <div className="p-3 rounded-xl border border-[var(--blue)]/40 bg-[var(--blue-bg)] space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--blue)]">
                          Prévia Dry-Run
                        </div>
                        <div className="text-sm font-bold text-[var(--ink)]">
                          {dryRunPreview.result.title || dryRunPreview.prompt}
                        </div>
                        <p className="text-xs text-[var(--ink)]/80 mt-0.5">
                          {dryRunPreview.result.summary || dryRunPreview.result.goal || 'Rotina pronta para ativar.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDryRunPreview(null)}
                        className="p-1 text-[var(--muted)] hover:text-[var(--ink)]"
                        aria-label="Fechar prévia"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={compiling}
                        onClick={handleConfirmDryRun}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-xs font-bold"
                      >
                        <Check size={12} /> Ativar rotina
                      </button>
                      <button
                        type="button"
                        onClick={() => setDryRunPreview(null)}
                        className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-xs font-semibold text-[var(--ink)]"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                )}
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

              {/* Seção Precisa de você (somente quando há pendências reais) */}
              {pendingItems.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--orange)]">
                    Precisa de você ({pendingItems.length})
                  </h2>
                  <div className="space-y-2">
                    {pendingItems.map(({ bot, pending }) => (
                      <div
                        key={`${bot.id}-${pending.confirmation_id}`}
                        className="rounded-2xl border border-[var(--orange)]/40 bg-[var(--orange-bg)] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle size={15} className="text-[var(--orange)] shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--orange)]">
                              {bot.title} · {pending.label}
                            </div>
                            <p className="text-xs text-[var(--ink)] mt-0.5">{pending.summary}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => resolvePending(bot.id, pending.confirmation_id, 'allow_once', pending.action_key, pending.always_ask)}
                            className="px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-xs font-bold"
                          >
                            Aprovar
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedBotId(bot.id)}
                            className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-xs font-semibold text-[var(--ink)]"
                          >
                            Ajustar
                          </button>
                          <button
                            type="button"
                            onClick={() => resolvePending(bot.id, pending.confirmation_id, 'deny', pending.action_key, pending.always_ask)}
                            className="px-3 py-1.5 rounded-lg border border-[var(--red)]/30 bg-[var(--bg)] text-xs font-semibold text-[var(--red)]"
                          >
                            Recusar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Timeline 24h */}
              {bots.length > 0 && (
                <RoutineTimeline24h
                  bots={bots}
                  onSelectBot={(b) => setSelectedBotId(b.id)}
                />
              )}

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
                <>
                  {habitBots.length > 0 && (
                    <section className="space-y-3">
                      <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Hábitos de hoje ({habitBots.length})</h2>
                      <div className={selectedBot ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'}>
                        {habitBots.map((bot) => (
                          <BotCard key={bot.id} bot={bot} globalApps={apps} selected={selectedBotId === bot.id} busy={Boolean(busyBotIds[bot.id])} happy={Boolean(happyBotIds[bot.id])} onSelect={(b) => setSelectedBotId(b.id)} onResolvePending={resolvePending} onHabitTick={habitTick} hidePendingBox />
                        ))}
                      </div>
                    </section>
                  )}

                  {monitorAndAgentBots.length > 0 && (
                    <section className="space-y-3">
                      <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Vigilâncias & Agentes ({monitorAndAgentBots.length})</h2>
                      <div className={selectedBot ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'}>
                        {monitorAndAgentBots.map((bot) => (
                          <BotCard key={bot.id} bot={bot} globalApps={apps} selected={selectedBotId === bot.id} busy={Boolean(busyBotIds[bot.id])} happy={Boolean(happyBotIds[bot.id])} onSelect={(b) => setSelectedBotId(b.id)} onResolvePending={resolvePending} hidePendingBox />
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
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
              onAdjustRoutine={adjustRoutine}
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
          onCompilePreview={(payload) => compileRoutine(payload)}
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
