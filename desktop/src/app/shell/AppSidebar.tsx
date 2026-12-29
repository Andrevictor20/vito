import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Bell,
  Calendar,
  MessageSquare,
  Moon,
  Puzzle,
  Sparkles,
  Sun,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { triggerCircularThemeReveal, useReduceMotion } from '@/theme/motion';
import { VitoMascot } from '@/components/common/VitoMascot';
import { useUIStore } from '@/store/uiStore';
import { getInitials } from '@/utils/userInitials';
import { api } from '@/services/api';
import type { ConversationSession } from '@/types';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/Tooltip';

interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  shortcut?: string;
}

const ORGANIZAR_ITEMS: ReadonlyArray<NavItem> = [
  { path: '/conversa', label: 'Vito', icon: MessageSquare, shortcut: 'G H' },
  { path: '/planos', label: 'Planos', icon: Calendar, shortcut: 'G P' },
  { path: '/colaboracoes', label: 'Colaborações', icon: Users, shortcut: 'G C' },
  { path: '/rotinas', label: 'Rotinas', icon: Sparkles, shortcut: 'G R' },
];

const DINHEIRO_ITEMS: ReadonlyArray<NavItem> = [
  { path: '/financas', label: 'Finanças', icon: Wallet, shortcut: 'G F' },
];

const SISTEMA_ITEMS: ReadonlyArray<NavItem> = [
  { path: '/integracoes', label: 'Integrações', icon: Puzzle, shortcut: 'G I' },
  { path: '/voce', label: 'Você', icon: User, shortcut: 'G V' },
  { path: '/notificacoes', label: 'Notificações', icon: Bell, shortcut: 'G N' },
];

