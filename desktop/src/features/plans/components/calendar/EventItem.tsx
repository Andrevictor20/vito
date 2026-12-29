import React from 'react';
import { CalendarEvent } from '@/types';
import { Clock, X, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface EventItemProps {
  event: CalendarEvent;
  onDelete: (id: string) => void;
  badge: {
    label: string;
    border: string;
    bg: string;
    text: string;
    bar: string;
  };
}

export const EventItem: React.FC<EventItemProps> = ({ event, onDelete, badge }) => {
  const startDate = new Date(event.start_at);
  const endDate = new Date(event.end_at);

  return (
    <div className="p-4 rounded-2xl bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--muted)] transition-colors flex items-center justify-between gap-3 group">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-14 h-14 rounded-xl bg-[var(--surf)] border border-[var(--line)] flex flex-col items-center justify-center relative overflow-hidden shrink-0">
          <div className={`w-1 absolute left-0 top-0 bottom-0 ${badge.bar}`} />
          <span className="text-base font-extrabold text-[var(--ink)] tabular-nums leading-none">
            {format(startDate, 'd')}
          </span>
          <span className="text-[10px] uppercase font-bold text-[var(--muted)] mt-0.5">
            {format(startDate, 'MMM', { locale: ptBR })}
          </span>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 mb-1">
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${badge.bg} ${badge.border} ${badge.text}`}>
              {badge.label}
            </span>
          </div>
          <h4 className="text-sm font-bold text-[var(--ink)] truncate">
            {event.title}
          </h4>
          <p className="text-xs text-[var(--muted)] flex items-center gap-1.5 mt-0.5 font-medium tabular-nums">
            <Clock size={12} />
            <span>
              {format(startDate, 'HH:mm')} – {format(endDate, 'HH:mm')}
            </span>
            {event.location && (
              <>
                <span>•</span>
                <span className="truncate">{event.location}</span>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onDelete(event.id)}
          className="opacity-0 group-hover:opacity-100 p-1.5 text-[var(--muted)] hover:text-[var(--red)] transition-opacity rounded-lg hover:bg-[var(--surf)]"
          title="Excluir evento"
        >
          <X size={14} />
        </button>
        <ChevronRight size={15} className="text-[var(--muted)]" />
      </div>
    </div>
  );
};
