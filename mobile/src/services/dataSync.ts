import type { Event, Todo } from '../types';
import type { MainTabType } from '../utils/navigation/pagerNavigation';

export type SyncEventType =
  | 'refresh_all'
  | 'refresh_events'
  | 'refresh_todos'
  | 'refresh_triggers'
  | 'refresh_bots'
  | 'refresh_bookings'
  | 'refresh_pending'
  | 'refresh_notifications'
  | 'refresh_finance'
  | 'refresh_ai_providers'
  | 'refresh_collaborations';

export type EntitySyncPayload =
  | { kind: 'event'; item: Event }
  | { kind: 'todo'; item: Todo };

type SyncCallback = () => void;
type EntitySyncCallback = (payload: EntitySyncPayload) => void;

export class DataSyncBus {
  private listeners: Map<SyncEventType, Set<SyncCallback>> = new Map();
  private entityListeners: Set<EntitySyncCallback> = new Set();

  subscribeEntity(callback: EntitySyncCallback): () => void {
    this.entityListeners.add(callback);
    return () => {
      this.entityListeners.delete(callback);
    };
  }

  emitEntity(payload: EntitySyncPayload): void {
    this.entityListeners.forEach((cb) => {
      try {
        cb(payload);
      } catch (err) {
        console.warn(`[dataSync] Erro no entity listener (${payload.kind}):`, err);
      }
    });
  }

  subscribe(eventType: SyncEventType, callback: SyncCallback): () => void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(callback);

    return () => {
      this.listeners.get(eventType)?.delete(callback);
    };
  }

  notify(eventType: SyncEventType = 'refresh_all'): void {
    const executedCallbacks = new Set<SyncCallback>();

    const runCallbacks = (list?: Set<SyncCallback>) => {
      if (!list) return;
      list.forEach((cb) => {
        if (!executedCallbacks.has(cb)) {
          executedCallbacks.add(cb);
          try {
            cb();
          } catch (err) {
            console.warn(`[dataSync] Erro no listener para ${eventType}:`, err);
          }
        }
      });
    };

    if (eventType === 'refresh_all') {
      // 1. Notifica quem escuta refresh_all
      runCallbacks(this.listeners.get('refresh_all'));
      // 2. Propaga em cascata para todos os listeners específicos
      this.listeners.forEach((set, key) => {
        if (key !== 'refresh_all') {
          runCallbacks(set);
        }
      });
    } else {
      // 1. Notifica os ouvintes específicos do tópico
      runCallbacks(this.listeners.get(eventType));
      // 2. Notifica os ouvintes globais de refresh_all
      runCallbacks(this.listeners.get('refresh_all'));
    }
  }
}

export const dataSync = new DataSyncBus();

export interface ChatContextualPrompt {
  question: string;
  focusMode?: string;
  context?: 'agenda' | 'tasks' | 'triggers' | 'booking' | 'profile' | 'finance' | 'general';
  botId?: string;
}

export type ChatPromptItem = string | ChatContextualPrompt;

type ChatPromptCallback = (payload: ChatPromptItem) => void;

class ChatPromptBus {
  private listeners = new Set<ChatPromptCallback>();
  private pendingPrompts: ChatPromptItem[] = [];

  subscribe(cb: ChatPromptCallback): () => void {
    this.listeners.add(cb);
    if (this.pendingPrompts.length > 0) {
      const queued = this.pendingPrompts.splice(0, this.pendingPrompts.length);
      for (const item of queued) {
        try {
          cb(item);
        } catch (err) {
          console.warn('[chatPromptBus] Erro ao drenar fila:', err);
        }
      }
    }
    return () => {
      this.listeners.delete(cb);
    };
  }

  notify(prompt: ChatPromptItem): void {
    if (this.listeners.size === 0) {
      this.pendingPrompts.push(prompt);
      return;
    }
    this.listeners.forEach((cb) => {
      try {
        cb(prompt);
      } catch (err) {
        console.warn('[chatPromptBus] Erro no listener:', err);
      }
    });
  }

  askAssistant(
    question: string,
    focusMode?: string,
    context?: ChatContextualPrompt['context'],
    botId?: string
  ): void {
    this.notify({ question, focusMode, context, botId });
  }
}

export const chatPromptBus = new ChatPromptBus();

// Barramento de navegação lateral direta de abas (§Instagram/TikTok swipe).
export interface DeepLinkTarget {
  tab?: MainTabType;
  subTab?: 'day' | 'tasks' | 'booking';
  chatMode?: 'voice' | 'text';
}

export function resolveDeepLinkTarget(url: string): DeepLinkTarget | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const schemeMatch = trimmed.match(/^vito:\/\/([^?#]+)(\?[^#]*)?/i);
  if (!schemeMatch) return null;
  const host = schemeMatch[1].replace(/\/+$/, '').toLowerCase();
  const query = schemeMatch[2] || '';
  const modeMatch = query.match(/[?&]mode=(voice|text)\b/i);
  const chatMode = modeMatch ? (modeMatch[1].toLowerCase() as 'voice' | 'text') : undefined;

  switch (host) {
    case 'home':
      return { tab: 'chat' };
    case 'calendar':
    case 'agenda':
    case 'plans':
      return { tab: 'calendar', subTab: 'day' };
    case 'tasks':
    case 'tarefas':
      return { tab: 'tasks', subTab: 'tasks' };
    case 'booking':
      return { tab: 'booking', subTab: 'booking' };
    case 'finance':
    case 'financas':
      return { tab: 'finance' };
    case 'routines':
    case 'rotinas':
    case 'radares':
      return { tab: 'triggers' };
    case 'chat':
      return { tab: 'chat', chatMode };
    case 'profile':
    case 'perfil':
      return { tab: 'profile' };
    default:
      return null;
  }
}

type TabNavigationCallback = (tab: MainTabType, target?: DeepLinkTarget) => void;

export class TabNavigationBus {
  private listeners = new Set<TabNavigationCallback>();
  private pendingNavigation: DeepLinkTarget | null = null;

  subscribe(cb: TabNavigationCallback): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  notify(tab: MainTabType, target?: DeepLinkTarget): void {
    if (this.listeners.size === 0) {
      this.pendingNavigation = { ...target, tab };
      return;
    }
    this.listeners.forEach((cb) => {
      try {
        cb(tab, target);
      } catch (err) {
        console.warn('[tabNavigationBus] Erro no listener:', err);
      }
    });
  }

  navigateFromUrl(url: string): boolean {
    const target = resolveDeepLinkTarget(url);
    if (!target || !target.tab) return false;
    this.notify(target.tab, target);
    return true;
  }

  consumePendingAction(): DeepLinkTarget | null {
    const pending = this.pendingNavigation;
    this.pendingNavigation = null;
    return pending;
  }
}

export const tabNavigationBus = new TabNavigationBus();

// Barramento de bloqueio temporário de swipe do Pager/FlatList durante gestos em carrosséis internos (ex.: ChatIdeasDeck).
type PagerSwipeLockCallback = (locked: boolean) => void;

export class PagerSwipeLockBus {
  private listeners = new Set<PagerSwipeLockCallback>();

  subscribe(cb: PagerSwipeLockCallback): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  notify(locked: boolean): void {
    this.listeners.forEach((cb) => {
      try {
        cb(locked);
      } catch (err) {
        console.warn('[pagerSwipeLockBus] Erro no listener:', err);
      }
    });
  }
}

export const pagerSwipeLockBus = new PagerSwipeLockBus();
