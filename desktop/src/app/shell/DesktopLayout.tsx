import React, { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, PanelRight, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useGlobalShortcuts } from '@/hooks/useGlobalShortcuts';
import { useUIStore } from '@/store/uiStore';
import { notificationsInboxStore } from '@/services/notificationsInboxStore';
import { getInitials } from '@/utils/userInitials';
import { AppSidebar } from './AppSidebar';
import { CommandPalette } from './CommandPalette';
import { InspectorPane } from './InspectorPane';
import { MiniChatPanel } from './MiniChatPanel';
import { ShortcutsDialog } from './ShortcutsDialog';
import { StatusBar } from './StatusBar';

const PAGE_META: Record<string, { title: string; crumb: string }> = {
  '/conversa': { title: 'Conversa', crumb: 'Seu dia, numa conversa só' },
  '/planos': { title: 'Planos', crumb: 'Sua agenda e suas tarefas' },
  '/colaboracoes': { title: 'Colaborações', crumb: 'Com outras pessoas, decidindo junto' },
  '/rotinas': { title: 'Rotinas', crumb: 'O que roda sozinho por você' },
  '/financas': { title: 'Finanças', crumb: 'Saldo livre, sem susto' },
  '/integracoes': { title: 'Integrações', crumb: 'Apps e ferramentas conectadas' },
  '/voce': { title: 'Você', crumb: 'Conta, autonomia e conexões' },
  '/notificacoes': { title: 'Notificações', crumb: 'Decisões e histórico recente' },
};

export const DesktopLayout: React.FC = () => {
  useGlobalShortcuts();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, logout } = useAuth();

  const setMobileSidebarOpen = useUIStore((s) => s.setMobileSidebarOpen);
  const mobileSidebarOpen = useUIStore((s) => s.mobileSidebarOpen);
  const toggleTodayRail = useUIStore((s) => s.toggleTodayRail);
  const compactDensity = useUIStore((s) => s.compactDensity);
  const unreadCount = useUIStore((s) => s.unreadCount);
  const setUnreadCount = useUIStore((s) => s.setUnreadCount);
  const selectSession = useUIStore((s) => s.selectSession);

  useEffect(() => {
    const onOpenNotifs = () => navigate('/notificacoes');
    const onOpenProfile = () => navigate('/voce');
    window.addEventListener('vito:open-notifications', onOpenNotifs);
    window.addEventListener('vito:open-profile', onOpenProfile);
    return () => {
      window.removeEventListener('vito:open-notifications', onOpenNotifs);
      window.removeEventListener('vito:open-profile', onOpenProfile);
    };
  }, [navigate]);

  useEffect(() => {
    let active = true;
    notificationsInboxStore
      .loadMergedNotifications()
      .then((list) => {
        if (!active) return;
        setUnreadCount(list.filter((n) => n.is_unread).length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [setUnreadCount]);

  const meta = PAGE_META[pathname] || { title: 'Conversa', crumb: 'Seu dia, numa conversa só' };
  const isConversa = pathname === '/conversa';
  const initials = getInitials(user?.name);

  return (
    <div
      className={`h-screen w-screen flex bg-[var(--bg-surface)] text-[var(--text-primary)] overflow-hidden ${
        compactDensity ? 'vito-dsk-compact' : ''
      }`}
    >
      <AppSidebar />

      <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-surface)] overflow-hidden">
        <header className="h-[60px] px-5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
              aria-label="Abrir navegação"
              className="lg:hidden w-9 h-9 rounded-[11px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] shrink-0"
            >
              <Menu size={18} />
            </button>
            <h1 className="text-[17px] font-bold tracking-[-0.015em] text-[var(--text-primary)] whitespace-nowrap">
              {meta.title}
            </h1>
            <span className="hidden sm:inline text-[13.5px] text-[var(--text-muted)] truncate">
              {meta.crumb}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isConversa && (
              <>
                <button
                  type="button"
                  onClick={toggleTodayRail}
                  className="hidden xl:inline-flex items-center gap-2 h-[38px] px-4 rounded-[11px] bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] text-[14px] font-semibold text-[var(--text-primary)] transition-colors"
                >
                  <PanelRight size={16} />
                  <span>Para hoje</span>
                </button>

                <button
                  id="c-new"
                  type="button"
                  onClick={() => {
                    selectSession(null);
                    window.dispatchEvent(new CustomEvent('vito:new-chat'));
                  }}
                  aria-label="Nova conversa"
                  title="Nova conversa (⌘N)"
                  className="inline-flex items-center gap-2 h-[38px] px-4 rounded-[11px] bg-[var(--accent-primary)] text-[var(--on-accent-primary)] text-[14px] font-semibold hover:opacity-90 transition-opacity"
                >
                  <Plus size={16} />
                  <span className="hidden sm:inline">Nova conversa</span>
                </button>
              </>
            )}

            <button
              id="c-notifs"
              type="button"
              onClick={() => navigate('/notificacoes')}
              aria-label="Decisões e notificações"
              title="Notificações (G N)"
              className="relative w-[38px] h-[38px] rounded-[11px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] border border-transparent hover:border-[var(--border-hairline)]"
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span
                  id="c-notifs-n"
                  className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[var(--amber)] ring-2 ring-[var(--bg-surface)]"
                />
              )}
            </button>

            <button
              type="button"
              data-go-perfil
              onClick={() => navigate('/voce')}
              className="lg:hidden w-[36px] h-[36px] rounded-full bg-[var(--accent-primary)] text-[var(--on-accent-primary)] text-xs font-bold flex items-center justify-center"
              aria-label="Perfil e conta"
              title="Você (G V)"
            >
              {initials}
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Encerrar sessão"
              title="Encerrar sessão"
              className="lg:hidden w-[36px] h-[36px] rounded-[11px] flex items-center justify-center text-[var(--orange-accent)] hover:bg-[var(--orange-accent-bg)]"
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>

        <main className="flex-1 min-h-0 flex overflow-hidden relative bg-[var(--bg-surface)]">
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden vito-view-enter" key={pathname}>
            <Outlet />
          </div>
          <InspectorPane />
        </main>

        <StatusBar />
      </div>

      <CommandPalette />
      <MiniChatPanel />
      <ShortcutsDialog />
    </div>
  );
};
