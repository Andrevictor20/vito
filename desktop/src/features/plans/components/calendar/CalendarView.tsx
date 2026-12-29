import React, { useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import rrulePlugin from '@fullcalendar/rrule';
import ptBrLocale from '@fullcalendar/core/locales/pt-br';
import type { DateSelectArg, EventClickArg, EventDropArg } from '@fullcalendar/core';
import type { EventResizeDoneArg } from '@fullcalendar/interaction';
import { useCalendarSync } from '@/hooks';
import { useInspectorStore } from '@/store/inspectorStore';
import { CalendarEvent } from '@/types';
import { CalendarEventsSidebar } from './CalendarEventsSidebar';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  X,
  Loader2,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import './calendar-v6.css';

interface CalendarViewProps {
  onNavigateToSummaries?: () => void;
}

type ViewMode = 'timeGridDay' | 'timeGridWeek' | 'dayGridMonth' | 'listWeek';

const VIEW_TABS: Array<{ id: ViewMode; label: string }> = [
  { id: 'timeGridDay', label: 'Dia' },
  { id: 'timeGridWeek', label: 'Semana' },
  { id: 'dayGridMonth', label: 'Mês' },
  { id: 'listWeek', label: 'Lista' },
];

function getEventClass(ev: CalendarEvent): string {
  const cat = (ev.category || '').toUpperCase();
  const title = ev.title.toUpperCase();
  if (cat.includes('MEET') || title.includes('REUNIÃO') || title.includes('CALL')) return 'vito-ev-meeting';
  if (cat.includes('ESTUD') || cat.includes('AULA') || title.includes('AULA')) return 'vito-ev-study';
  if (cat.includes('FERIAD') || title.includes('FERIADO')) return 'vito-ev-holiday';
  return 'vito-ev-default';
}

export const CalendarView: React.FC<CalendarViewProps> = () => {
  const calendarRef = useRef<FullCalendar | null>(null);
  const openInspector = useInspectorStore((s) => s.openInspector);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('dayGridMonth');
  const [titleLabel, setTitleLabel] = useState(() =>
    format(new Date(), "MMMM 'de' yyyy", { locale: ptBR })
  );

  // Hook de sincronização e mutações de calendário
  const {
    events,
    setEvents,
    syncing: syncingGoogle,
    syncCalendar,
    createEvent,
    deleteEvent,
  } = useCalendarSync();

  const fcEvents = useMemo(
    () =>
      events.map((ev) => ({
        id: ev.id,
        title: ev.title,
        start: ev.start_at,
        end: ev.end_at || undefined,
        allDay: Boolean(ev.all_day),
        classNames: [getEventClass(ev)],
        extendedProps: { raw: ev },
      })),
    [events]
  );

  const handleViewChange = (mode: ViewMode) => {
    setViewMode(mode);
    calendarRef.current?.getApi().changeView(mode);
  };

  const handleNav = (dir: 'prev' | 'next' | 'today') => {
    const api = calendarRef.current?.getApi();
    if (!api) return;
    if (dir === 'prev') api.prev();
    else if (dir === 'next') api.next();
    else {
      api.today();
      setSelectedDate(new Date());
    }
    setCurrentDate(api.getDate());
  };

  const handleEventMove = (info: EventDropArg | EventResizeDoneArg) => {
    const startAt = info.event.start?.toISOString();
    const endAt = info.event.end?.toISOString();
    if (!startAt) return;
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === info.event.id ? { ...ev, start_at: startAt, end_at: endAt || ev.end_at } : ev
      )
    );
  };

  const handleSelectSlot = (info: DateSelectArg) => {
    setSelectedDate(info.start);
    const hh = String(info.start.getHours()).padStart(2, '0');
    const mm = String(info.start.getMinutes()).padStart(2, '0');
    setNewEventTime(info.allDay ? '09:00' : `${hh}:${mm}`);
    setIsAddingEvent(true);
  };

  const handleEventClick = (info: EventClickArg) => {
    const raw = info.event.extendedProps?.raw as CalendarEvent | undefined;
    if (!raw) return;
    setSelectedDate(new Date(raw.start_at));
    openInspector({
      kind: 'event',
      title: raw.title,
      subtitle: format(new Date(raw.start_at), "d 'de' MMMM · HH:mm", { locale: ptBR }),
      payload: { ...raw },
    });
  };

  // Quick Event Quick-Add (Zero Modais)
  const [isAddingEvent, setIsAddingEvent] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventTime, setNewEventTime] = useState('14:00');
  const [creatingEvent, setCreatingEvent] = useState(false);

  const handleSyncGoogle = async () => {
    try {
      await syncCalendar('google');
    } catch (err) {
      console.warn('Sync google calendar:', err);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (!confirm('Deseja realmente remover este evento?')) return;
    try {
      await deleteEvent(id);
    } catch (err: any) {
      alert(err.message || 'Erro ao remover evento');
    }
  };

  const handleCreateQuickEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newEventTitle.trim();
    if (!title) return;

    setCreatingEvent(true);
    try {
      const year = selectedDate.getFullYear();
      const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
      const day = String(selectedDate.getDate()).padStart(2, '0');
      const startAt = `${year}-${month}-${day}T${newEventTime || '12:00'}:00Z`;

      await createEvent({
        title,
        start_at: startAt,
        category: 'EVENTO',
      });
      setNewEventTitle('');
      setIsAddingEvent(false);
    } catch (err: any) {
      alert(err.message || 'Erro ao criar compromisso');
    } finally {
      setCreatingEvent(false);
    }
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-[var(--bg)] text-[var(--ink)] overflow-hidden select-none">
      {/* Cabeçalho da Agenda */}
      <header className="h-16 px-5 border-b border-[var(--line)] flex items-center justify-between gap-3 bg-[var(--bg)] shrink-0">
        {/* Esquerda: Botão Hoje + Setas + Título do Mês */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => handleNav('today')}
            className="px-3.5 py-1.5 rounded-full border border-[var(--line)] bg-[var(--surf)] hover:opacity-85 text-xs font-bold text-[var(--ink)] whitespace-nowrap shrink-0 transition-opacity"
          >
            Hoje
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => handleNav('prev')}
              className="p-1.5 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surf)] transition-colors"
              title="Anterior"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => handleNav('next')}
              className="p-1.5 rounded-full text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surf)] transition-colors"
              title="Próximo"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <h2 className="font-bold text-base sm:text-lg text-[var(--ink)] tracking-tight whitespace-nowrap shrink-0 truncate">
            {titleLabel.charAt(0).toUpperCase() + titleLabel.slice(1)}
          </h2>
        </div>

        {/* Direita: + Novo evento, Sync Google, Toggle Dia/Semana/Mês/Lista e Sidebar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsAddingEvent(true)}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--ink)] text-[var(--bg)] text-xs font-bold whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
          >
            <Plus size={14} />
            <span>Novo evento</span>
          </button>

          <button
            type="button"
            onClick={handleSyncGoogle}
            disabled={syncingGoogle}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--surf)] border border-[var(--line)] text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 hover:opacity-85 transition-opacity disabled:opacity-50"
            title="Sincronizar com Google Calendar"
          >
            <RefreshCw size={13} className={`text-[var(--muted)] ${syncingGoogle ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">Google</span>
          </button>

          <div className="flex items-center p-0.5 rounded-full bg-[var(--surf)] border border-[var(--line)] text-xs shrink-0">
            {VIEW_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleViewChange(tab.id)}
                className={`px-3 py-1 rounded-full font-bold whitespace-nowrap shrink-0 transition-colors ${
                  viewMode === tab.id
                    ? 'bg-[var(--ink)] text-[var(--bg)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 rounded-full border border-[var(--line)] hover:bg-[var(--surf)] text-[var(--muted)] hover:text-[var(--ink)] shrink-0 transition-colors"
            title={sidebarOpen ? 'Ocultar agenda do dia' : 'Exibir agenda do dia'}
          >
            {sidebarOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          </button>
        </div>
      </header>

      {/* Barra Rápida de Adição de Evento (Zero Modais) */}
      {isAddingEvent && (
        <form
          onSubmit={handleCreateQuickEvent}
          className="px-6 py-2.5 bg-[var(--blue-bg)] border-b border-[var(--line)] flex items-center gap-3 shrink-0"
        >
          <div className="w-6 h-6 rounded-full bg-[var(--blue)] text-[var(--bg)] flex items-center justify-center shrink-0">
            <Sparkles size={13} />
          </div>

          <input
            type="text"
            placeholder={`Novo compromisso para ${format(selectedDate, "dd 'de' MMMM", { locale: ptBR })}...`}
            value={newEventTitle}
            onChange={(e) => setNewEventTitle(e.target.value)}
            autoFocus
            className="flex-1 bg-transparent text-sm font-semibold text-[var(--ink)] placeholder-[var(--muted)] focus:outline-none"
          />

          <input
            type="time"
            value={newEventTime}
            onChange={(e) => setNewEventTime(e.target.value)}
            className="px-2 py-1 rounded-lg bg-[var(--bg)] text-xs font-semibold text-[var(--ink)] border border-[var(--line)] outline-none tabular-nums"
          />

          <button
            type="submit"
            disabled={creatingEvent || !newEventTitle.trim()}
            className="px-4 py-1.5 rounded-full bg-[var(--ink)] text-[var(--bg)] text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {creatingEvent ? <Loader2 size={13} className="animate-spin" /> : 'Confirmar'}
          </button>

          <button
            type="button"
            onClick={() => setIsAddingEvent(false)}
            className="p-1 text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <X size={16} />
          </button>
        </form>
      )}

      {/* Corpo: FullCalendar MIT + Barra Lateral */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 min-w-0 p-3 overflow-hidden vito-fc">
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, rrulePlugin]}
            locale={ptBrLocale}
            initialView={viewMode}
            headerToolbar={false}
            events={fcEvents}
            editable={true}
            selectable={true}
            selectMirror={true}
            dayMaxEvents={3}
            nowIndicator={true}
            height="100%"
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            select={handleSelectSlot}
            eventClick={handleEventClick}
            eventDrop={handleEventMove}
            eventResize={handleEventMove}
            datesSet={(arg) => {
              setTitleLabel(arg.view.title);
              setCurrentDate(arg.view.currentStart);
            }}
          />
        </div>

        {sidebarOpen && (
          <CalendarEventsSidebar
            currentDate={currentDate}
            selectedDate={selectedDate}
            events={events}
            onSelectDate={(d) => {
              setSelectedDate(d);
              calendarRef.current?.getApi().gotoDate(d);
            }}
            onOpenCreateModal={() => setIsAddingEvent(true)}
            onDeleteEvent={handleDeleteEvent}
            onCloseSidebar={() => setSidebarOpen(false)}
          />
        )}
      </div>
    </div>
  );
};
