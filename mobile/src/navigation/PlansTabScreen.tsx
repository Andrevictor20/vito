import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../icons/ProtoUiIcons';
import { Header, HeaderRoundButton } from '../components/common/Header';
import { VitoGlassSurface } from '../components/glass';
import { useTheme } from '../context/ThemeContext';
import { v5Radii } from '../theme/tokens';
import { hapticFeedback } from '../theme/motion';
import { getCenteredContentStyle, useResponsiveLayout } from '../utils/device/responsiveLayout';
import { chatPromptBus, dataSync } from '../services/dataSync';
import { api } from '../services/api';
import { fetchPlansOverview, type PlansItem, type PlansOverviewResponse } from '../services/plansApi';
import { voiceLensBus } from '../services/voiceLensBus';
import { useHomeDataContext } from './HomeDataProvider';
import { AgendaWeekStrip } from '../features/calendar/components/AgendaWeekStrip';
import { FullMonthCalendarView } from '../features/calendar/components/FullMonthCalendarView';
import { QuickAddPlanSheet } from '../features/calendar/components/QuickAddPlanSheet';
import { PlanItemDetailSheet } from '../features/calendar/components/PlanItemDetailSheet';
import { withHexAlpha } from '../features/finance/utils/financeHelpers';

const WEEKDAY_LABELS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatHourRange(startAt?: string, endAt?: string): string {
  if (!startAt) return '';
  const st = new Date(startAt);
  if (Number.isNaN(st.getTime())) return '';
  const hh = String(st.getHours()).padStart(2, '0');
  const mm = String(st.getMinutes()).padStart(2, '0');
  if (!endAt) return `${hh}:${mm}`;
  const en = new Date(endAt);
  if (Number.isNaN(en.getTime())) return `${hh}:${mm}`;
  return `${hh}:${mm}\n${String(en.getHours()).padStart(2, '0')}:${String(en.getMinutes()).padStart(2, '0')}`;
}

function formatDayBadge(iso?: string): { day: string; mon: string } {
  if (!iso) return { day: '--', mon: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: '--', mon: '' };
  const mons = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  return { day: String(d.getDate()).padStart(2, '0'), mon: mons[d.getMonth()] || '' };
}

