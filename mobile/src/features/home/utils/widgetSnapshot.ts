import type { FinanceAccount, FinancialSummary } from '../../finance/types/finance';
import type { Bot } from '../../routines/types/routines';

export interface HomeWidgetSnapshot {
  headline: string;
  subtitle: string;
  agenda?: string;
  routines?: string;
  routinesSubtitle?: string;
  routinesDone?: string;
  nextWhen?: string;
  canSpend?: string;
  financeSubtitle?: string;
  card1Label?: string;
  card1Amount?: string;
  card2Label?: string;
  card2Amount?: string;
  water?: string;
  decision?: string;
  budgetPct?: number;
  updatedAtIso: string;
  deepLinkChat: string;
  deepLinkVoice: string;
  deepLinkRoutines: string;
  deepLinkFinance: string;
}

export interface WidgetCandidateItem {
  title: string;
  timeLabel?: string;
  kind?: 'event' | 'todo' | 'reminder';
}

export interface WidgetSnapshotExtras {
  routines?: string;
  routinesSubtitle?: string;
  routinesDone?: string;
  canSpend?: string;
  financeSubtitle?: string;
  card1Label?: string;
  card1Amount?: string;
  card2Label?: string;
  card2Amount?: string;
  water?: string;
  decision?: string;
  budgetPct?: number;
}

export interface WidgetSourcesInput {
  bots?: Partial<Bot>[] | null;
  summary?: Partial<FinancialSummary> | null;
  accounts?: Partial<FinanceAccount>[] | null;
}

export interface WidgetServerFetcher {
  listBots: () => Promise<Bot[]>;
  getSummary: () => Promise<FinancialSummary>;
  getAccounts: () => Promise<FinanceAccount[]>;
}

function formatBrl(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `R$ ${safe.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function pickUpcomingWidgetCandidates(
  events: Array<{ title: string; start_at: string; end_at?: string }>,
  todos: Array<{ title: string; status?: string }>,
  now: Date = new Date(),
): WidgetCandidateItem[] {
  const parse = (raw?: string) => {
    const d = raw ? new Date(raw) : new Date(NaN);
    return Number.isNaN(d.getTime()) ? new Date(0) : d;
  };
  const nextEvent = events
    .filter((ev) => parse(ev.end_at || ev.start_at) >= now)
    .sort((a, b) => parse(a.start_at).getTime() - parse(b.start_at).getTime())[0];
  if (nextEvent) {
    return [{
      title: nextEvent.title,
      timeLabel: parse(nextEvent.start_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      kind: 'event',
    }];
  }
  const nextTodo = todos.find((t) => t.status !== 'completed');
  return nextTodo ? [{ title: nextTodo.title, kind: 'todo' }] : [];
}

/**
 * Converte fontes reais do backend (bots, resumo financeiro e contas) em extras do widget DS v6.
 */
export function buildWidgetExtrasFromSources({ bots, summary, accounts }: WidgetSourcesInput): WidgetSnapshotExtras {
  const extras: WidgetSnapshotExtras = {};
  const list = Array.isArray(bots) ? bots : [];
  if (list.length > 0) {
    const activeBots = list.filter((b) => b.status === 'active');
    extras.routinesDone = `${activeBots.length}/${list.length}`;
    if (activeBots.length > 0) {
      extras.routines = `${activeBots.length}/${list.length} ativas`;
      const firstHabit = activeBots.find((b) => b.archetype === 'habit') ?? activeBots[0];
      if (firstHabit?.title) extras.routinesSubtitle = firstHabit.title;
    }
    const waterBot = activeBots.find((b) => /água|agua|hidrata/i.test(`${b.title ?? ''} ${b.habit_unit ?? ''}`));
    if (waterBot) {
      const done = waterBot.habit_done_today ?? 0;
      const target = waterBot.habit_target_today;
      extras.water = target && target > 0 ? `${done} de ${target}` : `${done} ${waterBot.habit_unit || 'hoje'}`;
    }
    const pendingTitle = list.find((b) => b.pending && b.pending.length > 0)?.pending?.[0]?.title;
    if (pendingTitle) extras.decision = pendingTitle;
  }

  if (summary) {
    if (typeof summary.safe_to_spend_daily === 'number' && Number.isFinite(summary.safe_to_spend_daily)) {
      extras.canSpend = formatBrl(summary.safe_to_spend_daily);
    }
    if (typeof summary.monthly_spend_planned === 'number' && summary.monthly_spend_planned > 0) {
      const spent = typeof summary.monthly_spend_actual === 'number' ? summary.monthly_spend_actual : 0;
      const left = Math.max(0, summary.monthly_spend_planned - spent);
      extras.financeSubtitle = `Restam ${formatBrl(left)} de ${formatBrl(summary.monthly_spend_planned)}`;
    }
    const rawPct = typeof summary.safe_to_spend_budget_percent === 'number'
      ? summary.safe_to_spend_budget_percent
      : summary.pace_percent;
    if (typeof rawPct === 'number' && Number.isFinite(rawPct)) {
      extras.budgetPct = Math.max(0, Math.min(100, Math.round(rawPct)));
    }
  }

  const accList = Array.isArray(accounts) ? accounts.filter((a) => a.name) : [];
  if (accList[0]) {
    extras.card1Label = accList[0].name;
    extras.card1Amount = formatBrl(Math.abs(accList[0].balance ?? 0));
  }
  if (accList[1]) {
    extras.card2Label = accList[1].name;
    extras.card2Amount = formatBrl(Math.abs(accList[1].balance ?? 0));
  }

  return extras;
}

/**
 * Busca bots, resumo e contas em paralelo (resiliente a falhas/offline) e atualiza o snapshot nativo.
 */
export async function syncFullHomeWidgetFromServer(
  items: WidgetCandidateItem[],
  fetcher: WidgetServerFetcher,
): Promise<HomeWidgetSnapshot> {
  const [botsRes, summaryRes, accountsRes] = await Promise.allSettled([
    fetcher.listBots(),
    fetcher.getSummary(),
    fetcher.getAccounts(),
  ]);
  const extras = buildWidgetExtrasFromSources({
    bots: botsRes.status === 'fulfilled' ? botsRes.value : null,
    summary: summaryRes.status === 'fulfilled' ? summaryRes.value : null,
    accounts: accountsRes.status === 'fulfilled' ? accountsRes.value : null,
  });
  return syncHomeWidgetSnapshot(items, extras);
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
    deepLinkRoutines: 'vito://routines',
    deepLinkFinance: 'vito://finance',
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
