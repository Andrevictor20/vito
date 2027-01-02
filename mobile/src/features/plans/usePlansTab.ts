import { useCallback, useEffect, useMemo, useState } from 'react';
import { dataSync } from '../../services/dataSync';
import { api } from '../../services/api';
import { fetchPlansOverview, type PlansItem, type PlansOverviewResponse } from '../../services/plansApi';
import {
  fetchNegotiations,
  fetchSpaces,
  type Negotiation,
  type Space,
} from '../collaborations/services/collaborationsApi';
import { hapticFeedback } from '../../theme/motion';
import { groupTodayItems, isFinancePlanItem, toDateKey } from './plansHelpers';
import type { TodayCategoryFilter } from './PlansSectionCards';
import type { PlanFormKind, PlanItemFormValues } from './PlanItemFormSheet';

export function usePlansTab() {
  const [selectedDateObj, setSelectedDateObj] = useState<Date>(() => new Date());
  const selectedDate = useMemo(() => toDateKey(selectedDateObj), [selectedDateObj]);
  const [overview, setOverview] = useState<PlansOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFullCalendar, setShowFullCalendar] = useState(false);
  const [quickAddVisible, setQuickAddVisible] = useState(false);
  const [formInitialKind, setFormInitialKind] = useState<PlanFormKind>('task');
  const [editingItem, setEditingItem] = useState<PlansItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<PlansItem | null>(null);
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [categoryFilter, setCategoryFilter] = useState<TodayCategoryFilter>('all');
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [negotiations, setNegotiations] = useState<Negotiation[]>([]);
  const [collabOpen, setCollabOpen] = useState(false);
  const [collabSpaceId, setCollabSpaceId] = useState<string | null>(null);
  const [collabOpenCreate, setCollabOpenCreate] = useState(false);

  const loadSharedPlans = useCallback(async () => {
    try {
      const [sp, neg] = await Promise.all([fetchSpaces(), fetchNegotiations()]);
      setSpaces((sp || []).filter((s) => s.kind !== 'custom_artifact'));
      setNegotiations(neg);
    } catch {
      // Silencioso para não bloquear Planos se offline/sem sessão.
    }
  }, []);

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
    void loadSharedPlans();
  }, [loadSharedPlans]);

  useEffect(() => {
    const unsub1 = dataSync.subscribe('refresh_events', () => void loadOverview(selectedDate));
    const unsub2 = dataSync.subscribe('refresh_todos', () => void loadOverview(selectedDate));
    const unsub3 = dataSync.subscribe('refresh_collaborations', () => void loadSharedPlans());
    return () => {
      unsub1();
      unsub2();
      unsub3();
    };
  }, [loadOverview, loadSharedPlans, selectedDate]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    hapticFeedback.light();
    await Promise.all([loadOverview(selectedDate), loadSharedPlans()]);
    setRefreshing(false);
  }, [loadOverview, loadSharedPlans, selectedDate]);

  const openCollaborations = useCallback((initialSpaceId?: string, openCreate = false) => {
    setCollabSpaceId(initialSpaceId ?? null);
    setCollabOpenCreate(openCreate);
    setCollabOpen(true);
  }, []);

  const closeCollaborations = useCallback(() => {
    setCollabOpen(false);
    void loadSharedPlans();
    void loadOverview(selectedDate);
  }, [loadOverview, loadSharedPlans, selectedDate]);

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

  const toggleTodoDone = useCallback(
    async (item: PlansItem) => {
      const isDone = item.status === 'completed' || item.status === 'done';
      if (isDone) {
        await api.reopenTodo(item.id);
      } else {
        await api.completeTodo(item.id);
      }
      dataSync.notify('refresh_todos');
      await loadOverview(selectedDate);
    },
    [loadOverview, selectedDate]
  );

  const saveItemTitle = useCallback(
    async (it: PlansItem, newTitle: string) => {
      if (it.kind === 'event' || it.kind === 'holiday') {
        await api.updateEvent(it.id, { title: newTitle });
        dataSync.notify('refresh_events');
      } else {
        await api.updateTodo(it.id, { title: newTitle });
        dataSync.notify('refresh_todos');
      }
      await loadOverview(selectedDate);
    },
    [loadOverview, selectedDate]
  );

  const rescheduleTomorrow = useCallback(
    async (it: PlansItem) => {
      if (it.kind === 'event' && it.start_at) {
        const st = new Date(it.start_at);
        const en = it.end_at ? new Date(it.end_at) : new Date(st.getTime() + 60 * 60 * 1000);
        st.setDate(st.getDate() + 1);
        en.setDate(en.getDate() + 1);
        await api.updateEvent(it.id, { start_at: st.toISOString(), end_at: en.toISOString() });
        dataSync.notify('refresh_events');
      } else {
        const tmr = new Date();
        tmr.setDate(tmr.getDate() + 1);
        await api.updateTodo(it.id, { due_date: tmr.toISOString() });
        dataSync.notify('refresh_todos');
      }
      await loadOverview(selectedDate);
    },
    [loadOverview, selectedDate]
  );

  const deleteItem = useCallback(
    async (it: PlansItem) => {
      if (it.kind === 'event' || it.kind === 'holiday') {
        await api.deleteEvent(it.id);
        dataSync.notify('refresh_events');
      } else {
        await api.deleteTodo(it.id);
        dataSync.notify('refresh_todos');
      }
      await loadOverview(selectedDate);
    },
    [loadOverview, selectedDate]
  );

  const createTask = useCallback(
    async (payload: Parameters<typeof api.createTodo>[0]) => {
      await api.createTodo(payload);
      dataSync.notify('refresh_todos');
      await loadOverview(selectedDate);
    },
    [loadOverview, selectedDate]
  );

  const createEvent = useCallback(
    async (payload: Parameters<typeof api.createEvent>[0]) => {
      await api.createEvent(payload);
      dataSync.notify('refresh_events');
      await loadOverview(selectedDate);
    },
    [loadOverview, selectedDate]
  );

  const openCreateForm = useCallback((kind: PlanFormKind = 'task') => {
    setEditingItem(null);
    setFormInitialKind(kind);
    setQuickAddVisible(true);
  }, []);

  const openEditForm = useCallback((item: PlansItem) => {
    setEditingItem(item);
    setFormInitialKind(item.kind === 'reminder' ? 'reminder' : item.kind === 'event' ? 'event' : 'task');
    setQuickAddVisible(true);
  }, []);

  const closeFormSheet = useCallback(() => {
    setQuickAddVisible(false);
    setEditingItem(null);
  }, []);

  const submitForm = useCallback(
    async (values: PlanItemFormValues, target?: PlansItem | null) => {
      if (target) {
        if (target.kind === 'event' || target.kind === 'holiday') {
          await api.updateEvent(target.id, { title: values.title, start_at: values.dateISO });
          dataSync.notify('refresh_events');
        } else {
          await api.updateTodo(target.id, {
            title: values.title,
            due_date: values.dateISO,
            priority: values.priority,
          });
          dataSync.notify('refresh_todos');
        }
        await loadOverview(selectedDate);
        return;
      }
      if (values.kind === 'event') {
        const end = new Date(values.dateISO);
        end.setHours(end.getHours() + 1);
        await api.createEvent({
          title: values.title,
          start_at: values.dateISO,
          end_at: end.toISOString(),
        });
        dataSync.notify('refresh_events');
      } else {
        await api.createTodo({
          title: values.title,
          due_date: values.dateISO,
          remind_at: values.kind === 'reminder' ? values.dateISO : undefined,
          priority: values.priority,
        });
        dataSync.notify('refresh_todos');
      }
      await loadOverview(selectedDate);
    },
    [loadOverview, selectedDate]
  );

  const toggleSelectId = useCallback((id: string) => {
    hapticFeedback.selection();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  }, []);

  const bulkAction = useCallback(
    async (action: 'complete' | 'defer' | 'delete', allItems: PlansItem[]) => {
      const targets = allItems.filter((it) => selectedIds.has(it.id));
      if (targets.length === 0) return;
      hapticFeedback.selection();
      const tmr = new Date();
      tmr.setDate(tmr.getDate() + 1);
      for (const it of targets) {
        try {
          if (action === 'complete' && it.kind !== 'event' && it.kind !== 'holiday') {
            await api.completeTodo(it.id);
          } else if (action === 'defer' && it.kind !== 'event' && it.kind !== 'holiday') {
            await api.updateTodo(it.id, { due_date: tmr.toISOString() });
          } else if (action === 'delete') {
            if (it.kind === 'event' || it.kind === 'holiday') await api.deleteEvent(it.id);
            else await api.deleteTodo(it.id);
          }
        } catch {
          // Segue processando demais itens selecionados.
        }
      }
      clearSelection();
      dataSync.notify('refresh_todos');
      dataSync.notify('refresh_events');
      await loadOverview(selectedDate);
    },
    [selectedIds, clearSelection, loadOverview, selectedDate]
  );

  const q = searchQuery.trim().toLowerCase();
  const filterItems = useCallback(
    (items?: PlansItem[]) => {
      if (!items) return [];
      if (!q) return items;
      return items.filter(
        (it) => it.title.toLowerCase().includes(q) || (it.subtitle || '').toLowerCase().includes(q)
      );
    },
    [q]
  );

  const todayItems = useMemo(() => filterItems(overview?.today), [filterItems, overview?.today]);
  const groupedToday = useMemo(() => groupTodayItems(todayItems), [todayItems]);
  const categoryCounts = useMemo(
    () => ({
      all: todayItems.length,
      event: groupedToday.events.length + groupedToday.holidays.length,
      finance: todayItems.filter((it) => isFinancePlanItem(it)).length,
      task: groupedToday.tasks.length,
      reminder: groupedToday.reminders.length,
    }),
    [todayItems, groupedToday]
  );
  const allActionableDone = useMemo(() => {
    const actionable = todayItems.filter((it) => it.kind === 'task' || (it.kind === 'reminder' && !it.id.startsWith('trig_')));
    return actionable.length > 0 && actionable.every((it) => it.status === 'completed' || it.status === 'done');
  }, [todayItems]);
  const upNextItems = useMemo(() => filterItems(overview?.up_next), [filterItems, overview?.up_next]);
  const backlogItems = useMemo(
    () => filterItems(overview?.backlog_and_done),
    [filterItems, overview?.backlog_and_done]
  );
  const staleTop = overview?.stale_tasks?.[0] ?? null;

  return {
    selectedDateObj,
    setSelectedDateObj,
    overview,
    loading,
    refreshing,
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    showFullCalendar,
    setShowFullCalendar,
    quickAddVisible,
    setQuickAddVisible,
    formInitialKind,
    editingItem,
    openCreateForm,
    openEditForm,
    closeFormSheet,
    submitForm,
    selectedItem,
    setSelectedItem,
    backlogOpen,
    setBacklogOpen,
    selectionMode,
    setSelectionMode,
    selectedIds,
    toggleSelectId,
    clearSelection,
    bulkAction,
    categoryFilter,
    setCategoryFilter,
    groupedToday,
    categoryCounts,
    allActionableDone,
    spaces,
    negotiations,
    collabOpen,
    collabSpaceId,
    collabOpenCreate,
    openCollaborations,
    closeCollaborations,
    reloadSharedPlans: loadSharedPlans,
    onRefresh,
    handleTaskAction,
    toggleTodoDone,
    saveItemTitle,
    rescheduleTomorrow,
    deleteItem,
    createTask,
    createEvent,
    todayItems,
    upNextItems,
    backlogItems,
    staleTop,
  };
}
