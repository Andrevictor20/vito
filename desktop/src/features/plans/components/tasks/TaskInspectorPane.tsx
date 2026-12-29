import React from 'react';
import { Todo } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Check, Sparkles } from 'lucide-react';
import { formatTaskDatePtBr } from './formatTaskDatePtBr';

interface TaskInspectorPaneProps {
  task: Todo | undefined;
  newSubtaskTitle: string;
  onChangeSubtaskTitle: (val: string) => void;
  onAddSubtask: (e: React.FormEvent) => void;
  onToggleSubtask: (subId: string) => void;
  onAiSubtasks: () => void;
}

export const TaskInspectorPane: React.FC<TaskInspectorPaneProps> = ({
  task,
  newSubtaskTitle,
  onChangeSubtaskTitle,
  onAddSubtask,
  onToggleSubtask,
  onAiSubtasks,
}) => {
  return (
    <aside className="w-[48%] shrink-0 overflow-y-auto p-8 bg-[var(--surf)] space-y-5">
      {task ? (
        <>
          <div>
            <h2 className="text-2xl font-extrabold text-[var(--ink)] leading-tight">
              {task.title}
            </h2>
            <div className="mt-2.5 flex items-center gap-2">
              <span className="inline-block text-xs font-bold px-3 py-0.5 rounded-full bg-[var(--bg)] text-[var(--ink)]">
                {task.priority === 'high' ? 'Alta prioridade' : 'Normal'}
              </span>
              <span className="inline-block text-xs font-medium px-3 py-0.5 rounded-full bg-[var(--bg)] text-[var(--muted)] tabular-nums">
                {formatTaskDatePtBr(task.due_date)}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--muted)] uppercase tracking-wider">
                Subtarefas ({(task.subtasks || []).length})
              </h3>
              <Button
                variant="outline"
                size="sm"
                pill
                onClick={onAiSubtasks}
                leftIcon={<Sparkles size={13} className="text-[var(--purple)]" />}
              >
                Subtarefas IA
              </Button>
            </div>
            <Card padding="lg" className="space-y-3 bg-[var(--bg)]">
              {(task.subtasks || []).length > 0 ? (
                task.subtasks!.map((sub) => (
                  <div
                    key={sub.id}
                    onClick={() => onToggleSubtask(sub.id)}
                    className="flex items-center gap-3 py-1.5 cursor-pointer"
                  >
                    <button
                      type="button"
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                        sub.completed
                          ? 'bg-[var(--purple)] border-[var(--purple)]'
                          : 'border-[var(--line)]'
                      }`}
                    >
                      {sub.completed && <Check size={11} className="text-white" />}
                    </button>
                    <span
                      className={`text-sm font-medium ${
                        sub.completed ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {sub.title}
                    </span>
                  </div>
                ))
              ) : (
                <span className="text-sm text-[var(--muted)]">Sem subtarefas cadastradas.</span>
              )}

              <form onSubmit={onAddSubtask} className="pt-3 border-t border-[var(--line)] flex gap-2">
                <input
                  value={newSubtaskTitle}
                  onChange={(e) => onChangeSubtaskTitle(e.target.value)}
                  placeholder="+ Nova subtarefa..."
                  className="flex-1 px-3 py-1.5 text-sm rounded-xl border border-[var(--line)] bg-[var(--surf)]"
                />
                <Button variant="outline" size="sm" pill type="submit">
                  Adicionar
                </Button>
              </form>
            </Card>
          </div>
        </>
      ) : (
        <p className="text-sm text-[var(--muted)]">Nenhuma tarefa selecionada.</p>
      )}
    </aside>
  );
};
