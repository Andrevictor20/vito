export interface HomeWidgetSnapshot {
  headline: string;
  subtitle: string;
  agenda?: string;
  nextWhen?: string;
  canSpend?: string;
  financeSubtitle?: string;
  water?: string;
  decision?: string;
  budgetPct?: number;
  updatedAtIso: string;
  deepLinkChat: string;
  deepLinkVoice: string;
}

export interface WidgetCandidateItem {
  title: string;
  timeLabel?: string;
  kind?: 'event' | 'todo' | 'reminder';
}

export interface WidgetSnapshotExtras {
  canSpend?: string;
  financeSubtitle?: string;
  water?: string;
  decision?: string;
  budgetPct?: number;
}

/**
 * Monta o payload DS v6 dos widgets 2x2, 4x2 e 4x4 da tela inicial (Android Glance / iOS WidgetKit).
 */
export function buildHomeWidgetSnapshot(
  items: WidgetCandidateItem[],
  extras?: WidgetSnapshotExtras,
): HomeWidgetSnapshot {
  const first = items[0];
  const base = !first
    ? {
        headline: 'Livre hoje',
        subtitle: 'Toque para falar ou anotar com o Vito',
        agenda: 'Tudo em dia hoje',
        nextWhen: 'Livre',
      }
    : {
        headline: first.title,
        subtitle: first.timeLabel
          ? `${first.kind === 'event' ? 'Próximo compromisso' : first.kind === 'reminder' ? 'Lembrete' : 'Pendência'} · ${first.timeLabel}`
          : first.kind === 'event'
            ? 'Próximo compromisso'
            : first.kind === 'reminder'
              ? 'Lembrete'
              : 'Pendência',
        agenda: first.timeLabel ? `Até ${first.timeLabel} · ${first.title}` : first.title,
        nextWhen: first.timeLabel || 'Hoje',
      };
  return {
    ...base,
    ...extras,
    updatedAtIso: new Date().toISOString(),
    deepLinkChat: 'vito://chat?mode=text',
    deepLinkVoice: 'vito://chat?mode=voice',
  };
}

/**
 * Sincroniza o snapshot dos Widgets DS v6 no Android (SharedPreferences + AppWidgetManager).
 * No-op seguro em Web, Node e builds sem módulo nativo.
 */
export function syncHomeWidgetSnapshot(
  items: WidgetCandidateItem[],
  extras?: WidgetSnapshotExtras,
): HomeWidgetSnapshot {
  const snap = buildHomeWidgetSnapshot(items, extras);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as {
      NativeModules?: {
        VitoWidgetModule?: {
          updateSnapshot?: (h: string, s: string) => void;
          updateSnapshotJson?: (payload: string) => void;
        };
      };
    };
    const mod = rn.NativeModules?.VitoWidgetModule;
    if (mod?.updateSnapshotJson) {
      mod.updateSnapshotJson(JSON.stringify(snap));
    } else {
      mod?.updateSnapshot?.(snap.headline, snap.subtitle);
    }
  } catch {
    // Ambiente sem React Native (testes Node / Web)
  }
  return snap;
}
