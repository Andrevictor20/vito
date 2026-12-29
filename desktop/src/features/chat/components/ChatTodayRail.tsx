import React, { useMemo } from 'react';
import { Calendar, CheckCircle2, ChevronRight, Sparkles } from 'lucide-react';
import { useHomeData } from '@/hooks';
import type { CalendarEvent, Todo } from '@/types';

interface ChatTodayRailProps {
  onAskVito: (prompt: string) => void;
  onNavigateTab?: (tab: string) => void;
}

function formatEventTime(dateStr?: string | null): string {
  if (!dateStr) return 'Hoje';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return 'Hoje';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

function formatDueDate(dateStr?: string | null): string {
  if (!dateStr) return 'Sem prazo';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return 'Hoje';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
  }).format(parsed);
}

function getEventLabel(ev: CalendarEvent): string {
  return ev.title || 'Compromisso';
}

function getEventStart(ev: CalendarEvent): string | undefined {
  return ev.start_at;
}

function isTaskPending(task: Todo): boolean {
  return !task.completed && task.status !== 'completed';
}

export const ChatTodayRail: React.FC<ChatTodayRailProps> = ({
  onAskVito,
  onNavigateTab,
}) => {
  const { events, todos, loading } = useHomeData();

  const upcomingEvents = useMemo(() => {
    const now = Date.now();
    return [...events]
      .filter((ev) => {
        const start = getEventStart(ev);
        if (!start) return true;
        const ts = new Date(start).getTime();
        return Number.isNaN(ts) || ts >= now - 3600 * 1000;
      })
      .slice(0, 4);
  }, [events]);

  const pendingTodos = useMemo(
    () => todos.filter(isTaskPending).slice(0, 5),
    [todos]
  );

  const todayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: 'long',
      }).format(new Date()),
    []
  );

  return (
    <aside
      aria-label="Para hoje"
      className="w-[296px] hidden xl:flex flex-col h-full shrink-0 border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 select-none"
    >
      <div className="h-12 px-4 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-[13px] font-bold tracking-[-0.01em] text-[var(--text-primary)] leading-tight">
            Para hoje
          </h2>
          <p className="text-[11px] text-[var(--text-muted)] capitalize leading-tight truncate">
            {todayLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab?.('plans')}
          className="v5-press inline-flex items-center gap-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2 py-1 rounded-lg hover:bg-[var(--bg-surface)] transition-colors"
        >
          Planos
          <ChevronRight size={13} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              <Calendar size={12} />
              Agenda
            </span>
            <span className="text-[11px] text-[var(--ink-3)]">
              {upcomingEvents.length}
            </span>
          </div>

          {loading ? (
            <div className="space-y-2">
              <div className="h-12 rounded-xl bg-[var(--bg-soft)] animate-pulse" />
              <div className="h-12 rounded-xl bg-[var(--bg-soft)] animate-pulse" />
            </div>
          ) : upcomingEvents.length === 0 ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)]/50 px-3 py-2.5 text-[12px] text-[var(--ink-3)]">
              Nenhum compromisso próximo.
            </div>
          ) : (
            <ul className="space-y-1.5">
              {upcomingEvents.map((ev, idx) => {
                const label = getEventLabel(ev);
                const when = formatEventTime(getEventStart(ev));
                return (
                  <li key={ev.id || `${label}-${idx}`}>
                    <button
                      type="button"
                      onClick={() =>
                        onAskVito(`Me ajude a me preparar para "${label}" (${when}).`)
                      }
                      className="v5-press w-full text-left rounded-xl border border-[var(--line)] bg-[var(--bg)] hover:bg-[var(--bg-soft)] px-3 py-2 transition-colors"
                    >
                      <p className="text-[12.5px] font-medium text-[var(--ink)] truncate">
                        {label}
                      </p>
                      <p className="text-[11px] text-[var(--ink-3)] mt-0.5 truncate">
                        {when}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              <CheckCircle2 size={12} />
              Tarefas
            </span>
            <span className="text-[11px] text-[var(--ink-3)]">
              {pendingTodos.length}
            </span>
          </div>

          {loading ? (
            <div className="space-y-2">
              <div className="h-10 rounded-xl bg-[var(--bg-soft)] animate-pulse" />
              <div className="h-10 rounded-xl bg-[var(--bg-soft)] animate-pulse" />
            </div>
          ) : pendingTodos.length === 0 ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)]/50 px-3 py-2.5 text-[12px] text-[var(--ink-3)]">
              Tudo em dia por aqui.
            </div>
          ) : (
            <ul className="space-y-1.5">
              {pendingTodos.map((task, idx) => {
                const title = task.title || 'Tarefa';
                const due = formatDueDate(task.due_date);
                return (
                  <li key={task.id || `${title}-${idx}`}>
                    <button
                      type="button"
                      onClick={() =>
                        onAskVito(`Me ajude a priorizar e avançar na tarefa "${title}".`)
                      }
                      className="v5-press w-full text-left rounded-xl border border-[var(--line)] bg-[var(--bg)] hover:bg-[var(--bg-soft)] px-3 py-2 transition-colors"
                    >
                      <p className="text-[12.5px] font-medium text-[var(--ink)] truncate">
                        {title}
                      </p>
                      <p className="text-[11px] text-[var(--ink-3)] mt-0.5 truncate">
                        {due}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="p-3 border-t border-[var(--line)] shrink-0">
        <button
          type="button"
          onClick={() =>
            onAskVito('Faça um resumo objetivo do meu dia com prioridades e próximos passos.')
          }
          className="v5-press w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-soft)] hover:bg-[var(--bg-hover)] border border-[var(--line)] px-3 py-2 text-[12px] font-medium text-[var(--ink)] transition-colors"
        >
          <Sparkles size={13} />
          Resumir meu dia
        </button>
      </div>
    </aside>
  );
};
