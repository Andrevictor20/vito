import React, { forwardRef } from 'react';
import { cn } from '../../utils/cn';

export type BadgeVariant =
  | 'default'
  | 'neutral'
  | 'info'
  | 'success'
  | 'danger'
  | 'warning'
  | 'accent'
  | 'purple'
  | 'teal'
  // Aliases de compatibilidade legados
  | 'b'
  | 'g'
  | 'r'
  | 'p'
  | 'o'
  | 't';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  tone?: BadgeVariant;
  size?: 'sm' | 'md';
  pulse?: boolean;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-[var(--bg-surface-alt)] text-[var(--text-primary)]',
  neutral: 'bg-[var(--bg-surface-alt)] text-[var(--text-primary)]',
  info: 'bg-[var(--sky-bg)] text-[var(--sky-fg)]',
  success: 'bg-[var(--emerald-bg)] text-[var(--emerald-fg)]',
  danger: 'bg-[var(--coral-bg)] text-[var(--coral-fg)]',
  warning: 'bg-[var(--amber-bg)] text-[var(--amber-fg)]',
  accent: 'bg-[var(--orange-accent-bg)] text-[var(--orange-accent-fg)]',
  purple: 'bg-[var(--violet-bg)] text-[var(--violet-fg)]',
  teal: 'bg-[var(--mint-bg)] text-[var(--mint-fg)]',
  // Aliases legados
  b: 'bg-[var(--sky-bg)] text-[var(--sky-fg)]',
  g: 'bg-[var(--emerald-bg)] text-[var(--emerald-fg)]',
  r: 'bg-[var(--coral-bg)] text-[var(--coral-fg)]',
  p: 'bg-[var(--violet-bg)] text-[var(--violet-fg)]',
  o: 'bg-[var(--amber-bg)] text-[var(--amber-fg)]',
  t: 'bg-[var(--mint-bg)] text-[var(--mint-fg)]',
};

const pulseColor = (resolved: BadgeVariant): string => {
  if (resolved === 'danger' || resolved === 'r') return 'bg-[var(--coral)]';
  if (resolved === 'success' || resolved === 'g') return 'bg-[var(--emerald)]';
  if (resolved === 'warning' || resolved === 'o') return 'bg-[var(--amber)]';
  return 'bg-current';
};

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
  ({ variant, tone, size = 'sm', pulse = false, className, children, ...props }, ref) => {
    const resolved: BadgeVariant = variant ?? tone ?? 'neutral';

    return (
      <span
        ref={ref}
        className={cn(
          'inline-flex items-center gap-1.5 font-semibold rounded-full select-none leading-none transition-colors',
          size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-xs',
          variantClasses[resolved],
          className
        )}
        {...props}
      >
        {pulse && (
          <span
            className={cn('w-2 h-2 rounded-full inline-block animate-pulse', pulseColor(resolved))}
            aria-hidden="true"
          />
        )}
        <span>{children}</span>
      </span>
    );
  }
);

Badge.displayName = 'Badge';
