import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { View, StyleSheet, DeviceEventEmitter, Platform } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Header, HeaderRoundButton } from '../components/common/Header';
import { LiquidSegmentedControl } from '../components/glass';
import { MOTION_CURVES } from '../theme/motion';
import { ExecutiveSummariesHubView } from '../features/calendar/screens/ExecutiveSummariesHubView';
import { FullMonthCalendarView } from '../features/calendar/components/FullMonthCalendarView';
import { AgendaView } from '../features/calendar/components/AgendaView';
import { AgendaFilterModal } from '../features/calendar/components/AgendaFilterModal';
import { FinanceCalendarEventSheet } from '../features/calendar/components/FinanceCalendarEventSheet';
import { BookingScreen } from '../features/calendar/screens/BookingScreen';
import { TasksScreen } from '../features/tasks/screens/TasksScreen';
import { SmartActionSheetModal } from '../components/ui/SmartActionSheetModal';
import { buildAgendaSmartActions, formatEventSubtitle } from '../utils/formatting/smartActionBuilders';
import { useHomeDataContext } from './HomeDataProvider';
import { useTheme } from '../context/ThemeContext';
import { SectionTransition } from '../components/common/SectionTransition';
import { useReduceMotion } from '../theme/vitoMotion';
import { getCenteredContentStyle, useResponsiveLayout } from '../utils/device/responsiveLayout';
import { chatPromptBus } from '../services/dataSync';
import {
  AgendaFilterState,
  DEFAULT_AGENDA_FILTER,
  countActiveAgendaFilters,
  filterAgendaEvents,
} from '../features/calendar/utils/agendaFilter';
import type { Event } from '../types';

export type PlanosSubTab = 'day' | 'tasks' | 'booking';

const PLANOS_SUBTABS: readonly { id: PlanosSubTab; label: string }[] = [
  { id: 'day', label: 'Dia' },
  { id: 'tasks', label: 'Tarefas' },
  { id: 'booking', label: 'Booking' },
];

export interface AgendaTabScreenProps {
  onSubViewChange: (inSubView: boolean) => void;
  onModalChange: (open: boolean) => void;
  showSummaries: boolean;
  setShowSummaries: (val: boolean) => void;
  keyboardOpen: boolean;
  subTab?: PlanosSubTab;
  onChangeSubTab?: (sub: PlanosSubTab) => void;
  onBookingSubViewChange?: (inSub: boolean) => void;
}

