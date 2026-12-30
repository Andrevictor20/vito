import React from 'react';
import { ChevronRight, AlertCircle, Check, Plus, Flame } from 'lucide-react';
import { Bot, BotAppStatus, isAlwaysAskAction } from '../types/routine';
import { PendingDecision } from '../../../services/api/routinesApi';
import { RoutineIconBadge } from './RoutineIconBadge';
import {
  formatFrequencyLabel,
  getAppMeta,
  getBotAppsFooter,
  getBotArchetype,
  getHonestStatusBadge,
  getOutcomeLabel,
} from './routineHelpers';

interface BotCardProps {
  bot: Bot;
  globalApps?: BotAppStatus[];
  selected?: boolean;
  busy?: boolean;
  happy?: boolean;
  onSelect: (bot: Bot) => void;
  onToggle?: (id: string, active: boolean) => void;
  onResolvePending: (
    botId: string,
    confirmationId: string,
    decision: PendingDecision,
    actionKey?: string,
    alwaysAsk?: boolean
  ) => void;
  onHabitTick?: (id: string, action?: 'increment' | 'done' | 'reset', delta?: number) => void;
  hidePendingBox?: boolean;
}

const BADGE_STYLES: Record<'green' | 'blue' | 'orange' | 'red' | 'muted', string> = {
  green: 'bg-[var(--green-bg)] text-[var(--acc)] border-[var(--acc)]/25',
  blue: 'bg-[var(--blue-bg)] text-[var(--blue)] border-[var(--blue)]/25',
  orange: 'bg-[var(--orange-bg)] text-[var(--orange)] border-[var(--orange)]/30',
  red: 'bg-[var(--red-bg)] text-[var(--red)] border-[var(--red)]/30',
  muted: 'bg-[var(--surf)] text-[var(--muted)] border-[var(--line)]',
};

