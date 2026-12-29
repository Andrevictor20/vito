import React, { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, MessageSquare, PanelLeft, Search } from 'lucide-react';
import { useGlobalShortcuts } from '@/hooks/useGlobalShortcuts';
import { useUIStore } from '@/store/uiStore';
import { notificationsInboxStore } from '@/services/notificationsInboxStore';
import { AppSidebar } from './AppSidebar';
import { CommandPalette } from './CommandPalette';
import { InspectorPane } from './InspectorPane';
import { MiniChatPanel } from './MiniChatPanel';
import { ShortcutsDialog } from './ShortcutsDialog';
import { StatusBar } from './StatusBar';

const PAGE_TITLES: Record<string, string> = {
  '/conversa': 'Vito',
  '/planos': 'Planos',
  '/colaboracoes': 'Colaborações',
  '/rotinas': 'Rotinas',
  '/financas': 'Finanças',
  '/integracoes': 'Integrações',
  '/voce': 'Você',
  '/notificacoes': 'Notificações',
};

export const DesktopLayout: React.FC = () => {
  useGlobalShortcuts();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const setMobileSidebarOpen = useUIStore((s) => s.setMobileSidebarOpen);
  const mobileSidebarOpen = useUIStore((s) => s.mobileSidebarOpen);
  const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const toggleMiniChat = useUIStore((s) => s.toggleMiniChat);
  const unreadCount = useUIStore((s) => s.unreadCount);
  const setUnreadCount = useUIStore((s) => s.setUnreadCount);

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
      .catch(() => {
        // silencioso se offline
      });
    return () => {
      active = false;
    };
  }, [setUnreadCount]);

  const handleSidebarTrigger = () => {
    if (window.innerWidth < 1024) {
      setMobileSidebarOpen(!mobileSidebarOpen);
    } else {
      toggleSidebar();
    }
  };

  const title = PAGE_TITLES[pathname] || 'Vito';

  return (
    <div className="h-screen w-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      <AppSidebar />

      <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-surface)] lg:m-2 lg:rounded-[22px] lg:border lg:border-[var(--border-hairline)] overflow-hidden">
        <header className="h-12 px-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleSidebarTrigger}
              aria-label="Alternar barra lateral"
              title="Barra lateral (⌘B)"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] shrink-0"
            >
              <PanelLeft size={17} />
            </button>
            <h1 className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 h-8 px-3 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Search size={13} />
              <span>Buscar...</span>
              <kbd className="font-mono text-[10px] opacity-70">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={toggleMiniChat}
              aria-label="Abrir Mini Chat"
              title="Mini Chat (⌘J)"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <MessageSquare size={14} />
              <kbd className="hidden md:inline font-mono text-[10px] opacity-70">⌘J</kbd>
            </button>

            <button
              type="button"
              onClick={() => navigate('/notificacoes')}
              aria-label="Abrir notificações"
              title="Notificações (G N)"
              className="relative w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--coral)] text-white text-[9px] font-mono flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 min-h-0 flex overflow-hidden relative">
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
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