export const AgendaTabScreen: React.FC<AgendaTabScreenProps> = ({
  onSubViewChange,
  onModalChange,
  showSummaries,
  setShowSummaries,
  keyboardOpen,
  subTab: controlledSubTab,
  onChangeSubTab,
  onBookingSubViewChange,
}) => {
  const home = useHomeDataContext();
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const layout = useResponsiveLayout();
  const [internalSubTab, setInternalSubTab] = useState<PlanosSubTab>('day');
  const activeSubTab = controlledSubTab ?? internalSubTab;
  const setSubTab = useCallback(
    (next: PlanosSubTab) => {
      if (onChangeSubTab) onChangeSubTab(next);
      else setInternalSubTab(next);
    },
    [onChangeSubTab]
  );

  const subTabFade = useSharedValue(1);
  const firstSubTabRender = useRef(true);

  useEffect(() => {
    if (firstSubTabRender.current) {
      firstSubTabRender.current = false;
      return;
    }
    if (reduceMotion) {
      cancelAnimation(subTabFade);
      subTabFade.value = 1;
      return;
    }
    const [x1, y1, x2, y2] = MOTION_CURVES.q;
    cancelAnimation(subTabFade);
    subTabFade.value = Platform.OS === 'android' ? 0.88 : 0;
    subTabFade.value = withTiming(1, {
      duration: Platform.OS === 'android' ? 160 : 240,
      easing: Easing.bezier(x1, y1, x2, y2),
    });
    return () => cancelAnimation(subTabFade);
  }, [activeSubTab, reduceMotion, subTabFade]);

  const subTabContentStyle = useAnimatedStyle(() => ({
    flex: 1,
    minHeight: 0,
    opacity: subTabFade.value,
    transform: [{ translateY: interpolate(subTabFade.value, [0, 1], [8, 0], Extrapolation.CLAMP) }],
  }));

  const [showFullCalendar, setShowFullCalendar] = useState(false);

  // Estados de busca retrátil e modal de filtros (vito-telas.html)
  const [searchOpen, setSearchOpen] = useState(false);
  const [taskSearchQuery, setTaskSearchQuery] = useState('');
  const [filters, setFilters] = useState<AgendaFilterState>(DEFAULT_AGENDA_FILTER);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [actionEvent, setActionEvent] = useState<Event | null>(null);
  const [financeEvent, setFinanceEvent] = useState<Event | null>(null);

  const activeFilterCount = countActiveAgendaFilters(filters);
  const isFiltering = activeFilterCount > 0 || !!filters.query;

  const totalResultsCount = useMemo(() => {
    if (isFiltering) {
      return filterAgendaEvents(home.events, filters).length;
    }
    return home.dayEvents.length + home.upcomingEvents.length;
  }, [home.events, home.dayEvents, home.upcomingEvents, filters, isFiltering]);

  useEffect(() => {
    onSubViewChange(showSummaries || showFullCalendar);
  }, [showSummaries, showFullCalendar, onSubViewChange]);

  useEffect(() => {
    onModalChange(filterModalVisible || !!actionEvent || !!financeEvent);
  }, [filterModalVisible, actionEvent, financeEvent, onModalChange]);

  // Ação contextual de evento via Vito Action Sheet inteligente (ou sheet financeiro F12)
  const handleEventAction = useCallback((item: Event) => {
    if (item.source === 'vito_finance' || item.category === 'finance') {
      setFinanceEvent(item);
      return;
    }
    setActionEvent(item);
  }, []);

  const handleCreatePrompt = useCallback(() => {
    setShowSummaries(false);
    setShowFullCalendar(false);
    if (activeSubTab === 'tasks') {
      chatPromptBus.askAssistant(
        'Quero criar uma nova tarefa. Me pergunte o título e o prazo, ou sugira como organizar minhas pendências de hoje.',
      );
      return;
    }
    if (activeSubTab === 'booking') {
      chatPromptBus.askAssistant(
        'Quero criar um novo link de agendamento ou votação de reunião.',
      );
      return;
    }
    chatPromptBus.askAssistant('Quero agendar um novo compromisso na minha agenda. Me pergunte título, data e horário.');
  }, [activeSubTab, setShowSummaries]);

  const pendingTodos = useMemo(() => home.todos.filter((t) => t.status !== 'completed'), [home.todos]);
  const completedTodosList = useMemo(() => home.todos.filter((t) => t.status === 'completed'), [home.todos]);
  const todayTodos = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return pendingTodos.filter((t) => !t.due_date || t.due_date.slice(0, 10) <= todayIso);
  }, [pendingTodos]);

  // Subtítulo dinâmico por sub-aba (Dia · Tarefas · Booking)
  const headerSubtitle = useMemo(() => {
    if (activeSubTab === 'tasks') {
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      const overdue = pendingTodos.filter((t) => {
        if (!t.due_date) return false;
        const ms = new Date(t.due_date.length === 10 ? `${t.due_date}T23:59:59` : t.due_date).getTime();
        return !Number.isNaN(ms) && ms < dayStart.getTime();
      }).length;
      return `${pendingTodos.length} ativas · ${overdue} atrasadas · ${completedTodosList.length} concluídas`;
    }
    if (activeSubTab === 'booking') {
      return 'Links e votações de horário';
    }
    const today = new Date();
    const wk = today
      .toLocaleDateString('pt-BR', { weekday: 'short' })
      .replace('.', '');
    const wkCap = wk.charAt(0).toUpperCase() + wk.slice(1);
    const mo = today
      .toLocaleDateString('pt-BR', { month: 'short' })
      .replace('.', '');
    const evCount = home.dayEvents.length;
    const evLabel = evCount === 1 ? '1 evento' : `${evCount} eventos`;
    return `${wkCap}, ${today.getDate()} ${mo} · ${evLabel}`;
  }, [activeSubTab, home.dayEvents.length, pendingTodos, completedTodosList.length]);

  return (
    <View style={[styles.tabRoot, { backgroundColor: 'transparent' }]}>
      <Header
        activeTab="calendar"
        align="left"
        subtitle={headerSubtitle}
        showSearchButton={activeSubTab !== 'booking'}
        searchOpen={searchOpen}
        onToggleSearch={() => setSearchOpen((prev) => !prev)}
        searchQuery={activeSubTab === 'tasks' ? taskSearchQuery : filters.query}
        onSearchChange={(q) => {
          if (activeSubTab === 'tasks') setTaskSearchQuery(q);
          else setFilters((f) => ({ ...f, query: q }));
        }}
        searchPlaceholder={activeSubTab === 'tasks' ? 'Pesquisar tarefas...' : 'Pesquisar eventos, locais...'}
        onPressFilter={activeSubTab === 'day' ? () => setFilterModalVisible(true) : undefined}
        hasActiveFilters={activeSubTab === 'day' && activeFilterCount > 0}
        onPressBooking={() => setSubTab('booking')}
        contextualActions={
          <HeaderRoundButton
            icon="auto-awesome"
            onPress={handleCreatePrompt}
            accessibilityLabel={
              activeSubTab === 'tasks'
                ? 'Pedir ao Vito: nova tarefa'
                : activeSubTab === 'booking'
                  ? 'Pedir ao Vito: novo link'
                  : 'Pedir ao Vito: novo evento'
            }
            variant="primary"
            size={20}
          />
        }
      />

      {/* Switcher Dia · Tarefas · Booking (LiquidSegmentedControl unificado com Rotinas) */}
      <View style={[styles.switcherWrap, getCenteredContentStyle(layout)]}>
        <LiquidSegmentedControl
          options={PLANOS_SUBTABS}
          value={activeSubTab}
          onChange={(id) => setSubTab(id as PlanosSubTab)}
          testID="planos-segmented"
        />
      </View>

      <Animated.View style={subTabContentStyle}>
      {activeSubTab === 'day' ? (
        <AgendaView
          events={home.events}
          loading={home.loading}
          refreshing={home.refreshing}
          onRefresh={home.onRefresh}
          selectedDate={home.selectedDate}
          onSelectDate={home.setSelectedDate}
          dayEvents={home.dayEvents}
          upcomingEvents={home.upcomingEvents}
          eventDates={home.eventDates}
          totalTodos={home.todos.length}
          completedTodos={completedTodosList.length}
          isTodaySelected={home.isTodaySelected}
          isKeyboardOpen={keyboardOpen}
          onDeleteEvent={home.handleDeleteEvent}
          onEditEvent={handleEventAction}
          onAiEvent={handleEventAction}
          onCreateEvent={handleCreatePrompt}
          onOpenFullCalendar={() => setShowFullCalendar(true)}
          onOpenSummaries={() => setShowSummaries(true)}
          filters={filters}
          onFiltersChange={setFilters}
          todayTodos={todayTodos}
          onToggleTodo={home.handleToggleTodo}
          onOpenTasks={() => setSubTab('tasks')}
          onResolveTodoWithVito={(todo) =>
            chatPromptBus.askAssistant(`Me ajude a resolver a tarefa "${todo.title}".`)
          }
          onReserveStudyBlock={async () => {
            const start = new Date(home.selectedDate);
            start.setHours(14, 0, 0, 0);
            const end = new Date(home.selectedDate);
            end.setHours(16, 0, 0, 0);
            await home.handleCreateEvent({
              title: 'Bloco de estudo',
              start_at: start.toISOString(),
              end_at: end.toISOString(),
            });
          }}
        />
      ) : activeSubTab === 'tasks' ? (
        <TasksScreen
          todos={home.todos}
          pendingTodos={pendingTodos}
          completedTodosList={completedTodosList}
          completedCount={completedTodosList.length}
          loading={home.loading}
          refreshing={home.refreshing}
          onRefresh={home.onRefresh}
          onToggleTodo={home.handleToggleTodo}
          onDeleteTodo={home.handleDeleteTodo}
          onToggleSubtask={home.handleToggleSubtask}
          onAddSubtask={home.handleAddSubtask}
          onDeleteSubtask={home.handleDeleteSubtask}
          onSaveTodoFull={home.handleCreateTodo}
          onUpdateTodoFull={home.handleUpdateTodo}
          onOpenEventCreate={(title, date) =>
            chatPromptBus.askAssistant(
              `Agendar compromisso na agenda para a pendência "${title}"${date ? ` no dia ${date}` : ''}.`,
            )
          }
          searchQuery={taskSearchQuery}
          onSearchChange={setTaskSearchQuery}
          searchOpen={searchOpen}
        />
      ) : (
        <BookingScreen onSubViewChange={onBookingSubViewChange} />
      )}
      </Animated.View>

      {/* Modal de Filtros Avançados da Agenda */}
      <AgendaFilterModal
        visible={filterModalVisible}
        onClose={() => setFilterModalVisible(false)}
        filters={filters}
        onFiltersChange={setFilters}
        resultCount={totalResultsCount}
      />

      {/* Modal de Ações Rápidas para Marcos Financeiros na Agenda (F12) */}
      <FinanceCalendarEventSheet
        visible={!!financeEvent}
        event={financeEvent}
        onClose={() => setFinanceEvent(null)}
        onOpenFinance={() => DeviceEventEmitter.emit('vito:open-finance')}
        onAskVito={(prompt) => chatPromptBus.askAssistant(prompt)}
      />

      {/* Modal de Ações Contextuais Inteligentes (Padrão Vito) */}
      <SmartActionSheetModal
        visible={!!actionEvent}
        onClose={() => setActionEvent(null)}
        tag={actionEvent?.source ? `AGENDA • ${actionEvent.source}` : 'COMPROMISSO'}
        title={actionEvent?.title || ''}
        subtitle={actionEvent ? formatEventSubtitle(actionEvent) : undefined}
        actions={
          actionEvent
            ? buildAgendaSmartActions(actionEvent, {
                onAskVitoReschedule: (prompt) => chatPromptBus.askAssistant(prompt),
                onAskVitoMoveTomorrow: (prompt) => chatPromptBus.notify(prompt),
                onAskVitoBriefing: (prompt) => chatPromptBus.notify(prompt),
                onAskVitoCancel: (prompt) => chatPromptBus.notify(prompt),
                onDeleteDirectly: () => {
                  const evId = actionEvent.id;
                  setActionEvent(null);
                  home.handleDeleteEvent(evId);
                },
              })
            : []
        }
      />
      {/* Overlays animados para Resumos e Calendário Mensal */}
      <SectionTransition
        visible={showSummaries}
        mode="push"
        reduceMotion={reduceMotion}
        style={[styles.subOverlay, { backgroundColor: colors.bg }]}
      >
        <ExecutiveSummariesHubView
          onBack={() => setShowSummaries(false)}
          onOpenChatWithPrompt={(prompt) => {
            setShowSummaries(false);
            chatPromptBus.askAssistant(prompt);
          }}
        />
      </SectionTransition>

      <SectionTransition
        visible={showFullCalendar}
        mode="push"
        reduceMotion={reduceMotion}
        style={[styles.subOverlay, { backgroundColor: colors.bg }]}
      >
        <FullMonthCalendarView
          selectedDate={home.selectedDate}
          onSelectDate={home.setSelectedDate}
          onBack={() => setShowFullCalendar(false)}
          events={home.events}
          dayEvents={home.dayEvents}
          eventDates={home.eventDates}
          totalTodos={home.todos.length}
          completedTodos={home.todos.filter((t) => t.status === 'completed').length}
          onEditEvent={handleEventAction}
          onDeleteEvent={home.handleDeleteEvent}
          onCreateEvent={handleCreatePrompt}
        />
      </SectionTransition>
    </View>
  );
};

const styles = StyleSheet.create({
  tabRoot: {
    flex: 1,
    position: 'relative',
  },
  switcherWrap: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 8,
  },
  subOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 40,
  },
});
