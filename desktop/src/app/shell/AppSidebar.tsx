import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Bell,
  Calendar,
  ChevronLeft,
  MessageSquare,
  Plus,
  Puzzle,
  Search,
  Sparkles,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useReduceMotion } from '@/theme/motion';
import { SidebarFooter } from './SidebarFooter';
import { VitoMascot } from '@/components/common/VitoMascot';
import { MASCOT_PRESETS } from '@/components/mascot/mascotPalettes';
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
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const reduceMotion = useReduceMotion();

  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const mobileOpen = useUIStore((s) => s.mobileSidebarOpen);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const setMobileOpen = useUIStore((s) => s.setMobileSidebarOpen);
  const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const unreadCount = useUIStore((s) => s.unreadCount);
  const selectSession = useUIStore((s) => s.selectSession);

  const [sessions, setSessions] = useState<ConversationSession[]>([]);
  const [tasksCount, setTasksCount] = useState<number>(0);
  const [routinesCount, setRoutinesCount] = useState<number>(0);
  const [thumbStyle, setThumbStyle] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 40,
    visible: false,
  });
  const scrollParentRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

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

  useLayoutEffect(() => {
    const measure = () => {
      const activeBtn = itemRefs.current[pathname];
      const navEl = navRef.current;
      if (activeBtn && navEl) {
        const navRect = navEl.getBoundingClientRect();
        const btnRect = activeBtn.getBoundingClientRect();
        setThumbStyle({
          top: Math.round(btnRect.top - navRect.top),
          height: Math.round(btnRect.height),
          visible: true,
        });
      } else {
        setThumbStyle((prev) => ({ ...prev, visible: false }));
      }
    };
    measure();
    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [pathname, collapsed, unreadCount]);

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
        ref={(el) => {
          itemRefs.current[item.path] = el;
        }}
        type="button"
        onClick={() => handleNav(item.path)}
        aria-current={isActive ? 'page' : undefined}
        className={`relative z-10 w-full flex items-center gap-2.5 h-10 rounded-[11px] text-[14px] font-semibold transition-colors ${
          collapsed ? 'justify-center px-0' : 'px-3'
        } ${
          isActive
            ? 'text-[var(--on-accent-primary)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]/70'
        }`}
      >
        <Icon size={17} className="shrink-0" />
        {!collapsed && (
          <>
            <span className="flex-1 text-left truncate">{item.label}</span>
            {showBadge ? (
              <span
                className={`px-1.5 min-w-[20px] h-[19px] rounded-full text-[11px] font-bold flex items-center justify-center ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--amber-bg)] text-[var(--amber)]'
                }`}
              >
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
      className={`h-full bg-[var(--bg-canvas)] text-[var(--text-primary)] border-r border-[var(--border-hairline)] flex flex-col justify-between shrink-0 select-none transition-[width] duration-300 ${
        collapsed ? 'w-[76px]' : 'w-[248px]'
      }`}
    >
      <div className="flex flex-col min-h-0 flex-1 px-3 pt-4">
        <div className={`flex items-center gap-2.5 pb-3.5 min-h-[48px] ${collapsed ? 'justify-center px-0' : 'px-1.5'}`}>
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="flex items-center gap-2.5 rounded-xl px-1 py-0.5 hover:opacity-85 transition-opacity min-w-0"
            title="Voltar para a página inicial"
            aria-label="Vito, voltar para a página inicial"
          >
            <VitoMascot size={32} skin={MASCOT_PRESETS[0]} darkStage={isDark} animated={false} />
            {!collapsed && (
              <span className="text-[21px] font-extrabold tracking-[-0.03em] lowercase">vito</span>
            )}
          </button>

          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Recolher barra lateral"
              title="Recolher (⌘B)"
              className="ml-auto w-8 h-8 rounded-[9px] flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft size={16} />
            </button>
          )}
        </div>

        {collapsed ? (
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Buscar ou pedir (⌘K)"
            title="Buscar ou pedir (⌘K)"
            className="mx-auto w-10 h-10 mb-3 rounded-[11px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <Search size={16} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="flex items-center gap-2.5 w-full px-3 py-2 mb-3 border border-[var(--border-hairline)] rounded-[11px] bg-[var(--bg-surface)] text-[13.5px] text-[var(--text-muted)] hover:border-[var(--outline)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Search size={15} className="shrink-0" />
            <span className="flex-1 text-left truncate">Buscar ou pedir…</span>
            <kbd className="text-[11px] font-semibold font-mono bg-[var(--bg-surface-hover)] border border-[var(--border-hairline)] rounded px-1.5 py-0.5 text-[var(--text-secondary)]">
              ⌘K
            </kbd>
          </button>
        )}

        <div className="flex-1 overflow-y-auto min-h-0 pr-0.5 space-y-3">
          <nav ref={navRef} className="relative flex flex-col gap-0.5" aria-label="Navegação principal">
            {thumbStyle.visible && (
              <div
                aria-hidden="true"
                className="vito-dsk-nav-thumb pointer-events-none"
                style={{
                  height: `${thumbStyle.height}px`,
                  transform: `translateY(${thumbStyle.top}px)`,
                }}
              />
            )}

            {ORGANIZAR_ITEMS.slice(0, 1).map(renderItem)}

            {!collapsed && (
              <div className="px-3 pt-3 pb-1 text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--text-muted)]">
                Organizar
              </div>
            )}
            {ORGANIZAR_ITEMS.slice(1).map(renderItem)}

            {!collapsed && (
              <div className="px-3 pt-3 pb-1 text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--text-muted)]">
                Dinheiro
              </div>
            )}
            {DINHEIRO_ITEMS.map(renderItem)}

            {!collapsed && (
              <div className="px-3 pt-3 pb-1 text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--text-muted)]">
                Sistema
              </div>
            )}
            {SISTEMA_ITEMS.map(renderItem)}
          </nav>

          {!collapsed && (
            <div className="pt-2.5 border-t border-[var(--border-hairline)] space-y-1.5">
              <div className="px-2.5 text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--text-muted)]">
                Contexto
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center px-0.5">
                <button
                  type="button"
                  onClick={() => handleNav('/planos?tab=tarefas')}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 px-1 hover:border-[var(--outline)] transition-colors"
                >
                  <div className="text-xs font-bold tabular-nums">{tasksCount}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Tarefas</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('/rotinas')}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 px-1 hover:border-[var(--outline)] transition-colors"
                >
                  <div className="text-xs font-bold tabular-nums">{routinesCount}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Rotinas</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('/notificacoes')}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 px-1 hover:border-[var(--outline)] transition-colors"
                >
                  <div className="text-xs font-bold tabular-nums">{unreadCount}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">Alertas</div>
                </button>
              </div>
            </div>
          )}

          {!collapsed && (
            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
              <div className="flex items-center justify-between px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--text-muted)]">
                <span>Conversas</span>
                <button
                  type="button"
                  onClick={() => {
                    selectSession(null);
                    handleNav('/conversa');
                    window.dispatchEvent(new CustomEvent('vito:new-chat'));
                  }}
                  aria-label="Nova conversa"
                  title="Nova conversa (⌘N)"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <Plus size={14} />
                </button>
              </div>

              {sessions.length > 0 && (
                <div ref={scrollParentRef} className="max-h-36 overflow-y-auto px-0.5">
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
                          className="px-2.5 rounded-[10px] text-left text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] truncate"
                        >
                          {session.title || 'Conversa sem título'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <SidebarFooter
        collapsed={collapsed}
        initials={initials}
        userName={user?.name}
        isDark={isDark}
        reduceMotion={reduceMotion}
        onToggleSidebar={toggleSidebar}
        onOpenProfile={() => handleNav('/voce')}
        onToggleTheme={toggleTheme}
        onLogout={() => void logout()}
      />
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
