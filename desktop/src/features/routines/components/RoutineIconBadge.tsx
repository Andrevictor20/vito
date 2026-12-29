import React from 'react';
import {
  Calendar,
  Gavel,
  Mail,
  Newspaper,
  Plane,
  Sparkles,
  Tag,
  Wallet,
} from 'lucide-react';

interface RoutineIconBadgeProps {
  icon?: string | null;
  color?: string | null;
  category?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

const TONE_CLASSES: Record<string, string> = {
  fin: 'bg-[var(--fin-bg)] text-[var(--fin)]',
  blue: 'bg-[var(--blue-bg)] text-[var(--blue)]',
  acc: 'bg-[var(--green-bg)] text-[var(--acc)]',
  orange: 'bg-[var(--orange-bg)] text-[var(--orange)]',
  purple: 'bg-[var(--purple-bg)] text-[var(--purple)]',
  red: 'bg-[var(--red-bg)] text-[var(--red)]',
  teal: 'bg-[var(--teal-bg)] text-[var(--teal)]',
};

function pickIcon(icon?: string | null, category?: string | null) {
  const hay = `${icon || ''} ${category || ''}`.toLowerCase();
  if (/wallet|finan|gasto|cobr|boleto|fatura|conta/.test(hay)) return { Icon: Wallet, tone: 'fin' };
  if (/flight|voo|viagem|passag/.test(hay)) return { Icon: Plane, tone: 'blue' };
  if (/offer|pre[çc]o|promo/.test(hay)) return { Icon: Tag, tone: 'acc' };
  if (/gavel|edital|concurso|estudo/.test(hay)) return { Icon: Gavel, tone: 'purple' };
  if (/mail|comunica|follow|whats|mensag/.test(hay)) return { Icon: Mail, tone: 'orange' };
  if (/news|not[íi]cia|resumo/.test(hay)) return { Icon: Newspaper, tone: 'blue' };
  if (/event|projeto|trello|prazo|rotina|agenda/.test(hay)) return { Icon: Calendar, tone: 'teal' };
  return { Icon: Sparkles, tone: 'blue' };
}

export const RoutineIconBadge: React.FC<RoutineIconBadgeProps> = ({
  icon,
  color,
  category,
  size = 'md',
}) => {
  const { Icon, tone } = pickIcon(icon, category);
  const toneClass = TONE_CLASSES[(color || '').toLowerCase()] || TONE_CLASSES[tone] || TONE_CLASSES.blue;
  const dims =
    size === 'lg'
      ? 'w-13 h-13 rounded-2xl'
      : size === 'sm'
        ? 'w-9 h-9 rounded-xl'
        : 'w-11 h-11 rounded-[14px]';
  const iconSize = size === 'lg' ? 24 : size === 'sm' ? 16 : 20;

  return (
    <div
      className={`${dims} ${toneClass} border border-[var(--line)] flex items-center justify-center shrink-0`}
    >
      <Icon size={iconSize} />
    </div>
  );
};
