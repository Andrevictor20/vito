import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_TASK_LISTS, TaskListDef } from '../utils/taskQuickAddParser';

const STORAGE_KEY = '@vito_task_custom_lists';

export function useTaskCustomLists() {
  const [lists, setLists] = useState<TaskListDef[]>(DEFAULT_TASK_LISTS);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const custom = JSON.parse(raw) as TaskListDef[];
        if (Array.isArray(custom) && custom.length > 0) {
          const defaultIds = new Set(DEFAULT_TASK_LISTS.map((l) => l.id));
          setLists([...DEFAULT_TASK_LISTS, ...custom.filter((c) => !defaultIds.has(c.id))]);
        }
      })
      .catch(() => {});
  }, []);

  const addCustomList = useCallback((newList: TaskListDef) => {
    setLists((prev) => {
      const next = [...prev, newList];
      const defaultIds = new Set(DEFAULT_TASK_LISTS.map((l) => l.id));
      const customOnly = next.filter((l) => !defaultIds.has(l.id));
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(customOnly));
      return next;
    });
  }, []);

  return { lists, addCustomList };
}
