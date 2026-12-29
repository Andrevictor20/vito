import type { Bot } from '../types/bots';

export type BotsSyncStatus = 'ok' | 'offline' | 'stale_error';

const PASSIVE_CATEGORIES = new Set([
  'compras',
  'viagens',
  'concursos',
  'notícias',
  'noticias',
]);

export function classifyBotsSyncError(
  err: unknown,
  navigatorOnline?: boolean
): Exclude<BotsSyncStatus, 'ok'> {
  const onlineFlag =
    typeof navigatorOnline === 'boolean'
      ? navigatorOnline
      : typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true;

  if (onlineFlag === false) {
    return 'offline';
  }

  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';
  const lower = message.toLowerCase();

  // Timeout ou erro HTTP 4xx/5xx não é falta de internet do dispositivo.
  if (
    lower.includes('tempo limite') ||
    lower.includes('timeout') ||
    lower.includes('aborterror') ||
    /\b[45]\d{2}\b/.test(lower)
  ) {
    return 'stale_error';
  }

  if (
    lower.includes('network request failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused')
  ) {
    return 'offline';
  }

  return 'stale_error';
}

export function getSyncBannerCopy(status: BotsSyncStatus): string | null {
  if (status === 'offline') {
    return 'Sem internet · exibindo cache local';
  }
  if (status === 'stale_error') {
    return 'Não foi possível atualizar agora · exibindo dados salvos';
  }
  return null;
}

export function isSameLocalDay(iso: string | undefined, ref: Date): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

export function hasIncompleteProgress(bot: Pick<Bot, 'last_line'>): boolean {
  const line = bot.last_line ?? '';
  const match = line.match(/(\d+)\s*(?:de|\/)\s*(\d+)/i);
  if (!match) return false;
  const done = Number(match[1]);
  const goal = Number(match[2]);
  return Number.isFinite(done) && Number.isFinite(goal) && goal > 0 && done < goal;
}

export function isPassiveMonitorBot(
  bot: Pick<Bot, 'category' | 'last_structured'>
): boolean {
  const structured = bot.last_structured as Record<string, unknown> | undefined;
  if (structured && structured.price !== undefined && structured.price !== null) {
    return true;
  }
  const cat = (bot.category ?? '').trim().toLowerCase();
  return PASSIVE_CATEGORIES.has(cat);
}

export function isCompletedToday(
  bot: Pick<Bot, 'last_run_at' | 'last_line' | 'category' | 'last_structured'>,
  ref: Date
): boolean {
  if (isPassiveMonitorBot(bot)) return false;
  if (!isSameLocalDay(bot.last_run_at, ref)) return false;
  return !hasIncompleteProgress(bot);
}

export function computeDayRingCopy(
  doneToday: number,
  trackableCount: number,
  passiveCount: number
): { title: string; subtitle: string } {
  if (trackableCount === 0 && passiveCount > 0) {
    return {
      title: 'Monitoramentos ativos',
      subtitle:
        passiveCount === 1
          ? '1 acompanhamento ativo em segundo plano'
          : `${passiveCount} acompanhamentos ativos em segundo plano`,
    };
  }
  if (trackableCount === 0) {
    return {
      title: 'Rotinas de hoje',
      subtitle: 'Nenhuma execução hoje ainda',
    };
  }
  const base = `${doneToday} de ${trackableCount} feitas hoje`;
  if (passiveCount > 0) {
    return {
      title: 'Rotinas de hoje',
      subtitle: `${base} · ${passiveCount} monitorando`,
    };
  }
  return {
    title: 'Rotinas de hoje',
    subtitle: base,
  };
}
