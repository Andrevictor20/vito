export type MainTabType = 'chat' | 'calendar' | 'tasks' | 'finance' | 'triggers' | 'booking' | 'profile';

export const TAB_ORDER: readonly MainTabType[] = ['chat', 'calendar', 'tasks', 'finance', 'triggers', 'booking', 'profile'] as const;

/**
 * Retorna o índice numérico correspondente à aba informada.
 */
export function getIndexForTab(tab: MainTabType): number {
  const index = TAB_ORDER.indexOf(tab);
  return index >= 0 ? index : 0;
}

/**
 * Retorna a aba correspondente ao índice numérico, com proteção contra limites.
 */
export function getTabForIndex(index: number): MainTabType {
  if (index <= 0) return TAB_ORDER[0];
  if (index >= TAB_ORDER.length - 1) return TAB_ORDER[TAB_ORDER.length - 1];
  return TAB_ORDER[index];
}

/**
 * Calcula o índice da página mais próxima com base no deslocamento horizontal e largura do container.
 */
export function calculatePageIndex(contentOffsetX: number, screenWidth: number): number {
  if (screenWidth <= 0) return 0;
  const rawIndex = Math.round(contentOffsetX / screenWidth);
  return Math.max(0, Math.min(rawIndex, TAB_ORDER.length - 1));
}

/**
 * Calcula a posição X em pixels para a rolagem programada da aba informada.
 */
export function calculateScrollTarget(tab: MainTabType, screenWidth: number): number {
  const index = getIndexForTab(tab);
  return Math.max(0, index * screenWidth);
}

/**
 * Aplica resistência elástica (rubber-band) progressiva quando o progresso
 * ultrapassa os limites [min, max] do pager.
 */
export function clampWithRubberBand(
  value: number,
  min: number,
  max: number,
  factor = 0.24
): number {
  'worklet';
  if (!Number.isFinite(value)) return min;
  if (value < min) {
    const excess = min - value;
    return min - (excess * factor) / (1 + excess * 0.6);
  }
  if (value > max) {
    const excess = value - max;
    return max + (excess * factor) / (1 + excess * 0.6);
  }
  return value;
}

/**
 * Resolve o índice alvo de um swipe horizontal contínuo considerando deslocamento,
 * velocidade do dedo e proteção contra pulo acidental de múltiplas abas.
 */
export function resolveSwipeTargetIndex(params: {
  startIndex: number;
  currentProgress: number;
  velocityX: number;
  pageWidth: number;
  count: number;
  distanceThreshold?: number;
  velocityThreshold?: number;
}): number {
  'worklet';
  const maxIndex = Math.max(0, params.count - 1);
  if (maxIndex === 0) return 0;

  const start = Math.max(0, Math.min(maxIndex, Math.round(params.startIndex)));
  const distanceThreshold = params.distanceThreshold ?? 0.22;
  const velocityThreshold = params.velocityThreshold ?? 480;
  const delta = params.currentProgress - start;

  let target = start;
  if (delta > distanceThreshold || params.velocityX < -velocityThreshold) {
    target = start + 1;
  } else if (delta < -distanceThreshold || params.velocityX > velocityThreshold) {
    target = start - 1;
  } else {
    target = Math.round(params.currentProgress);
  }

  return Math.max(0, Math.min(maxIndex, Math.max(start - 1, Math.min(start + 1, target))));
}

/**
 * Avalia se o gesto de swipe horizontal deve ser temporariamente prevenido
 * (por exemplo, quando o usuário está digitando no chat ou interagindo com modal/sub-tela).
 */
export function shouldPreventSwipe(params: {
  isKeyboardOpen: boolean;
  hasModal: boolean;
  hasSubScreen: boolean;
}): boolean {
  return params.isKeyboardOpen || params.hasModal || params.hasSubScreen;
}

export type BackAction =
  | { type: 'CLOSE_SUBSCREEN'; handled: true }
  | { type: 'CLOSE_MODAL'; handled: true }
  | { type: 'NAVIGATE_TO_TAB'; targetTab: MainTabType; handled: true }
  | { type: 'EXIT_APP'; handled: false };

/**
 * Empilha a aba anterior ao navegar entre seções, evitando duplicatas consecutivas.
 */
export function pushTabHistory(
  history: MainTabType[],
  previousTab: MainTabType,
  nextTab: MainTabType,
  maxLength = 20
): MainTabType[] {
  if (previousTab === nextTab) return history;
  if (history.length > 0 && history[history.length - 1] === previousTab) {
    return history;
  }
  const next = [...history, previousTab];
  if (next.length > maxLength) {
    return next.slice(next.length - maxLength);
  }
  return next;
}

/**
 * Remove e retorna a última aba visitada da pilha de histórico.
 */
export function popTabHistory(history: MainTabType[]): {
  targetTab: MainTabType | null;
  nextHistory: MainTabType[];
} {
  if (history.length === 0) {
    return { targetTab: null, nextHistory: [] };
  }
  const nextHistory = history.slice(0, -1);
  return {
    targetTab: history[history.length - 1],
    nextHistory,
  };
}

/**
 * Determina a ação hierárquica a ser executada no botão Voltar do sistema/Android.
 */
export function determineBackAction(params: {
  activeTab: MainTabType;
  hasSubScreen: boolean;
  hasModal: boolean;
  tabHistory?: MainTabType[];
}): BackAction {
  if (params.hasSubScreen) {
    return { type: 'CLOSE_SUBSCREEN', handled: true };
  }
  if (params.hasModal) {
    return { type: 'CLOSE_MODAL', handled: true };
  }
  if (params.tabHistory && params.tabHistory.length > 0) {
    for (let i = params.tabHistory.length - 1; i >= 0; i -= 1) {
      const candidate = params.tabHistory[i];
      if (candidate !== params.activeTab) {
        return { type: 'NAVIGATE_TO_TAB', targetTab: candidate, handled: true };
      }
    }
  }
  if (params.activeTab !== 'chat') {
    return { type: 'NAVIGATE_TO_TAB', targetTab: 'chat', handled: true };
  }
  return { type: 'EXIT_APP', handled: false };
}
