import { useCallback, useEffect, useMemo, useState } from 'react';
import { dataSync } from '../../services/dataSync';
import { api } from '../../services/api';
import { fetchPlansOverview, type PlansItem, type PlansOverviewResponse } from '../../services/plansApi';
import { hapticFeedback } from '../../theme/motion';
import { toDateKey } from './plansHelpers';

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
      const tmr = new Date();
      tmr.setDate(tmr.getDate() + 1);
      await api.updateTodo(it.id, { due_date: tmr.toISOString() });
      dataSync.notify('refresh_todos');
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
    selectedItem,
    setSelectedItem,
    backlogOpen,
    setBacklogOpen,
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
