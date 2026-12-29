import React from 'react';
import { Calendar, CheckSquare, Sparkles, Wallet } from 'lucide-react';
import type { ChatCardPayload } from '@/types';

type ActionFeedbackType = 'finance' | 'bot' | 'trigger' | 'todo' | 'event';

interface FeedbackCardStyleSpec {
  icon: React.ReactNode;
  eyebrow: string;
  defaultTitle: string;
  actionLabel: string;
  targetTab: string;
  fg: string;
  bg: string;
}

const FEEDBACK_SPECS: Record<ActionFeedbackType, FeedbackCardStyleSpec> = {
  finance: {
    icon: <Wallet className="w-5 h-5" style={{ color: 'var(--fin)' }} />,
    eyebrow: 'FINANÇAS · REGISTRADO',
    defaultTitle: 'Movimentação financeira registrada',
    actionLabel: 'Ver finanças',
    targetTab: 'finance',
    fg: 'var(--fin)',
    bg: 'var(--fin-bg)',
  },
  bot: {
    icon: <Sparkles className="w-5 h-5" style={{ color: 'var(--orange)' }} />,
    eyebrow: 'ROTINAS · ATIVA',
    defaultTitle: 'Rotina configurada',
    actionLabel: 'Ver rotinas',
    targetTab: 'routines',
    fg: 'var(--orange)',
    bg: 'var(--orange-bg)',
  },
  trigger: {
    icon: <Sparkles className="w-5 h-5" style={{ color: 'var(--orange)' }} />,
    eyebrow: 'ROTINAS · ATIVA',
    defaultTitle: 'Rotina configurada',
    actionLabel: 'Ver rotinas',
    targetTab: 'routines',
    fg: 'var(--orange)',
    bg: 'var(--orange-bg)',
  },
  todo: {
    icon: <CheckSquare className="w-5 h-5" style={{ color: 'var(--acc)' }} />,
    eyebrow: 'TAREFA · ADICIONADA',
    defaultTitle: 'Tarefa criada',
    actionLabel: 'Ver tarefas',
    targetTab: 'tasks',
    fg: 'var(--acc)',
    bg: 'var(--green-bg)',
  },
  event: {
    icon: <Calendar className="w-5 h-5" style={{ color: 'var(--blue)' }} />,
    eyebrow: 'AGENDA',
    defaultTitle: 'Compromisso agendado',
    actionLabel: 'Abrir agenda',
    targetTab: 'calendar',
    fg: 'var(--blue)',
    bg: 'var(--blue-bg)',
  },
};

function isActionFeedbackType(type?: string): type is ActionFeedbackType {
  return type === 'finance' || type === 'bot' || type === 'trigger' || type === 'todo' || type === 'event';
}

export interface ActionFeedbackInlineCardProps {
  card: ChatCardPayload;
  onNavigateTab?: (tab: string) => void;
}

export const ActionFeedbackInlineCard: React.FC<ActionFeedbackInlineCardProps> = ({
  card,
  onNavigateTab,
}) => {
  const cardType: ActionFeedbackType = isActionFeedbackType(card.type) ? card.type : 'todo';
  const spec = FEEDBACK_SPECS[cardType];
  const label = card.action_label || spec.actionLabel;

  return (
    <div
      className="rounded-2xl border p-4 flex items-center gap-3.5 max-w-md"
      style={{
        backgroundColor: 'var(--card)',
        borderColor: 'var(--line)',
      }}
    >
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
        style={{ backgroundColor: spec.bg }}
      >
        {spec.icon}
      </div>

      <div className="min-w-0 flex-1">
        <p
          className="text-[11px] font-semibold tracking-wider uppercase truncate"
          style={{ color: spec.fg }}
        >
          {spec.eyebrow}
        </p>
        <p
          className="text-sm font-semibold leading-snug line-clamp-2 mt-0.5"
          style={{ color: 'var(--ink)' }}
        >
          {card.title || spec.defaultTitle}
        </p>
        {card.subtitle ? (
          <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--ink2)' }}>
            {card.subtitle}
          </p>
        ) : null}
      </div>

      {onNavigateTab ? (
        <button
          type="button"
          onClick={() => onNavigateTab(spec.targetTab)}
          aria-label={label}
          className="shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-opacity hover:opacity-85 cursor-pointer"
          style={{
            backgroundColor: spec.bg,
            color: spec.fg,
          }}
        >
          {label}
        </button>
      ) : null}
    </div>
  );
};