export const SidebarRail: React.FC<{ onToggle: () => void; collapsed: boolean }> = ({
  onToggle,
  collapsed,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
    title={collapsed ? 'Expandir (⌘B)' : 'Recolher (⌘B)'}
    className="hidden lg:flex w-4 shrink-0 cursor-col-resize items-center justify-center group -ml-2 z-20"
  >
    <span className="h-full w-px bg-transparent group-hover:bg-[var(--outline)]" />
  </button>
);

export const AppSidebar: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const reduceMotion = useReduceMotion();

  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const mobileOpen = useUIStore((s) => s.mobileSidebarOpen);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const setMobileOpen = useUIStore((s) => s.setMobileSidebarOpen);
  const unreadCount = useUIStore((s) => s.unreadCount);
  const selectSession = useUIStore((s) => s.selectSession);

  const [sessions, setSessions] = useState<ConversationSession[]>([]);
  const [tasksCount, setTasksCount] = useState<number>(0);
  const [routinesCount, setRoutinesCount] = useState<number>(0);
  const scrollParentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    api
      .getChatSessions()
      .then((list) => {
        if (active && Array.isArray(list)) setSessions(list.slice(0, 30));
      })
      .catch(() => {
        // resiliente offline/401
      });
    api
      .getTodos('pending')
      .then((list) => {
        if (active && Array.isArray(list)) {
          setTasksCount(list.filter((t) => t.status !== 'completed').length);
        }
      })
      .catch(() => {});
    api.routinesApi
      .getRoutines()
      .then((list) => {
        if (active && Array.isArray(list)) {
          setRoutinesCount(list.filter((r) => r.status !== 'paused').length);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id]);

  const rowVirtualizer = useVirtualizer({
    count: sessions.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 30,
    overscan: 4,
  });

  const handleNav = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = pathname === item.path;
    const showBadge = item.path === '/notificacoes' && unreadCount > 0;

    const btn = (
      <button
        key={item.path}
        type="button"
        onClick={() => handleNav(item.path)}
        aria-current={isActive ? 'page' : undefined}
        className={`w-full flex items-center gap-2.5 h-8 rounded-lg text-[13px] font-medium ${
          collapsed ? 'justify-center px-0' : 'px-2.5'
        } ${
          isActive
            ? 'bg-[var(--text-primary)] text-[var(--bg-surface)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
        }`}
      >
        <Icon size={16} className="shrink-0" />
        {!collapsed && (
          <>
            <span className="flex-1 text-left truncate">{item.label}</span>
            {showBadge ? (
              <span className="px-1.5 min-w-[18px] h-[18px] rounded-full bg-[var(--coral)] text-white text-[10px] font-mono flex items-center justify-center">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : item.shortcut ? (
              <kbd className="text-[10px] font-mono opacity-55">{item.shortcut}</kbd>
            ) : null}
          </>
        )}
      </button>
    );

    if (!collapsed) return btn;
    return (
      <Tooltip key={item.path}>
        <TooltipTrigger asChild>{btn}</TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  };

  const initials = getInitials(user?.name);

  const sidebarContent = (
    <aside
      aria-label="Navegação lateral"
      className={`h-full bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-between shrink-0 select-none ${
        collapsed ? 'w-12' : 'w-64'
      }`}
    >
      <div className="flex flex-col min-h-0 flex-1">
        <div className={`h-12 flex items-center gap-2.5 shrink-0 ${collapsed ? 'justify-center px-0' : 'px-3.5'}`}>
          <VitoMascot size={collapsed ? 24 : 26} animated={false} />
          {!collapsed && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-semibold tracking-tight lowercase">vito</span>
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--emerald)] shrink-0" aria-hidden="true" />
            </div>
          )}
        </div>

        <nav className={`flex-1 overflow-y-auto space-y-4 py-2 ${collapsed ? 'px-1.5' : 'px-2.5'}`} aria-label="Navegação principal">
          <div className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                Organizar
              </div>
            )}
            {ORGANIZAR_ITEMS.map(renderItem)}
          </div>

          <div className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                Dinheiro
              </div>
            )}
            {DINHEIRO_ITEMS.map(renderItem)}
          </div>

          <div className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                Sistema
              </div>
            )}
            {SISTEMA_ITEMS.map(renderItem)}
          </div>

          {!collapsed && (
            <div className="px-2.5 pt-2 border-t border-[var(--border-hairline)] space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                Contexto
              </div>
              <div className="grid grid-cols-3 gap-1 text-center">
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 px-1">
                  <div className="text-xs font-semibold tabular-nums">{tasksCount}</div>
                  <div className="text-[9px] text-[var(--text-secondary)]">Tarefas</div>
                </div>
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 px-1">
                  <div className="text-xs font-semibold tabular-nums">{routinesCount}</div>
                  <div className="text-[9px] text-[var(--text-secondary)]">Rotinas</div>
                </div>
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 px-1">
                  <div className="text-xs font-semibold tabular-nums">{unreadCount}</div>
                  <div className="text-[9px] text-[var(--text-secondary)]">Alertas</div>
                </div>
              </div>
            </div>
          )}

          {!collapsed && sessions.length > 0 && (
            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
              <div className="px-2.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                Conversas
              </div>
              <div ref={scrollParentRef} className="max-h-40 overflow-y-auto px-0.5">
                <div
                  style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }}
                >
                  {rowVirtualizer.getVirtualItems().map((vRow) => {
                    const session = sessions[vRow.index];
                    if (!session) return null;
                    return (
                      <button
                        key={session.id}
                        type="button"
                        onClick={() => {
                          selectSession(session.id);
                          handleNav('/conversa');
                        }}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: `${vRow.size}px`,
                          transform: `translateY(${vRow.start}px)`,
                        }}
                        className="px-2.5 rounded-lg text-left text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] truncate"
                      >
                        {session.title || 'Conversa sem título'}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </nav>
      </div>

      <div className={`border-t border-[var(--border-hairline)] shrink-0 ${collapsed ? 'p-1.5' : 'p-2.5'}`}>
        <div className={`flex items-center gap-2 ${collapsed ? 'justify-center' : ''}`}>
          <button
            type="button"
            onClick={() => handleNav('/voce')}
            className={`flex items-center gap-2 min-w-0 flex-1 rounded-xl p-1.5 hover:bg-[var(--bg-surface-hover)] ${
              collapsed ? 'justify-center flex-none' : ''
            }`}
            title="Abrir Você (G V)"
          >
            <div className="w-7 h-7 rounded-full bg-[var(--text-primary)] text-[var(--bg-surface)] flex items-center justify-center text-[11px] font-semibold shrink-0">
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0 text-left">
                <p className="text-xs font-medium text-[var(--text-primary)] truncate leading-tight">
                  {user?.name || 'André Victor'}
                </p>
                <p className="text-[10px] text-[var(--text-secondary)] truncate">
                  {user?.email || 'conta@vito.app'}
                </p>
              </div>
            )}
          </button>

          {!collapsed && (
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
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] shrink-0"
              aria-label={isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
              title={isDark ? 'Tema claro' : 'Tema escuro'}
            >
              {isDark ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:flex h-full shrink-0">
        {sidebarContent}
        <SidebarRail onToggle={toggleSidebar} collapsed={collapsed} />
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-[var(--shadow-floating)]">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
