import type { AssistantChatResponse } from '../../../types';
import { dataSync, type SyncEventType } from '../../../services/dataSync';
import { buildAssistantMessage } from '../utils/chatMessageBuilder';

export { buildAssistantMessage };

const READ_ONLY_TOOL_PREFIXES = ['list_', 'get_', 'search_', 'fetch_', 'check_', 'read_', 'simulate_', 'evaluate_', 'detect_'];

function isReadOnlyOperation(name: string): boolean {
  const lower = name.toLowerCase();
  return READ_ONLY_TOOL_PREFIXES.some((prefix) => lower.startsWith(prefix) || lower.includes(`.${prefix}`));
}

/**
 * Mapeia o nome de uma tool/operação ou domínio do backend para os tópicos do DataSyncBus.
 */
export function resolveSyncEventsForTool(name?: string, domainHint?: string): SyncEventType[] {
  const combined = `${name || ''} ${domainHint || ''}`.toLowerCase().trim();
  if (!combined) return [];
  if (name && !domainHint && isReadOnlyOperation(name)) {
    return [];
  }

  const topics = new Set<SyncEventType>();
  if (combined.includes('todo') || combined.includes('task') || combined.includes('subtask')) {
    topics.add('refresh_todos');
  }
  if (combined.includes('event') || combined.includes('calendar')) {
    topics.add('refresh_events');
  }
  if (combined.includes('bot') || combined.includes('trigger') || combined.includes('routine')) {
    topics.add('refresh_bots');
    topics.add('refresh_triggers');
  }
  if (
    combined.includes('finance') ||
    combined.includes('transaction') ||
    combined.includes('limit') ||
    combined.includes('budget') ||
    combined.includes('tag') ||
    combined.includes('reimbursement') ||
    combined.includes('wallet') ||
    combined.includes('bill')
  ) {
    topics.add('refresh_finance');
  }
  if (combined.includes('booking') || combined.includes('meeting')) {
    topics.add('refresh_bookings');
    topics.add('refresh_events');
  }
  if (combined.includes('pending')) {
    topics.add('refresh_pending');
    topics.add('refresh_notifications');
  }
  return Array.from(topics);
}

/**
 * Notifica imediatamente o DataSyncBus quando uma tool conclui durante o streaming SSE.
 */
export function notifySyncForToolStep(toolName?: string, domain?: string): void {
  const topics = resolveSyncEventsForTool(toolName, domain);
  for (const topic of topics) {
    dataSync.notify(topic);
  }
}

function collectTopicsForCardType(cardType?: string, topics?: Set<SyncEventType>) {
  if (!cardType || !topics) return;
  const t = cardType.toLowerCase();
  if (t === 'event') topics.add('refresh_events');
  else if (t === 'todo') topics.add('refresh_todos');
  else if (t === 'bot' || t === 'trigger') {
    topics.add('refresh_triggers');
    topics.add('refresh_bots');
  } else if (t === 'finance' || t === 'finance_summary' || t === 'spending_limit_alert') {
    topics.add('refresh_finance');
  } else if (t === 'booking' || t === 'meeting') {
    topics.add('refresh_bookings');
    topics.add('refresh_events');
  } else if (t === 'pending') {
    topics.add('refresh_pending');
    topics.add('refresh_notifications');
  }
}

export const notifyAssistantResult = (res: AssistantChatResponse): Set<SyncEventType> => {
  if (res.event?.id) {
    dataSync.emitEntity({ kind: 'event', item: res.event });
  }
  if (res.todo?.id) {
    dataSync.emitEntity({ kind: 'todo', item: res.todo });
  }

  const topics = new Set<SyncEventType>();
  if (res.event) topics.add('refresh_events');
  if (res.todo) topics.add('refresh_todos');
  if (res.trigger) {
    topics.add('refresh_triggers');
    topics.add('refresh_bots');
  }
  if (res.booking || res.meeting) {
    topics.add('refresh_bookings');
    topics.add('refresh_events');
  }
  if (res.pending) {
    topics.add('refresh_pending');
    topics.add('refresh_notifications');
  }

  for (const topic of resolveSyncEventsForTool(res.action_performed)) {
    topics.add(topic);
  }
  if (Array.isArray(res.tool_calls)) {
    for (const tc of res.tool_calls) {
      if (tc.status && tc.status !== 'COMPLETED') continue;
      for (const topic of resolveSyncEventsForTool(tc.operation || tc.tool)) {
        topics.add(topic);
      }
      for (const topic of resolveSyncEventsForTool(tc.tool)) {
        topics.add(topic);
      }
    }
  }
  if (Array.isArray(res.cards)) {
    for (const card of res.cards) {
      collectTopicsForCardType(card?.type, topics);
    }
  }

  if (topics.size > 0) {
    topics.forEach((topic) => dataSync.notify(topic));
  } else if (res.action_performed && res.action_performed !== 'none') {
    topics.add('refresh_all');
    dataSync.notify('refresh_all');
  }

  return topics;
};

export const handleAssistantSideEffects = (
  res: AssistantChatResponse,
  onDataChanged?: () => void
) => {
  const notifiedTopics = notifyAssistantResult(res);
  const alreadySyncedHomeData =
    notifiedTopics.has('refresh_events') ||
    notifiedTopics.has('refresh_todos') ||
    notifiedTopics.has('refresh_all');
  if (!alreadySyncedHomeData) {
    onDataChanged?.();
  }
};
