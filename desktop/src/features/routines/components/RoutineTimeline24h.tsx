import React from 'react';
import { Clock } from 'lucide-react';
import { Bot } from '../types/routine';
import { formatFrequencyLabel, getBotScheduledHour } from './routineHelpers';

interface RoutineTimeline24hProps {
  bots: Bot[];
  onSelectBot?: (bot: Bot) => void;
}

const HOUR_TICKS = [0, 4, 8, 12, 16, 20, 24] as const;

export const RoutineTimeline24h: React.FC<RoutineTimeline24hProps> = ({ bots, onSelectBot }) => {
  const plotted = bots
    .filter((b) => b.status !== 'paused')
    .map((bot) => {
      const hour = getBotScheduledHour(bot);
      if (hour === null) return null;
      const triggerRaw = bot.triggers?.[0]?.label || bot.frequency;
      return {
        bot,
        hour,
        leftPct: Math.min(97, Math.max(3, (hour / 24) * 100)),
        scheduleLabel: formatFrequencyLabel(triggerRaw),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.hour - b.hour);

  return (
    <section
      aria-label="Linha do tempo 24h das rotinas"
      className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
          <Clock size={13} />
          Agenda 24h
        </div>
        <span className="text-[11px] font-semibold text-[var(--muted)] tabular-nums">
          {plotted.length} {plotted.length === 1 ? 'rotina agendada' : 'rotinas agendadas'}
        </span>
      </div>

      <div className="relative pt-5 pb-2">
        {/* Linha base */}
        <div className="h-1.5 w-full rounded-full bg-[var(--surf)] border border-[var(--line)]" />

        {/* Marcadores de rotinas */}
        {plotted.map(({ bot, leftPct, scheduleLabel }) => (
          <button
            key={bot.id}
            type="button"
            onClick={() => onSelectBot?.(bot)}
            title={`${bot.title} · ${scheduleLabel}`}
            aria-label={`${bot.title} · ${scheduleLabel}`}
            style={{ left: `${leftPct}%` }}
            className="group absolute top-2 -translate-x-1/2 w-5 h-5 rounded-full bg-[var(--ink)] text-[var(--bg)] border-2 border-[var(--bg)] shadow-xs flex items-center justify-center hover:scale-110 transition-transform focus:outline-none focus:ring-2 focus:ring-[var(--blue)]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--bg)]" />
            <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[var(--ink)] text-[var(--bg)] px-2 py-1 text-[10px] font-semibold opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity shadow-sm z-10">
              {bot.title} · {scheduleLabel}
            </span>
          </button>
        ))}

        {/* Ticks 00h-24h */}
        <div className="mt-2 flex items-center justify-between text-[10px] font-semibold text-[var(--muted)] tabular-nums">
          {HOUR_TICKS.map((h) => (
            <span key={h}>{String(h).padStart(2, '0')}h</span>
          ))}
        </div>
      </div>
    </section>
  );
};
