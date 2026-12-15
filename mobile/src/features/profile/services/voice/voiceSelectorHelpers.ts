export interface VoiceOption {
  id: 'puck' | 'kore';
  gender: 'masculino' | 'feminino';
  label: string;
  sub: string;
  badge: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'puck',
    gender: 'masculino',
    label: 'Voz Masculina',
    sub: 'Tom natural, conversacional e firme',
    badge: 'Natural',
  },
  {
    id: 'kore',
    gender: 'feminino',
    label: 'Voz Feminina',
    sub: 'Tom natural, caloroso e expressivo',
    badge: 'Natural',
  },
];

export function normalizeVoiceChoice(voice?: string | null): 'puck' | 'kore' {
  if (!voice) return 'puck';
  const v = voice.toLowerCase().trim();
  if (
    v.includes('kore') ||
    v.includes('female') ||
    v.includes('feminino') ||
    v.includes('francisca') ||
    v.includes('mulher')
  ) {
    return 'kore';
  }
  return 'puck';
}

export function getVoiceDisplayLabel(voice?: string | null): string {
  const normalized = normalizeVoiceChoice(voice);
  return normalized === 'kore' ? 'Voz Feminina' : 'Voz Masculina';
}

export function getVoiceEmoji(voice?: string | null): string {
  const normalized = normalizeVoiceChoice(voice);
  return normalized === 'kore' ? '👩' : '👨';
}

export interface GeminiPresetVoice {
  id: string;
  label: string;
  gender: 'masculino' | 'feminino';
  tone: string;
}

export const GEMINI_PRESET_VOICES: GeminiPresetVoice[] = [
  { id: 'Puck', label: 'Puck', gender: 'masculino', tone: 'Conversacional' },
  { id: 'Kore', label: 'Kore', gender: 'feminino', tone: 'Caloroso' },
  { id: 'Aoede', label: 'Aoede', gender: 'feminino', tone: 'Leve' },
  { id: 'Zephyr', label: 'Zephyr', gender: 'feminino', tone: 'Brilhante' },
  { id: 'Leda', label: 'Leda', gender: 'feminino', tone: 'Jovial' },
  { id: 'Charon', label: 'Charon', gender: 'masculino', tone: 'Sério' },
  { id: 'Fenrir', label: 'Fenrir', gender: 'masculino', tone: 'Expressivo' },
  { id: 'Orus', label: 'Orus', gender: 'masculino', tone: 'Firme' },
];

export function resolveGeminiVoiceId(voice?: string | null): string {
  const v = (voice || '').trim().toLowerCase();
  const preset = GEMINI_PRESET_VOICES.find((p) => p.id.toLowerCase() === v);
  if (preset) return preset.id;
  return normalizeVoiceChoice(voice) === 'kore' ? 'Kore' : 'Puck';
}
