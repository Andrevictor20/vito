import React from 'react';
import { ChevronRight, LogOut, Moon, Sun } from 'lucide-react';
import { triggerCircularThemeReveal } from '@/theme/motion';

interface SidebarFooterProps {
  collapsed: boolean;
  initials: string;
  userName?: string;
  isDark: boolean;
  reduceMotion: boolean;
  onToggleSidebar: () => void;
  onOpenProfile: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export const SidebarFooter: React.FC<SidebarFooterProps> = ({
  collapsed,
  initials,
  userName,
  isDark,
  reduceMotion,
  onToggleSidebar,
  onOpenProfile,
  onToggleTheme,
  onLogout,
}) => (
  <div className="border-t border-[var(--border-hairline)] p-2.5 space-y-2 shrink-0">
    {collapsed ? (
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Expandir barra lateral"
          title="Expandir (⌘B)"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
        >
          <ChevronRight size={16} />
        </button>
        <button
          type="button"
          onClick={onOpenProfile}
          className="relative w-9 h-9 rounded-full bg-[var(--accent-primary)] text-[var(--on-accent-primary)] flex items-center justify-center text-xs font-bold"
          title="Abrir Você (G V)"
        >
          {initials}
          <span className="absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full bg-[#22C55E] border-2 border-[var(--bg-canvas)]" />
        </button>
        <button
          type="button"
          id="sidebar-logout-btn"
          onClick={onLogout}
          aria-label="Encerrar sessão"
          title="Encerrar sessão"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--orange-accent)] hover:bg-[var(--orange-accent-bg)] transition-colors"
        >
          <LogOut size={16} />
        </button>
      </div>
    ) : (
      <>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenProfile}
            className="flex items-center gap-2.5 min-w-0 flex-1 rounded-xl p-1.5 hover:bg-[var(--bg-surface)] transition-colors"
            title="Abrir Você (G V)"
          >
            <div className="relative w-9 h-9 rounded-full bg-[var(--accent-primary)] text-[var(--on-accent-primary)] flex items-center justify-center text-xs font-bold shrink-0">
              {initials}
              <span className="absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full bg-[#22C55E] border-2 border-[var(--bg-canvas)]" />
            </div>
            <div className="min-w-0 text-left">
              <p className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                {userName || 'Andre Victor'}
              </p>
              <p className="text-[11.5px] text-[var(--text-muted)] truncate">
                online agora
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={(e) =>
              triggerCircularThemeReveal({
                clientX: e.clientX,
                clientY: e.clientY,
                applyTheme: onToggleTheme,
                reduceMotion,
              })
            }
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] shrink-0"
            aria-label={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
            title={isDark ? 'Tema claro' : 'Tema escuro'}
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>

        <button
          type="button"
          id="sidebar-logout-btn"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 h-9 px-3 rounded-[11px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] font-semibold text-[var(--orange-accent)] hover:bg-[var(--orange-accent-bg)] hover:border-[var(--orange-accent)]/30 transition-colors"
        >
          <LogOut size={15} />
          <span>Encerrar sessão</span>
        </button>
      </>
    )}
  </div>
);
