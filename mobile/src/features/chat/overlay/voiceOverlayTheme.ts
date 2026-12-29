export type ConversationState = 'LISTENING' | 'THINKING' | 'SPEAKING' | 'IDLE' | 'MINI';

export interface OverlayThemeTokens {
  mode: 'light' | 'dark';
  bg: string;
  ink: string;
  muted: string;
  line: string;
  surf: string;
  ov: string;
  blue: string;
  red: string;
  orange: string;
  acc: string;
  purple: string;
  fin: string;
}

export const OVERLAY_LIGHT_THEME: OverlayThemeTokens = {
  mode: 'light',
  bg: '#FFFFFF',
  ink: '#111113',
  muted: '#55555C',
  line: '#DCDCE0',
  surf: '#F4F4F5',
  ov: 'rgba(247,247,248,0.96)',
  blue: '#1D6FCE',
  red: '#B3261E',
  orange: '#9A5B00',
  acc: '#0B7A3E',
  purple: '#6543C4',
  fin: '#9A5B00',
};

export const OVERLAY_DARK_THEME: OverlayThemeTokens = {
  mode: 'dark',
  bg: '#0A0A0A',
  ink: '#F5F5F7',
  muted: '#B8B8BE',
  line: 'rgba(255,255,255,0.12)',
  surf: '#171717',
  ov: 'rgba(23,23,23,0.96)',
  blue: '#6FAEFF',
  red: '#FF7A86',
  orange: '#F5B04C',
  acc: '#4ADE9A',
  purple: '#B9A2FF',
  fin: '#F5B04C',
};

export function getOverlayTheme(mode: 'light' | 'dark' | boolean): OverlayThemeTokens {
  const isDark = mode === true || mode === 'dark';
  return isDark ? OVERLAY_DARK_THEME : OVERLAY_LIGHT_THEME;
}

export function getCompactStateAccentColor(
  state: ConversationState,
  isMuted: boolean,
  theme: OverlayThemeTokens
): string {
  if (isMuted) return theme.muted;
  switch (state) {
    case 'LISTENING':
      return theme.blue;
    case 'THINKING':
      return theme.orange;
    case 'SPEAKING':
      return theme.acc;
    case 'IDLE':
    case 'MINI':
    default:
      return theme.muted;
  }
}

export function getAuraColor(state: ConversationState): string {
  switch (state) {
    case 'LISTENING':
      return '#10B981';
    case 'THINKING':
      return '#3B82F6';
    case 'SPEAKING':
      return '#8B5CF6';
    default:
      return '#10B981';
  }
}

export function getStateLabel(state: ConversationState): string {
  switch (state) {
    case 'LISTENING':
      return 'Ouvindo você...';
    case 'THINKING':
      return 'Processando...';
    case 'SPEAKING':
      return 'Vito';
    default:
      return 'Pronto';
  }
}

export function getPrototypeStateColor(state: ConversationState, isDark = false): string {
  const palette = isDark ? OVERLAY_DARK_THEME : OVERLAY_LIGHT_THEME;
  switch (state) {
    case 'LISTENING':
      return palette.blue;
    case 'THINKING':
      return palette.orange;
    case 'SPEAKING':
      return palette.acc;
    default:
      return palette.muted;
  }
}

export function getPrototypeSpeakerLabel(state: ConversationState): 'Você' | 'Vito' {
  return state === 'SPEAKING' ? 'Vito' : 'Você';
}

export function getPrototypeHint(state: ConversationState, isMuted: boolean): string {
  if (isMuted) {
    return 'Microfone desativado';
  }
  switch (state) {
    case 'SPEAKING':
      return 'Toque no Vito para interromper';
    case 'THINKING':
      return 'Processando sua solicitação...';
    case 'LISTENING':
    default:
      return 'Fale naturalmente com o Vito';
  }
}
