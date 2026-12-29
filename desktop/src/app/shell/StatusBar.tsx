import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { useUIStore } from '@/store/uiStore';
import { triggerCircularThemeReveal, useReduceMotion } from '@/theme/motion';

const ROUTE_LABELS: Record<string, string> = {
  '/conversa': 'Conversa',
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
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();
  const reduceMotion = useReduceMotion();
  const unreadCount = useUIStore((s) => s.unreadCount);
  const compactDensity = useUIStore((s) => s.compactDensity);
  const toggleCompactDensity = useUIStore((s) => s.toggleCompactDensity);
  const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const setShortcutsOpen = useUIStore((s) => s.setShortcutsOpen);

  const activeLabel = ROUTE_LABELS[pathname] || 'Conversa';

  return (
    <footer className="hidden md:flex items-center gap-2 min-h-[34px] px-4 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-secondary)] select-none shrink-0 whitespace-nowrap overflow-hidden">
      <span className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-[7px]">
        <span
          className={`w-[7px] h-[7px] rounded-full shrink-0 ${
            unreadCount > 0 ? 'bg-[var(--amber)]' : 'bg-[#22C55E]'
          }`}
          aria-hidden="true"
        />
        <b className="font-semibold text-[var(--text-primary)]">{activeLabel}</b>
      </span>

      <button
        type="button"
        onClick={() => navigate('/notificacoes')}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
      >
        {unreadCount > 0 ? (
          <>
            <b className="text-[var(--text-primary)]">{unreadCount}</b>
            <span>{unreadCount === 1 ? 'pendência' : 'pendências'}</span>
          </>
        ) : (
          <span>Tudo em dia</span>
        )}
      </button>

      <button
        type="button"
        onClick={() => navigate('/integracoes')}
        className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-[7px] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
      >
        Integrações
      </button>

      <span className="flex-1" />

      <button
        type="button"
        onClick={toggleCompactDensity}
        aria-pressed={compactDensity}
        className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-[7px] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
      >
        {compactDensity ? 'Densidade compacta' : 'Densidade confortável'}
      </button>

      <button
        type="button"
        onClick={() => setShortcutsOpen(true)}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
      >
        <kbd className="px-1 py-0.2 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-semibold">
          ?
        </kbd>
        <span>Atalhos</span>
      </button>

      <button
        type="button"
        onClick={() => setCommandPaletteOpen(true)}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
      >
        <kbd className="px-1 py-0.2 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-semibold">
          ⌘K
        </kbd>
        <span>Buscar ou pedir</span>
      </button>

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
        className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
        title={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
        aria-label={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
      >
        {isDark ? <Sun size={13} /> : <Moon size={13} />}
      </button>
    </footer>
  );
};
