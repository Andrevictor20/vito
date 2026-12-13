import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { Todo } from '../../../../types';
import { formatTodoDue } from '../../utils/chatCards';
import { CheckCircleIcon } from '../../../../icons/AppGlyphs';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabNavigationBus, chatPromptBus } from '../../../../services/dataSync';
import { hapticFeedback } from '../../../../theme/motion';
import { BaseInlineCard } from './BaseInlineCard';

interface TodoInlineCardProps {
  todo: Todo;
  onToggle?: (id: string) => void;
  onUndo?: () => void;
}

export const TodoInlineCard: React.FC<TodoInlineCardProps> = ({ todo, onToggle, onUndo }) => {
  const { colors } = useTheme();
  const [undone, setUndone] = useState(false);
  const [completed, setCompleted] = useState(todo.status === 'completed');

  const priorityLabel =
    todo.priority === 'high'
      ? 'Alta'
      : todo.priority === 'medium'
        ? 'Média'
        : 'Baixa';

  const dateLabel = formatTodoDue(todo.due_date);
  const metaPills = [
    dateLabel !== 'Sem prazo' ? dateLabel : null,
    priorityLabel,
    todo.category || 'Tarefas',
  ].filter(Boolean) as string[];

  const handleToggle = () => {
    hapticFeedback.selection();
    setCompleted((prev) => !prev);
    onToggle?.(todo.id);
  };

  return (
    <BaseInlineCard
      icon={<CheckCircleIcon color={colors.purple} size={20} />}
      chipBg={colors.purpleBg}
      eyebrow={undone ? 'TAREFAS · REMOVIDA' : completed ? 'TAREFAS · CONCLUÍDA' : 'TAREFAS · CRIADA'}
      eyebrowColor={completed ? colors.accents?.emerald || colors.purple : colors.purple}
      title={todo.title}
      titleLines={2}
      subtitle={completed ? 'Marcada como concluída' : ''}
      metaPills={metaPills}
      leadingControl={
        <TouchableOpacity
          onPress={handleToggle}
          disabled={undone}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: completed }}
          accessibilityLabel={`Marcar tarefa ${todo.title} como ${completed ? 'pendente' : 'concluída'}`}
          style={[
            styles.checkbox,
            {
              backgroundColor: completed ? colors.accents?.emerald || colors.ink : colors.purpleBg,
              borderColor: completed ? colors.accents?.emerald || colors.ink : colors.purple,
            },
          ]}
        >
          {completed ? (
            <ProtoUiIcon name="check" size={16} color={colors.bg} />
          ) : (
            <CheckCircleIcon color={colors.purple} size={18} />
          )}
        </TouchableOpacity>
      }
      dimmed={undone}
      hideActions={undone}
      secondaryAction={{
        label: 'Desfazer',
        accessibilityLabel: 'Desfazer criação da tarefa',
        onPress: () => {
          hapticFeedback.light();
          setUndone(true);
          if (onUndo) onUndo();
          else chatPromptBus.notify(`Desfazer criação da tarefa "${todo.title}"`);
        },
      }}
      primaryAction={{
        label: 'Ver tarefas',
        accessibilityLabel: 'Ver tarefas',
        onPress: () => {
          hapticFeedback.selection();
          tabNavigationBus.notify('tasks');
        },
      }}
    />
  );
};

const styles = StyleSheet.create({
  checkbox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
