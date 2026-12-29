import React from 'react';
import { useLocation } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { triggerCircularThemeReveal, useReduceMotion } from '@/theme/motion';

const ROUTE_LABELS: Record<string, string> = {
  '/conversa': 'Vito',
  '/planos': 'Planos',
  '/colaboracoes': 'Colaborações',
  '/rotinas': 'Rotinas',
  '/financas': 'Finanças',
  '/integracoes': 'Integrações',
  '/voce': 'Você',
  '/notificacoes': 'Notificações',
};

export const StatusBar: React.FC = () => {
  const { pathname } = useLocation();
  const { isDark, toggleTheme } = useTheme();
  const reduceMotion = useReduceMotion();
  const activeLabel = ROUTE_LABELS[pathname] || 'Vito';

  return (
    <footer className="h-8 px-4 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] text-[11px] font-mono text-[var(--text-secondary)] flex items-center justify-between gap-4 shrink-0 select-none">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="w-2 h-2 rounded-full bg-[var(--emerald)] shrink-0"
          aria-hidden="true"
        />
        <span>online</span>
        <span className="opacity-40" aria-hidden="true">·</span>
        <span className="truncate text-[var(--text-primary)]">{activeLabel}</span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden sm:inline-flex items-center gap-2 opacity-80">
          <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10px]">⌘K</kbd>
          <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10px]">⌘B</kbd>
          <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10px]">⌘J</kbd>
          <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10px]">?</kbd>
        </span>

        <button
          type="button"
          onClick={(e) =>
            triggerCircularThemeReveal({
              clientX: e.clientX,
              clientY: e.clientY,
              applyTheme: toggleTheme,
              reduceMotion,
            })
          }
          className="v5-press inline-flex items-center justify-center w-6 h-6 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          title={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
          aria-label={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
        >
          {isDark ? <Sun size={13} /> : <Moon size={13} />}
        </button>
      </div>
    </footer>
  );
};