export const PlansTabScreen: React.FC = () => {
  const { colors, isDark } = useTheme();
  const layout = useResponsiveLayout();
  const home = useHomeDataContext();
  const [selectedDateObj, setSelectedDateObj] = useState<Date>(() => new Date());
  const selectedDate = useMemo(() => toDateKey(selectedDateObj), [selectedDateObj]);
  const [overview, setOverview] = useState<PlansOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFullCalendar, setShowFullCalendar] = useState(false);
  const [quickAddVisible, setQuickAddVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState<PlansItem | null>(null);
  const [backlogOpen, setBacklogOpen] = useState(false);

  const loadOverview = useCallback(async (dateKey: string) => {
    try {
      const data = await fetchPlansOverview(dateKey);
      setOverview(data);
    } catch {
      // Mantém último snapshot válido se o endpoint estiver temporariamente indisponível.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(selectedDate);
  }, [loadOverview, selectedDate]);

  useEffect(() => {
    const unsub1 = dataSync.subscribe('refresh_events', () => void loadOverview(selectedDate));
    const unsub2 = dataSync.subscribe('refresh_todos', () => void loadOverview(selectedDate));
    return () => {
      unsub1();
      unsub2();
    };
  }, [loadOverview, selectedDate]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    hapticFeedback.light();
    await loadOverview(selectedDate);
    setRefreshing(false);
  }, [loadOverview, selectedDate]);

  const handleTaskAction = useCallback(
    async (task: PlansItem, action: 'complete' | 'reschedule' | 'archive') => {
      hapticFeedback.selection();
      try {
        if (action === 'complete') {
          await api.completeTodo(task.id);
        } else if (action === 'archive') {
          await api.deleteTodo(task.id);
        } else if (action === 'reschedule') {
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          await api.updateTodo(task.id, { due_date: tomorrow.toISOString() });
        }
        await loadOverview(selectedDate);
        dataSync.notify('refresh_todos');
      } catch {
        // Silencioso para não bloquear interação.
      }
    },
    [loadOverview, selectedDate]
  );

  const q = searchQuery.trim().toLowerCase();
  const filterItems = useCallback(
    (items?: PlansItem[]) => {
      if (!items) return [];
      if (!q) return items;
      return items.filter((it) => it.title.toLowerCase().includes(q) || (it.subtitle || '').toLowerCase().includes(q));
    },
    [q]
  );

  const todayItems = useMemo(() => filterItems(overview?.today), [filterItems, overview?.today]);
  const upNextItems = useMemo(() => filterItems(overview?.up_next), [filterItems, overview?.up_next]);
  const backlogItems = useMemo(() => filterItems(overview?.backlog_and_done), [filterItems, overview?.backlog_and_done]);
  const staleTop = overview?.stale_tasks?.[0] ?? null;

  const getItemVisual = useCallback(
    (it: PlansItem): { accent: string; tag: string } => {
      if (it.kind === 'holiday') {
        return { accent: colors.orange, tag: 'Feriado' };
      }
      if (it.kind === 'reminder') {
        return { accent: colors.teal, tag: 'Lembrete' };
      }
      if (it.kind === 'task') {
        return it.is_overdue
          ? { accent: colors.red, tag: 'Atrasada' }
          : { accent: colors.acc, tag: 'Tarefa' };
      }
      const tl = it.title.toLowerCase();
      if (tl.includes('aula') || tl.includes('estudo') || tl.includes('inglês') || tl.includes('ingles') || tl.includes('curso')) {
        return { accent: colors.purple, tag: 'Estudo' };
      }
      if (tl.includes('foco') || tl.includes('reunião') || tl.includes('reuniao') || tl.includes('trabalho')) {
        return { accent: colors.blue, tag: 'Foco' };
      }
      if (tl.includes('feriado') || tl.includes('ano novo') || tl.includes('natal')) {
        return { accent: colors.orange, tag: 'Feriado' };
      }
      return { accent: colors.blue, tag: 'Evento' };
    },
    [colors.acc, colors.blue, colors.orange, colors.purple, colors.red, colors.teal]
  );

  const selectedDayNum = selectedDateObj.getDate();

  if (showFullCalendar) {
    return (
      <FullMonthCalendarView
        selectedDate={selectedDateObj}
        onSelectDate={(d) => {
          setSelectedDateObj(d);
          setShowFullCalendar(false);
        }}
        onBack={() => setShowFullCalendar(false)}
        events={home.events}
        dayEvents={home.dayEvents}
        eventDates={home.eventDates}
        totalTodos={home.todos.length}
        completedTodos={home.todos.filter((t) => t.status === 'completed').length}
        onCreateEvent={() => {
          setShowFullCalendar(false);
          setQuickAddVisible(true);
        }}
      />
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <Header
        activeTab="calendar"
        align="left"
        title="Planos"
        subtitle={overview?.availability_hint || 'Organizando seu dia'}
        contextualActions={
          <>
            <HeaderRoundButton
              icon={searchOpen ? 'close' : 'search'}
              onPress={() => {
                hapticFeedback.selection();
                setSearchOpen((p) => !p);
                if (searchOpen) setSearchQuery('');
              }}
              accessibilityLabel="Buscar planos"
              variant="default"
              size={20}
            />
            <HeaderRoundButton
              icon="add"
              onPress={() => {
                hapticFeedback.selection();
                setQuickAddVisible(true);
              }}
              accessibilityLabel="Adicionar tarefa ou compromisso"
              variant="default"
              size={22}
            />
            <HeaderRoundButton
              icon="auto-awesome"
              onPress={() => {
                hapticFeedback.selection();
                voiceLensBus.setContext({ scope: '@planos', isPrivacyHidden: false });
                chatPromptBus.notify('@planos Resuma meu dia e sugira foco');
              }}
              accessibilityLabel="Pedir ao Vito sobre planos"
              variant="primary"
              size={20}
            />
          </>
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, getCenteredContentStyle(layout), { paddingBottom: 132 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />}
        showsVerticalScrollIndicator={false}
      >
        {searchOpen && (
          <View style={[styles.searchBox, { backgroundColor: colors.surf, borderColor: colors.line }]}>
            <ProtoUiIcon name="search" size={18} color={colors.muted} />
            <TextInput
              style={[styles.searchInput, { color: colors.ink }]}
              placeholder="Buscar compromissos ou tarefas..."
              placeholderTextColor={colors.muted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
            />
          </View>
        )}

        <AgendaWeekStrip
          selectedDate={selectedDateObj}
          onSelectDate={(d) => setSelectedDateObj(d)}
          onExpandCalendar={() => setShowFullCalendar(true)}
          eventDates={home.eventDates}
          events={home.events}
        />

        {loading && !overview ? (
          <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.ink} />
          </VitoGlassSurface>
        ) : (
          <>
            {/* Card proativo Pendência antiga (> 7 dias) */}
            {staleTop && (
              <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.staleCard}>
                <View style={styles.staleHeader}>
                  <ProtoUiIcon name="schedule" size={18} color={colors.orange} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.staleTitle, { color: colors.ink }]}>Pendência antiga</Text>
                    <Text style={[styles.staleSub, { color: colors.muted }]}>
                      {staleTop.title} (há {staleTop.age_days} dias)
                    </Text>
                  </View>
                </View>
                <View style={styles.staleActions}>
                  <TouchableOpacity
                    style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.btn }]}
                    onPress={() => void handleTaskAction(staleTop, 'complete')}
                  >
                    <Text style={[styles.actionPillText, { color: colors.ink }]}>Concluir</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.btn }]}
                    onPress={() => void handleTaskAction(staleTop, 'reschedule')}
                  >
                    <Text style={[styles.actionPillText, { color: colors.ink }]}>Remarcar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionPill, { borderColor: colors.line, backgroundColor: colors.btn }]}
                    onPress={() => void handleTaskAction(staleTop, 'archive')}
                  >
                    <Text style={[styles.actionPillText, { color: colors.muted }]}>Arquivar</Text>
                  </TouchableOpacity>
                </View>
              </VitoGlassSurface>
            )}

            {/* Seção Hoje */}
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Hoje, {selectedDayNum}</Text>
            {todayItems.length === 0 ? (
              <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.emptyCard}>
                <Text style={[styles.mutedText, { color: colors.muted }]}>Sem compromissos pendentes para este dia.</Text>
              </VitoGlassSurface>
            ) : (
              todayItems.map((it) => {
                const vis = getItemVisual(it);
                const tintBg = withHexAlpha(vis.accent, isDark ? 0.14 : 0.08);
                const tagBg = withHexAlpha(vis.accent, isDark ? 0.24 : 0.14);
                if (it.kind === 'holiday') {
                  return (
                    <View
                      key={it.id}
                      style={[
                        styles.holidayBar,
                        { backgroundColor: tintBg, borderColor: withHexAlpha(vis.accent, 0.35), borderLeftWidth: 3.5, borderLeftColor: vis.accent },
                      ]}
                    >
                      <ProtoUiIcon name="event" size={16} color={vis.accent} />
                      <Text style={[styles.holidayText, { color: colors.ink, flex: 1 }]}>{it.title}</Text>
                      <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
                        <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
                      </View>
                    </View>
                  );
                }
                if (it.kind === 'event') {
                  return (
                    <TouchableOpacity
                      key={it.id}
                      style={styles.eventRow}
                      activeOpacity={0.78}
                      onPress={() => setSelectedItem(it)}
                    >
                      <Text style={[styles.eventTime, { color: colors.muted }]}>
                        {formatHourRange(it.start_at, it.end_at)}
                      </Text>
                      <View
                        style={[
                          styles.eventCard,
                          {
                            backgroundColor: tintBg,
                            borderColor: withHexAlpha(vis.accent, 0.28),
                            borderWidth: StyleSheet.hairlineWidth,
                            borderLeftWidth: 3.5,
                            borderLeftColor: vis.accent,
                            borderRadius: v5Radii.card,
                          },
                        ]}
                      >
                        <View style={styles.titleTagRow}>
                          <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
                            {it.title}
                          </Text>
                          <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
                            <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
                          </View>
                        </View>
                        {!!it.subtitle && (
                          <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
                            {it.subtitle}
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                }
                return (
                  <TouchableOpacity
                    key={it.id}
                    activeOpacity={0.78}
                    onPress={() => setSelectedItem(it)}
                  >
                    <View
                      style={[
                        styles.taskCard,
                        {
                          backgroundColor: colors.surf,
                          borderColor: withHexAlpha(vis.accent, 0.3),
                          borderWidth: StyleSheet.hairlineWidth,
                          borderLeftWidth: 3.5,
                          borderLeftColor: vis.accent,
                          borderRadius: v5Radii.card,
                        },
                      ]}
                    >
                      <TouchableOpacity
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={() => void handleTaskAction(it, 'complete')}
                      >
                        <ProtoUiIcon name="radio-button-unchecked" size={20} color={vis.accent} />
                      </TouchableOpacity>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.itemTitle, { color: colors.ink }]} numberOfLines={1}>
                          {it.title}
                        </Text>
                        {!!it.subtitle && (
                          <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
                            {it.subtitle}
                          </Text>
                        )}
                      </View>
                      <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
                        <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}

            {/* Seção Em seguida (estritamente a partir de amanhã) */}
            <Text style={[styles.sectionTitle, { color: colors.ink, marginTop: 6 }]}>Em seguida</Text>
            {upNextItems.length === 0 ? (
              <Text style={[styles.mutedText, { color: colors.muted, paddingHorizontal: 4 }]}>
                Nada agendado para os próximos dias.
              </Text>
            ) : (
              upNextItems.map((it) => {
                const badge = formatDayBadge(it.start_at || it.due_date);
                const vis = getItemVisual(it);
                const tagBg = withHexAlpha(vis.accent, isDark ? 0.24 : 0.14);
                return (
                  <TouchableOpacity
                    key={it.id}
                    activeOpacity={0.78}
                    onPress={() => setSelectedItem(it)}
                    style={[
                      styles.nextCard,
                      {
                        backgroundColor: colors.surf,
                        borderColor: withHexAlpha(vis.accent, 0.26),
                        borderWidth: StyleSheet.hairlineWidth,
                        borderLeftWidth: 3.5,
                        borderLeftColor: vis.accent,
                        borderRadius: v5Radii.card,
                      },
                    ]}
                  >
                    <View style={[styles.dayBadge, { backgroundColor: tagBg }]}>
                      <Text style={[styles.badgeDay, { color: vis.accent }]}>{badge.day}</Text>
                      <Text style={[styles.badgeMon, { color: vis.accent }]}>{badge.mon}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.titleTagRow}>
                        <Text style={[styles.itemTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
                          {it.title}
                        </Text>
                        <View style={[styles.tagPill, { backgroundColor: tagBg }]}>
                          <Text style={[styles.tagPillText, { color: vis.accent }]}>{vis.tag}</Text>
                        </View>
                      </View>
                      {!!it.subtitle && (
                        <Text style={[styles.itemSub, { color: colors.muted }]} numberOfLines={1}>
                          {it.subtitle}
                        </Text>
                      )}
                    </View>
                    <ProtoUiIcon name="chevron-right" size={20} color={colors.muted} />
                  </TouchableOpacity>
                );
              })
            )}

            {/* Accordion discreto: Sem data e concluídas */}
            <TouchableOpacity
              style={[styles.accordionHeader, { borderTopColor: colors.line }]}
              onPress={() => {
                hapticFeedback.selection();
                setBacklogOpen((p) => !p);
              }}
            >
              <Text style={[styles.accordionTitle, { color: colors.ink }]}>
                Sem data e concluídas ({backlogItems.length})
              </Text>
              <ProtoUiIcon name={backlogOpen ? 'expand-less' : 'expand-more'} size={20} color={colors.ink} />
            </TouchableOpacity>
            {backlogOpen && (
              <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={{ paddingHorizontal: 12, paddingVertical: 4 }}>
                {backlogItems.map((it, idx) => {
                  const isDone = it.status === 'completed' || it.status === 'done';
                  return (
                    <TouchableOpacity
                      key={it.id}
                      onPress={() => setSelectedItem(it)}
                      style={[
                        styles.backlogRow,
                        idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
                        { borderBottomWidth: 0, paddingVertical: 10 },
                      ]}
                    >
                      <TouchableOpacity
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={async () => {
                          if (isDone) {
                            await api.reopenTodo(it.id);
                          } else {
                            await api.completeTodo(it.id);
                          }
                          dataSync.notify('refresh_todos');
                          await loadOverview(selectedDate);
                        }}
                      >
                        <ProtoUiIcon
                          name={isDone ? 'check-circle' : 'radio-button-unchecked'}
                          size={19}
                          color={colors.acc}
                        />
                      </TouchableOpacity>
                      <Text
                        style={[
                          styles.backlogText,
                          {
                            color: colors.ink,
                            fontWeight: isDone ? '500' : '600',
                            textDecorationLine: isDone ? 'line-through' : 'none',
                            opacity: isDone ? 0.72 : 1,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {it.title}
                      </Text>
                      <Text style={{ fontSize: 11, fontWeight: '600', color: isDone ? colors.acc : colors.muted }}>
                        {isDone ? 'Reabrir' : 'Editar'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </VitoGlassSurface>
            )}
          </>
        )}
      </ScrollView>

      <PlanItemDetailSheet
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onSaveTitle={async (it, newTitle) => {
          if (it.kind === 'event' || it.kind === 'holiday') {
            await api.updateEvent(it.id, { title: newTitle });
            dataSync.notify('refresh_events');
          } else {
            await api.updateTodo(it.id, { title: newTitle });
            dataSync.notify('refresh_todos');
          }
          await loadOverview(selectedDate);
        }}
        onToggleDone={async (it) => {
          const isDone = it.status === 'completed' || it.status === 'done';
          if (isDone) {
            await api.reopenTodo(it.id);
          } else {
            await api.completeTodo(it.id);
          }
          dataSync.notify('refresh_todos');
          await loadOverview(selectedDate);
        }}
        onRescheduleTomorrow={async (it) => {
          const tmr = new Date();
          tmr.setDate(tmr.getDate() + 1);
          await api.updateTodo(it.id, { due_date: tmr.toISOString() });
          dataSync.notify('refresh_todos');
          await loadOverview(selectedDate);
        }}
        onDelete={async (it) => {
          if (it.kind === 'event' || it.kind === 'holiday') {
            await api.deleteEvent(it.id);
            dataSync.notify('refresh_events');
          } else {
            await api.deleteTodo(it.id);
            dataSync.notify('refresh_todos');
          }
          await loadOverview(selectedDate);
        }}
      />

      <QuickAddPlanSheet
        visible={quickAddVisible}
        defaultDate={selectedDateObj}
        onClose={() => setQuickAddVisible(false)}
        onCreateTask={async (payload) => {
          await api.createTodo(payload);
          dataSync.notify('refresh_todos');
          await loadOverview(selectedDate);
        }}
        onCreateEvent={async (payload) => {
          await api.createEvent(payload);
          dataSync.notify('refresh_events');
          await loadOverview(selectedDate);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 6, gap: 12 },
  monthPill: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  monthPillText: { fontSize: 13, fontWeight: '600' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: { flex: 1, fontSize: 14 },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  weekDayCol: { alignItems: 'center', width: 42, gap: 4 },
  weekLabel: { fontSize: 10, fontWeight: '700' },
  weekCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  weekNum: { fontSize: 14, fontWeight: '700' },
  dotRow: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 4, height: 4, borderRadius: 2 },
  monthBanner: { padding: 12 },
  loadingCard: { padding: 24, alignItems: 'center' },
  staleCard: { padding: 14, gap: 10 },
  staleHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  staleTitle: { fontSize: 14, fontWeight: '700' },
  staleSub: { fontSize: 12, marginTop: 2 },
  staleActions: { flexDirection: 'row', gap: 8 },
  actionPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionPillText: { fontSize: 12, fontWeight: '600' },
  sectionTitle: { fontSize: 16, fontWeight: '700', paddingHorizontal: 2 },
  emptyCard: { padding: 14 },
  holidayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  holidayText: { fontSize: 13, fontWeight: '600' },
  eventRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  eventTime: { width: 44, fontSize: 11, fontWeight: '600', textAlign: 'right' },
  eventCard: { flex: 1, padding: 12 },
  taskCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  itemTitle: { fontSize: 14, fontWeight: '600' },
  itemSub: { fontSize: 12, marginTop: 2 },
  overdueTag: { fontSize: 11, fontWeight: '700' },
  titleTagRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: v5Radii.pill,
  },
  tagPillText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.2 },
  nextCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  dayBadge: { width: 40, paddingVertical: 4, borderRadius: 10, alignItems: 'center' },
  badgeDay: { fontSize: 14, fontWeight: '700' },
  badgeMon: { fontSize: 10, fontWeight: '700' },
  accordionHeader: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accordionTitle: { fontSize: 13, fontWeight: '600' },
  backlogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backlogText: { fontSize: 13, flex: 1 },
  mutedText: { fontSize: 13 },
});
