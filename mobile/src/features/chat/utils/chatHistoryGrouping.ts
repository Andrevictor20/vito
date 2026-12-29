import type { ConversationSession } from '../../../types';

export interface ChatHistoryGroup {
  /** Chave estável do grupo (para `key`). Ex: 'hoje' | 'ontem' | '2026-10-10'. */
  key: string;
  /** Rótulo de seção. Ex: 'Hoje' | 'Ontem' | '11 out'. */
  title: string;
  sessions: ConversationSession[];
}

export const SWIPE_ACTION_THRESHOLD_PX = 64;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isYesterday(date: Date, now: Date): boolean {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return isSameDay(date, yesterday);
}

/**
 * Data curta pt-BR no formato `11 out` (timezone do device).
 * `toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })` devolve
 * "11 de out." — removemos ponto e o "de" para chegar a "11 out".
 */
export function formatShortDate(date: Date): string {
  return date
    .toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
    .replace(/\./g, '')
    .replace(/\sde\s/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function timeOf(ts: Date): number {
  const t = ts.getTime();
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
}

/**
 * Timestamp da linha: `Hoje, 18:10` / `Ontem` / `11 out`.
 * Timezone do device, pt-BR. Entrada inválida → 'Recente'.
 */
export function formatGroupTimestamp(ts: string, now: Date = new Date()): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'Recente';
  if (isSameDay(d, now)) {
    const hhmm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Hoje, ${hhmm}`;
  }
  if (isYesterday(d, now)) return 'Ontem';
  return formatShortDate(d);
}

/**
 * Formato enxuto de horário da linha da gaveta conforme vito-telas.html:
 * - Hoje → `16:49`
 * - Ontem → `ontem`
 * - Demais datas → `11 out`
 */
export function formatDrawerRowTime(ts: string, now: Date = new Date()): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  if (isSameDay(d, now)) {
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  if (isYesterday(d, now)) return 'ontem';
  return formatShortDate(d);
}

function normalizeSearchText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Filtra conversas por termo de busca (título, preview ou texto das mensagens),
 * ignorando caixa e acentuação.
 */
export function filterSessionsByQuery(
  sessions: ConversationSession[],
  query: string,
): ConversationSession[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return sessions;

  return sessions.filter((s) => {
    if (normalizeSearchText(s.title).includes(normalizedQuery)) return true;
    if (normalizeSearchText(s.preview).includes(normalizedQuery)) return true;
    if (Array.isArray(s.messages)) {
      return s.messages.some((m) => normalizeSearchText(m.text).includes(normalizedQuery));
    }
    return false;
  });
}

export type ChatDrawerFilter = 'all' | 'pinned' | 'archived';

/**
 * Filtra conversas pelo recorte da gaveta ('all' | 'pinned' | 'archived') e termo de busca.
 */
export function filterSessionsByDrawer(
  sessions: ConversationSession[],
  query: string,
  filter: ChatDrawerFilter = 'all',
): ConversationSession[] {
  const byTab = sessions.filter((s) => {
    if (filter === 'archived') return !!s.archived;
    if (filter === 'pinned') return !s.archived && !!s.pinned;
    return !s.archived;
  });
  return filterSessionsByQuery(byTab, query);
}

/**
 * Determina a ação de swipe horizontal de uma linha de conversa:
 * - Arrastar para a direita (>= +threshold) -> 'pin' (fixar/desfixar)
 * - Arrastar para a esquerda (<= -threshold) -> 'delete' (excluir)
 * - Caso contrário -> 'none'
 */
export function resolveSwipeAction(
  dx: number,
  thresholdPx: number = SWIPE_ACTION_THRESHOLD_PX,
): 'pin' | 'delete' | 'none' {
  if (dx >= thresholdPx) return 'pin';
  if (dx <= -thresholdPx) return 'delete';
  return 'none';
}

/**
 * Identifica conversas vazias (sem mensagens reais) ou com erro de sincronização/conexão
 * para sugerir limpeza inteligente no topo da gaveta (.vsug#dclean de vito-telas.html).
 */
export function findEmptyOrErrorSessions(
  sessions: ConversationSession[],
): ConversationSession[] {
  return sessions.filter((s) => {
    if (s.active && sessions.length === 1) return false;
    const realMessages = (s.messages || []).filter((m) => m.id !== 'msg-initial');
    const isEmptyNonActive = !s.active && realMessages.length === 0;
    const hasErrorText =
      /falha|erro de conex/i.test(s.title || '') ||
      /falha de conex|erro ao criar/i.test(s.preview || '');
    return isEmptyNonActive || hasErrorText;
  });
}

/**
 * Agrupa sessões por HOJE / ONTEM / data curta (`11 out`).
 * Grupos ordenados por recência (timestamp máx desc) e itens por timestamp desc.
 */
export function groupSessionsByDate(
  sessions: ConversationSession[],
  now: Date = new Date(),
): ChatHistoryGroup[] {
  const todayStart = startOfDay(now).getTime();
  const groups = new Map<string, ChatHistoryGroup>();

  const sorted = [...sessions].sort((a, b) => timeOf(new Date(b.timestamp)) - timeOf(new Date(a.timestamp)));

  for (const s of sorted) {
    const d = new Date(s.timestamp);
    let key: string;
    let title: string;
    if (Number.isNaN(d.getTime())) {
      key = 'sem-data';
      title = 'Recente';
    } else if (isSameDay(d, now)) {
      key = `hoje-${todayStart}`;
      title = 'Hoje';
    } else if (isYesterday(d, now)) {
      key = 'ontem';
      title = 'Ontem';
    } else {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      title = formatShortDate(d);
    }
    const g = groups.get(key);
    if (g) g.sessions.push(s);
    else groups.set(key, { key, title, sessions: [s] });
  }

  return [...groups.values()].sort((a, b) => {
    const maxA = Math.max(...a.sessions.map((s) => timeOf(new Date(s.timestamp))));
    const maxB = Math.max(...b.sessions.map((s) => timeOf(new Date(s.timestamp))));
    return maxB - maxA;
  });
}