export const BotCard: React.FC<BotCardProps> = ({
  bot,
  globalApps,
  selected = false,
  busy = false,
  onSelect,
  onResolvePending,
  onHabitTick,
  hidePendingBox = false,
}) => {
  const isActive = bot.status !== 'paused';
  const archetype = getBotArchetype(bot);
  const badge = getHonestStatusBadge(bot, globalApps);
  const triggerLabel = formatFrequencyLabel(bot.triggers?.[0]?.label || bot.frequency);
  const appsList = getBotAppsFooter(bot, globalApps);
  const actionsCount = bot.actions_summary?.total ?? bot.actions?.length ?? 0;
  const firstPending = !hidePendingBox ? bot.pending?.[0] : undefined;
  const isAlways = firstPending ? isAlwaysAskAction(firstPending.action_key, firstPending.always_ask) : false;

  const done = bot.habit_done_today ?? 0;
  const target = Math.max(1, bot.habit_target_today ?? 1);
  const pct = Math.min(100, Math.round((done / target) * 100));
  const habitComplete = done >= target;
  const unit = bot.habit_unit ? ` ${bot.habit_unit}` : '';

  return (
    <div
      onClick={() => onSelect(bot)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(bot);
        }
      }}
      className={`group rounded-2xl border p-4 transition-[color,background-color,border-color,opacity] cursor-pointer select-none ${
        selected
          ? 'bg-[var(--bg)] border-[var(--ink)] shadow-sm'
          : 'bg-[var(--bg)] border-[var(--line)] hover:border-[var(--muted)]'
      } ${!isActive ? 'opacity-75' : ''}`}
    >
      {/* Topo do card editorial (sem mini-mascote) */}
      <div className="flex items-start gap-3.5">
        <RoutineIconBadge icon={bot.icon} color={bot.color} category={bot.category} size="md" />

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[var(--ink)] truncate">{bot.title}</h3>
            <span
              className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${BADGE_STYLES[badge.tone]}`}
            >
              {badge.label}
            </span>
          </div>

          <p className="text-xs font-medium text-[var(--muted)] mt-0.5 truncate">
            {bot.category || 'Geral'} · {triggerLabel}
          </p>

          {archetype !== 'habit' && (bot.last?.summary || bot.last_outcome) && (
            <p className="text-xs text-[var(--ink)]/80 mt-2 line-clamp-2 leading-relaxed">
              {bot.last?.summary || getOutcomeLabel(bot.last_outcome)}
            </p>
          )}
        </div>
      </div>

      {/* Bloco de Hábito (progresso + botão +1 / Feito) */}
      {archetype === 'habit' && (
        <div className="mt-3 space-y-2" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--ink)]">
              {done} / {target}{unit} hoje
            </span>
            <div className="flex items-center gap-2">
              {(bot.streak_count ?? 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[var(--orange)]">
                  <Flame size={12} /> {bot.streak_count}d
                </span>
              )}
              {onHabitTick && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onHabitTick(bot.id, habitComplete ? 'done' : 'increment', 1)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 ${
                    habitComplete
                      ? 'bg-[var(--green-bg)] text-[var(--acc)] border border-[var(--acc)]/30'
                      : 'bg-[var(--ink)] text-[var(--bg)] hover:opacity-90'
                  }`}
                >
                  {habitComplete ? <><Check size={12} /> Feito</> : <><Plus size={12} /> +1</>}
                </button>
              )}
            </div>
          </div>
          <div className="h-2 rounded-full bg-[var(--surf)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${pct}%`,
                backgroundColor: habitComplete ? 'var(--acc)' : 'var(--blue)',
              }}
            />
          </div>
        </div>
      )}

      {/* Caixa .rd-pend (Aguardando você) */}
      {firstPending && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-3 rounded-xl border border-[var(--orange)]/40 bg-[var(--orange-bg)] p-3"
        >
          <div className="flex items-start gap-2">
            <AlertCircle size={15} className="text-[var(--orange)] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--orange)]">
                Aguardando você · {firstPending.label}
              </div>
              <p className="text-xs text-[var(--ink)] mt-0.5 leading-snug">
                {firstPending.summary}
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onResolvePending(bot.id, firstPending.confirmation_id, 'deny', firstPending.action_key, firstPending.always_ask)
              }
              className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surf)] transition-colors"
            >
              Recusar
            </button>
            <button
              type="button"
              onClick={() =>
                onResolvePending(bot.id, firstPending.confirmation_id, 'allow_once', firstPending.action_key, firstPending.always_ask)
              }
              className="px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              Aprovar
            </button>
            {!isAlways && (
              <button
                type="button"
                onClick={() =>
                  onResolvePending(bot.id, firstPending.confirmation_id, 'always_allow', firstPending.action_key, firstPending.always_ask)
                }
                className="px-3 py-1.5 rounded-lg border border-[var(--acc)]/40 bg-[var(--green-bg)] text-xs font-semibold text-[var(--acc)] hover:opacity-90 transition-opacity"
              >
                Sempre permitir
              </button>
            )}
          </div>
        </div>
      )}

      {/* Rodapé com stack de logos dos apps + N ações */}
      <div className="mt-3 pt-2.5 border-t border-[var(--line)]/70 flex items-center justify-between">
        <div className="flex items-center -space-x-1.5">
          {appsList.slice(0, 5).map((app) => {
            const meta = getAppMeta(app.app_key);
            return (
              <span
                key={app.app_key}
                title={`${meta.label}${app.connected ? '' : ' (não conectado)'}`}
                style={{ backgroundColor: app.connected ? meta.color : undefined }}
                className={`w-6 h-6 rounded-full border-2 border-[var(--bg)] flex items-center justify-center text-[9px] font-extrabold ${
                  app.connected
                    ? 'text-white'
                    : 'bg-[var(--surf)] text-[var(--muted)]'
                }`}
              >
                {meta.short}
              </span>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted)] group-hover:text-[var(--ink)] transition-colors">
          {actionsCount} {actionsCount === 1 ? 'ação' : 'ações'}
          <ChevronRight size={14} />
        </span>
      </div>
    </div>
  );
};
