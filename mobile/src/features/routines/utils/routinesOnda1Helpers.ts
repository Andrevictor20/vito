import type { Bot, RoutineArchetype } from '../types/routines';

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

export interface HabitProgress {
  done: number;
  target: number;
  unit: string;
}

const HABIT_PAIR_RE = /(\d+)\s*(?:de|\/)\s*(\d+)\s*([A-Za-zÀ-ÿ]+)?/i;
const HABIT_UNIT_RE = /(\d+)\s*(copos?|litros?|minutos?|páginas?|paginas?|vezes)/i;

/**
 * Fonte única de progresso de hábitos (usada por HabitRoutineCard e pelo anel do dia em RoutinesMyTab).
 * Garante o mesmo "done/target" em qualquer superfície, sem depender de last_run_at.
 */
export function getHabitProgress(bot: Bot): HabitProgress {
  if (typeof bot.habit_target_today === 'number' && bot.habit_target_today > 0) {
    return {
      done: Math.max(0, bot.habit_done_today ?? 0),
      target: bot.habit_target_today,
      unit: bot.habit_unit || 'hoje',
    };
  }

  const fromLine = (bot.last_line ?? '').match(HABIT_PAIR_RE);
  const pair = fromLine ?? (bot.goal ?? '').match(HABIT_PAIR_RE);
  if (pair) {
    return {
      done: Math.max(0, Number(pair[1])),
      target: Math.max(1, Number(pair[2])),
      unit: pair[3] || 'hoje',
    };
  }

  const unitMatch = `${bot.goal ?? ''} ${bot.title ?? ''}`.match(HABIT_UNIT_RE);
  if (unitMatch) {
    return {
      done: 0,
      target: Math.max(1, Number(unitMatch[1])),
      unit: unitMatch[2],
    };
  }

  return { done: 0, target: 1, unit: 'hoje' };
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

export function isHabitRoutine(
  bot: Pick<Bot, 'archetype' | 'title' | 'category' | 'last_line' | 'habit_target_today'>
): boolean {
  if (bot.archetype === 'habit') return true;
  if (typeof bot.habit_target_today === 'number' && bot.habit_target_today > 0) return true;
  const hay = `${bot.title ?? ''} ${bot.category ?? ''} ${bot.last_line ?? ''}`.toLowerCase();
  return /(hidrata|água|agua|copos|remédio|remedio|vitamina|medita|leitura|alongamento|treino|hábito|habito|passos)/.test(hay);
}

export function resolveRoutineArchetype(bot: Bot): RoutineArchetype {
  if (bot.archetype === 'habit' || bot.archetype === 'monitor' || bot.archetype === 'agent_routine') {
    return bot.archetype;
  }
  if (isHabitRoutine(bot)) return 'habit';
  if (isPassiveMonitorBot(bot)) return 'monitor';
  return 'agent_routine';
}

export type HonestStatusTone = 'ok' | 'warn' | 'error' | 'muted';

function formatAppName(rawKey: string): string {
  const clean = rawKey.trim().toLowerCase();
  if (!clean) return 'App';
  if (clean === 'gmail') return 'Gmail';
  if (clean === 'whatsapp') return 'WhatsApp';
  if (clean === 'telegram') return 'Telegram';
  if (clean === 'gcal' || clean === 'calendar' || clean === 'google_calendar') return 'Agenda';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function resolveHonestStatusBadge(bot: Bot): { label: string; tone: HonestStatusTone } {
  const disconnectedAction = (bot.actions ?? []).find((a) => a.app_connected === false);
  if (disconnectedAction) {
    const appLabel = disconnectedAction.app_name || formatAppName(disconnectedAction.app_key);
    return { label: `Precisa conectar ${appLabel}`, tone: 'warn' };
  }
  if (bot.last_outcome === 'needs_auth') {
    const firstApp = bot.bound_toolkits?.[0] || bot.apps?.[0] || '';
    return {
      label: firstApp ? `Precisa conectar ${formatAppName(firstApp)}` : 'Precisa conectar app',
      tone: 'warn',
    };
  }
  if (
    bot.status === 'error' ||
    bot.last_outcome === 'failed' ||
    bot.last_outcome === 'partial_error'
  ) {
    return { label: 'Falhou na fonte', tone: 'error' };
  }
  if (bot.status === 'paused') {
    return { label: 'Pausada', tone: 'muted' };
  }
  if (resolveRoutineArchetype(bot) === 'monitor') {
    return { label: 'Monitorando', tone: 'ok' };
  }
  return { label: 'Ativa', tone: 'ok' };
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

/**
 * Série semanal (SEG..DOM) do anel `Hábitos de hoje`.
 * Usa exatamente o mesmo universo do anel: hábitos ativos.
 * - Hoje: média do progresso real (getHabitProgress), então "0 de 8 copos" vale 0 e não 100%.
 * - Dias passados: proporção de hábitos concluídos (last_run_at no dia, sem progresso incompleto).
 */
export function computeWeekValues(bots: Bot[]): number[] {
  const habits = bots.filter(
    (b) => b.status === 'active' && resolveRoutineArchetype(b) === 'habit'
  );
  const now = new Date();
  const todayIdx = (now.getDay() + 6) % 7;
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() - todayIdx);

  return Array.from({ length: 7 }, (_, i) => {
    if (habits.length === 0 || i > todayIdx) return 0;

    if (i === todayIdx) {
      const totalProgress = habits.reduce((sum, habit) => {
        const progress = getHabitProgress(habit);
        if (progress.target <= 0) return sum;
        return sum + Math.min(1, progress.done / progress.target);
      }, 0);
      return totalProgress / habits.length;
    }

    const dayRef = new Date(monday);
    dayRef.setDate(monday.getDate() + i);
    const completed = habits.filter((habit) => isCompletedToday(habit, dayRef)).length;
    return completed / habits.length;
  });
}
