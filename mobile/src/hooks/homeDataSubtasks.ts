import type { Dispatch, SetStateAction } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Todo } from '../types';
import { api } from '../services/api';
import { dataSync } from '../services/dataSync';

interface SubtaskHandlerParams {
  getTodos: () => Todo[];
  setTodos: Dispatch<SetStateAction<Todo[]>>;
  todosKey: string;
}

export function createSubtaskHandlers({ getTodos, setTodos, todosKey }: SubtaskHandlerParams) {
  const handleToggleSubtask = async (todoId: string, subtaskId: string) => {
    const previousTodos = getTodos();
    const nextTodos = previousTodos.map((t) => {
      if (t.id !== todoId) return t;
      const subtasks = (t.subtasks || []).map((st) =>
        st.id === subtaskId ? { ...st, completed: !st.completed } : st
      );
      return { ...t, subtasks };
    });
    setTodos(nextTodos);
    AsyncStorage.setItem(todosKey, JSON.stringify(nextTodos)).catch(() => {});

    try {
      const updated = await api.toggleSubtask(todoId, subtaskId);
      setTodos((prev) => {
        const confirmed = prev.map((t) => {
          if (t.id !== todoId) return t;
          const subtasks = (t.subtasks || []).map((st) =>
            st.id === subtaskId ? { ...st, completed: updated.completed } : st
          );
          return { ...t, subtasks };
        });
        AsyncStorage.setItem(todosKey, JSON.stringify(confirmed)).catch(() => {});
        return confirmed;
      });
      dataSync.notify('refresh_todos');
    } catch (e) {
      console.error('Erro ao alternar subtarefa, revertendo:', e);
      setTodos(previousTodos);
      AsyncStorage.setItem(todosKey, JSON.stringify(previousTodos)).catch(() => {});
    }
  };

  const handleAddSubtask = async (todoId: string, title: string) => {
    try {
      const newSubtask = await api.addSubtask(todoId, title);
      setTodos((prev) => {
        const next = prev.map((t) => {
          if (t.id !== todoId) return t;
          const subtasks = [...(t.subtasks || []), newSubtask];
          return { ...t, subtasks };
        });
        AsyncStorage.setItem(todosKey, JSON.stringify(next)).catch(() => {});
        return next;
      });
      dataSync.notify('refresh_todos');
    } catch (e) {
      console.error('Erro ao adicionar subtarefa:', e);
    }
  };

  const handleDeleteSubtask = async (todoId: string, subtaskId: string) => {
    const previousTodos = getTodos();
    const nextTodos = previousTodos.map((t) => {
      if (t.id !== todoId) return t;
      const subtasks = (t.subtasks || []).filter((st) => st.id !== subtaskId);
      return { ...t, subtasks };
    });
    setTodos(nextTodos);
    AsyncStorage.setItem(todosKey, JSON.stringify(nextTodos)).catch(() => {});

    try {
      await api.deleteSubtask(todoId, subtaskId);
      dataSync.notify('refresh_todos');
    } catch (e) {
      console.error('Erro ao excluir subtarefa, revertendo:', e);
      setTodos(previousTodos);
      AsyncStorage.setItem(todosKey, JSON.stringify(previousTodos)).catch(() => {});
    }
  };

  return {
    handleToggleSubtask,
    handleAddSubtask,
    handleDeleteSubtask,
  };
}
