export interface HomeWidgetSnapshot {
  headline: string;
  subtitle: string;
  updatedAtIso: string;
  deepLinkChat: string;
  deepLinkVoice: string;
}

export interface WidgetCandidateItem {
  title: string;
  timeLabel?: string;
  kind?: 'event' | 'todo' | 'reminder';
}

/**
 * Monta o payload enxuto do widget 4x2 da tela inicial (Android Glance / iOS WidgetKit):
 * exibe apenas o próximo compromisso ou a pendência mais urgente + atalhos de 1 toque.
 */
export function buildHomeWidgetSnapshot(items: WidgetCandidateItem[]): HomeWidgetSnapshot {
  const first = items[0];
  if (!first) {
    return {
      headline: 'Tudo em dia hoje',
      subtitle: 'Toque para falar ou digitar com o Vito',
      updatedAtIso: new Date().toISOString(),
      deepLinkChat: 'vito://chat?mode=text',
      deepLinkVoice: 'vito://chat?mode=voice',
    };
  }
  const kindLabel =
    first.kind === 'event' ? 'Próximo compromisso' : first.kind === 'reminder' ? 'Lembrete' : 'Pendência urgente';
  return {
    headline: first.title,
    subtitle: first.timeLabel ? `${kindLabel} · ${first.timeLabel}` : kindLabel,
    updatedAtIso: new Date().toISOString(),
    deepLinkChat: 'vito://chat?mode=text',
    deepLinkVoice: 'vito://chat?mode=voice',
  };
}

/**
 * Sincroniza o snapshot do Widget 4x2 nativo no Android (SharedPreferences + AppWidgetManager).
 * No-op seguro em Web, Node e builds sem módulo nativo.
 */
export function syncHomeWidgetSnapshot(items: WidgetCandidateItem[]): HomeWidgetSnapshot {
  const snap = buildHomeWidgetSnapshot(items);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as {
      NativeModules?: { VitoWidgetModule?: { updateSnapshot?: (h: string, s: string) => void } };
    };
    rn.NativeModules?.VitoWidgetModule?.updateSnapshot?.(snap.headline, snap.subtitle);
  } catch {
    // Ambiente sem React Native (testes Node / Web)
  }
  return snap;
}
