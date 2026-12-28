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
  bg: '#ffffff',
  ink: '#17191b',
  muted: '#69706d',
  line: '#d6dbd8',
  surf: '#f2f4f3',
  ov: 'rgba(255,255,255,0.92)',
  blue: '#2b7fd4',
  red: '#d6355a',
  orange: '#d9681a',
  acc: '#0b9a5f',
  purple: '#7a4fe0',
  fin: '#a8710a',
};

export const OVERLAY_DARK_THEME: OverlayThemeTokens = {
  mode: 'dark',
  bg: '#121416',
  ink: '#f1f3f2',
  muted: '#9aa3a0',
  line: '#2c3134',
  surf: '#1c1f21',
  ov: 'rgba(28,31,33,0.92)',
  blue: '#5aa2ee',
  red: '#ff6b8a',
  orange: '#ff9a52',
  acc: '#34d399',
  purple: '#a58bff',
  fin: '#f5b93d',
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

export function getPrototypeStateColor(state: ConversationState): string {
  switch (state) {
    case 'LISTENING':
      return '#2B7FD4';
    case 'THINKING':
      return '#D9681A';
    case 'SPEAKING':
      return '#0B9A5F';
    default:
      return '#69706D';
  }
}

export function getPrototypeSpeakerLabel(state: ConversationState): 'VOCÊ' | 'VITO' {
  return state === 'SPEAKING' ? 'VITO' : 'VOCÊ';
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
