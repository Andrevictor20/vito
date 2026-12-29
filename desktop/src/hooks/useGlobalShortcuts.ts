import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '@/store/uiStore';
import { useInspectorStore } from '@/store/inspectorStore';

const G_SEQUENCE_ROUTES: Record<string, string> = {
  h: '/conversa',
  p: '/planos',
  c: '/colaboracoes',
  r: '/rotinas',
  f: '/financas',
  i: '/integracoes',
  v: '/voce',
  s: '/planos?tab=resumos',
  n: '/notificacoes',
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export function useGlobalShortcuts(): void {
  const navigate = useNavigate();

  useEffect(() => {
    let gPressed = false;
    let gTimeout: ReturnType<typeof setTimeout> | null = null;

    const resetG = () => {
      gPressed = false;
      if (gTimeout) {
        clearTimeout(gTimeout);
        gTimeout = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const isMeta = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const editable = isEditableTarget(e.target);

      if (isMeta && key === 'k') {
        e.preventDefault();
        useUIStore.getState().toggleCommandPalette();
        return;
      }

      if (isMeta && key === 'b') {
        e.preventDefault();
        useUIStore.getState().toggleSidebar();
        return;
      }

      if (isMeta && key === 'j') {
        e.preventDefault();
        useUIStore.getState().toggleMiniChat();
        return;
      }

      if (isMeta && e.key === ',') {
        e.preventDefault();
        navigate('/voce');
        return;
      }

      if (isMeta && key === 'n' && !editable) {
        e.preventDefault();
        useUIStore.getState().selectSession(null);
        navigate('/conversa');
        window.dispatchEvent(new CustomEvent('vito:new-chat'));
        return;
      }

      if (e.key === 'Escape') {
        const ui = useUIStore.getState();
        const inspector = useInspectorStore.getState();
        if (ui.commandPaletteOpen) {
          e.preventDefault();
          ui.setCommandPaletteOpen(false);
          return;
        }
        if (ui.shortcutsOpen) {
          e.preventDefault();
          ui.setShortcutsOpen(false);
          return;
        }
        if (ui.miniChatOpen) {
          e.preventDefault();
          ui.setMiniChatOpen(false);
          return;
        }
        if (inspector.open) {
          e.preventDefault();
          inspector.closeInspector();
          return;
        }
        if (ui.mobileSidebarOpen) {
          e.preventDefault();
          ui.setMobileSidebarOpen(false);
        }
        return;
      }

      if (editable || isMeta || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        useUIStore.getState().setShortcutsOpen(true);
        return;
      }

      if (gPressed) {
        resetG();
        const route = G_SEQUENCE_ROUTES[key];
        if (route) {
          e.preventDefault();
          navigate(route);
        }
        return;
      }

      if (key === 'g') {
        gPressed = true;
        gTimeout = setTimeout(resetG, 1200);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      resetG();
    };
  }, [navigate]);
}
