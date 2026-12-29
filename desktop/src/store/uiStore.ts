import { create } from 'zustand';

const SIDEBAR_STORAGE_KEY = 'vito_sidebar_collapsed';

function readInitialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function persistSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
  } catch {
    // storage indisponível (modo privado/iframe)
  }
}

export interface UIState {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  commandPaletteOpen: boolean;
  miniChatOpen: boolean;
  shortcutsOpen: boolean;
  todayRailOpen: boolean;
  compactDensity: boolean;
  unreadCount: number;
  pendingChatPrompt: string | null;
  pendingChatBotId: string | null;
  pendingSessionId: string | null;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  setMiniChatOpen: (open: boolean) => void;
  toggleMiniChat: () => void;
  setShortcutsOpen: (open: boolean) => void;
  toggleTodayRail: () => void;
  toggleCompactDensity: () => void;
  setUnreadCount: (count: number) => void;
  queueChatPrompt: (prompt: string, botId?: string | null) => void;
  clearChatQueue: () => void;
  selectSession: (sessionId: string | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: readInitialSidebarCollapsed(),
  mobileSidebarOpen: false,
  commandPaletteOpen: false,
  miniChatOpen: false,
  shortcutsOpen: false,
  todayRailOpen: true,
  compactDensity: false,
  unreadCount: 0,
  pendingChatPrompt: null,
  pendingChatBotId: null,
  pendingSessionId: null,

  toggleSidebar: () =>
    set((state) => {
      const next = !state.sidebarCollapsed;
      persistSidebarCollapsed(next);
      return { sidebarCollapsed: next };
    }),

  setSidebarCollapsed: (collapsed) => {
    persistSidebarCollapsed(collapsed);
    set({ sidebarCollapsed: collapsed });
  },

  setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  toggleCommandPalette: () =>
    set((state) => ({ commandPaletteOpen: !state.commandPaletteOpen })),
  setMiniChatOpen: (open) => set({ miniChatOpen: open }),
  toggleMiniChat: () => set((state) => ({ miniChatOpen: !state.miniChatOpen })),
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  toggleTodayRail: () => set((state) => ({ todayRailOpen: !state.todayRailOpen })),
  toggleCompactDensity: () => set((state) => ({ compactDensity: !state.compactDensity })),
  setUnreadCount: (count) => set({ unreadCount: Math.max(0, count) }),

  queueChatPrompt: (prompt, botId = null) =>
    set({
      pendingChatPrompt: prompt,
      pendingChatBotId: botId ?? null,
    }),

  clearChatQueue: () =>
    set({
      pendingChatPrompt: null,
      pendingChatBotId: null,
    }),

  selectSession: (sessionId) => set({ pendingSessionId: sessionId }),
}));
