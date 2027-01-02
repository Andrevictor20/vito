import { api } from '../../../services/api';
import type { PendingItem } from '../../../types';
import { notificationsInboxStore } from '../../notifications/services/notificationsInboxStore';
import type { InboxNotification } from '../../notifications/services/notificationsApi';
import {
  fetchNegotiations,
  fetchSpaces,
  type Negotiation,
  type Space,
} from '../../collaborations/services/collaborationsApi';
import { resolveSpaceTitle } from '../../collaborations/services/collaborationsTypes';
import { getTaskBucket } from '../../tasks/utils/taskBuckets';
import type { Bot } from '../../routines/types/routines';
import type { FeedItem } from '../types/feed';
import {
  loadCachedGmailHighlights,
  buildGmailUrgentItems,
  buildBillFeedItems,
  buildFinanceCardAlerts,
} from './feedFinanceGmailBuilders';

export interface FeedDraftRow {
  label: string;
  value: string;
}

export {
  loadCachedGmailHighlights,
  buildGmailUrgentItems,
  buildBillFeedItems,
  buildFinanceCardAlerts,
};

function humanActionKey(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return 'Executar ação';
  return s.replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function inferBrandFromText(raw?: string): string | undefined {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('gmail') || lower.includes('email') || lower.includes('mail')) return 'gmail';
  if (lower.includes('finan') || lower.includes('bank') || lower.includes('banco') || lower.includes('boleto') || lower.includes('fatura') || lower.includes('pagar')) return 'bank';
  if (lower.includes('whatsapp') || lower.includes('wpp')) return 'whatsapp';
  if (lower.includes('calendar') || lower.includes('agenda')) return 'gcalendar';
  return undefined;
}

function parseSpaceSummary(sp: Space): { completed: boolean; subtitle: string; votesCount: number } {
  let state: { votes?: Record<string, string[]>; items?: unknown[]; status?: string } = {};
  try {
    state = JSON.parse(sp.state_json || '{}');
  } catch {
    state = {};
  }
  const votesMap = state.votes ?? {};
  const votesCount = Object.values(votesMap).reduce((s, arr) => s + (arr?.length ?? 0), 0);
  const completed = state.status === 'completed';
  if (sp.kind === 'poll') {
    const members = sp.members?.length ?? 1;
    return {
      completed,
      votesCount,
      subtitle: `${members} participante(s) · ${votesCount} voto(s)`,
    };
  }
  const count = state.items?.length ?? 0;
  return {
    completed,
    votesCount,
    subtitle: `${count} ${count === 1 ? 'item' : 'itens'} · colaborativo`,
  };
}

function buildBotPendingFeedItems(bots: Bot[], nowIso: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const bot of bots) {
    const pending = bot.pending?.[0];
    if (!pending) continue;
    const brand = inferBrandFromText(`${pending.app_key || ''} ${pending.action_key || ''} ${bot.category || ''} ${pending.title}`);
    const rows: FeedDraftRow[] = [
      { label: 'Rotina', value: bot.title },
      { label: 'Ação', value: humanActionKey(pending.action_key || pending.label) },
      ...(pending.always_ask ? [{ label: 'Política', value: 'Confirmação obrigatória antes de agir' }] : []),
    ];
    out.push({
      id: `agg-bot-pending-${bot.id}-${pending.confirmation_id}`,
      user_id: '',
      kind: 'cross_app_action',
      icon_key: brand === 'bank' ? 'scissors_receipt' : 'bot_approval',
      topic: 'aprovacoes',
      title: pending.title || `Aprovar ação · ${bot.title}`,
      body_markdown: pending.summary || 'Nada é executado sem seu ok.',
      source_links: [],
      action_label: 'Aprovar',
      provenance: {
        source: bot.title,
        _brandApp: brand,
        _decisionSub: `Rotina "${bot.title}" · nada sai sem seu ok`,
        _entityKind: 'bot_pending',
        _botId: bot.id,
        _confirmationId: pending.confirmation_id,
        _draftRows: rows,
      },
      score: 99,
      feedback_state: 'none',
      group_key: `bot_pending:${bot.id}`,
      created_at: pending.created_at || bot.updated_at || nowIso,
    });
  }
  return out;
}

function enrichBaseFeedItems(items: FeedItem[]): FeedItem[] {
  return items.map((it) => {
    const prov = it.provenance || {};
    if (Array.isArray(prov._draftRows) && prov._draftRows.length > 0) return it;
    const media = it.media || {};
    const to = String(prov.to || prov.recipient || media.to || '').trim();
    const subj = String(prov.subject || media.subject || '').trim();
    const payee = String(prov.payee || prov.issuer || prov.merchant || media.payee || '').trim();
    const amount = String(prov.amount || media.amount || '').trim();
    const due = String(prov.due || prov.due_date || media.due || '').trim();

    if (to || subj) {
      const rows: FeedDraftRow[] = [
        ...(to ? [{ label: 'Para', value: to }] : []),
        ...(subj ? [{ label: 'Assunto', value: subj }] : []),
      ];
      return {
        ...it,
        action_label: it.action_label || 'Enviar',
        provenance: {
          ...prov,
          _brandApp: prov._brandApp || 'gmail',
          _decisionSub: prov._decisionSub || 'Rascunho pronto · nada sai sem seu ok',
          _emailTo: to,
          _emailSubject: subj,
          _editMode: 'email',
          _draftRows: rows,
        },
      };
    }

    if (payee || amount) {
      const rows: FeedDraftRow[] = [
        ...(payee ? [{ label: 'Favorecido', value: payee }] : []),
        ...(amount ? [{ label: 'Valor', value: amount }] : []),
        ...(due ? [{ label: 'Vencimento', value: due }] : []),
      ];
      return {
        ...it,
        action_label: it.action_label || 'Pagar',
        provenance: {
          ...prov,
          _brandApp: prov._brandApp || 'bank',
          _decisionSub: due ? `Vence ${due} · nada é pago sem seu ok` : 'Nada é pago sem seu ok',
          _editMode: 'payment',
          _draftRows: rows,
        },
      };
    }

    const src = String(prov.source || prov.toolkit || '').trim();
    const brand = inferBrandFromText(`${src} ${it.topic} ${it.icon_key} ${it.title}`);
    if (it.kind === 'cross_app_action' || it.kind === 'proactive_idea' || it.action_block_id) {
      const rows: FeedDraftRow[] = [
        ...(src ? [{ label: 'Origem', value: humanActionKey(src) }] : []),
        ...(it.topic ? [{ label: 'Assunto', value: humanActionKey(it.topic) }] : []),
      ];
      return {
        ...it,
        provenance: {
          ...prov,
          _brandApp: prov._brandApp || brand,
          _decisionSub: prov._decisionSub || 'Nada sai sem seu ok',
          _draftRows: rows,
        },
      };
    }
    return it;
  });
}

function buildBotActivityFeedItems(bots: Bot[]): FeedItem[] {
  const out: FeedItem[] = [];
  for (const bot of bots) {
    if (bot.status !== 'active') continue;
    const isThinking = bot.anim_state === 'thinking';
    const lastLine = (bot.last_line || '').trim();
    if (!isThinking && !lastLine) continue;

    if (isThinking) {
      out.push({
        id: `agg-bot-run-${bot.id}`,
        user_id: '',
        kind: 'proactive_idea',
        icon_key: 'target_price',
        topic: 'em_andamento',
        title: bot.title,
        body_markdown: bot.goal || 'Executando agora',
        source_links: [],
        provenance: {
          source: bot.category || 'Rotina',
          status: 'in_progress',
          _entityKind: 'routine',
          _routineId: bot.id,
        },
        score: 75,
        feedback_state: 'none',
        group_key: `bot_run:${bot.id}`,
        created_at: bot.last_run_at || bot.updated_at || new Date().toISOString(),
      });
    } else {
      out.push({
        id: `agg-bot-update-${bot.id}`,
        user_id: '',
        kind: 'radar_interest',
        icon_key: bot.category?.toLowerCase().includes('finan') ? 'scissors_receipt' : 'target_price',
        topic: bot.category || 'rotinas',
        title: bot.title,
        body_markdown: lastLine,
        source_links: [],
        provenance: {
          source: bot.category || 'Rotinas',
          _entityKind: 'routine',
          _routineId: bot.id,
        },
        score: 60,
        feedback_state: 'none',
        group_key: `bot_update:${bot.id}`,
        created_at: bot.last_run_at || bot.updated_at || new Date().toISOString(),
      });
    }
  }
  return out;
}

function buildNegotiationFeedItems(negs: Negotiation[]): FeedItem[] {
  const out: FeedItem[] = [];
  for (const neg of negs) {
    const slotText = neg.selected_slot?.start
      ? new Date(neg.selected_slot.start).toLocaleString('pt-BR', {
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : `${neg.duration_min} min`;
    if (neg.status === 'awaiting_approval') {
      out.push({
        id: `agg-neg-wait-${neg.id}`,
        user_id: '',
        kind: 'cross_app_action',
        icon_key: 'calendar_conflict',
        topic: 'colaboracoes',
        title: `Confirmar encontro: ${neg.topic}`,
        body_markdown: `Os Vitos sugeriram ${slotText}. Só falta seu ok para entrar na agenda.`,
        source_links: [],
        action_label: 'Confirmar',
        provenance: {
          source: 'Negociação Vito ⇄ Vito',
          _brandApp: 'vito',
          _decisionSub: 'Sugestão entre Vitos · só entra na agenda com seu ok',
          _entityKind: 'negotiation',
          _negId: neg.id,
          _draftRows: [
            { label: 'Encontro', value: neg.topic },
            { label: 'Horário', value: slotText },
            { label: 'Duração', value: `${neg.duration_min} min · ${neg.round_count}ª rodada` },
          ],
        },
        score: 95,
        feedback_state: 'none',
        group_key: `neg:${neg.id}`,
        created_at: neg.updated_at,
      });
    } else if (neg.status === 'confirmed') {
      out.push({
        id: `agg-neg-conf-${neg.id}`,
        user_id: '',
        kind: 'collaboration_network',
        icon_key: 'calendar_conflict',
        topic: 'colaboracoes',
        title: `${neg.topic} confirmado`,
        body_markdown: `Na agenda · ${slotText}`,
        source_links: [],
        provenance: {
          source: 'Colaborações',
          _entityKind: 'collaboration',
          _negId: neg.id,
        },
        score: 58,
        feedback_state: 'none',
        group_key: `neg:${neg.id}`,
        created_at: neg.updated_at,
      });
    }
  }
  return out;
}

function buildSpaceFeedItems(spaces: Space[]): FeedItem[] {
  const out: FeedItem[] = [];
  for (const sp of spaces) {
    if (sp.kind === 'custom_artifact') continue;
    const meta = parseSpaceSummary(sp);
    const title = resolveSpaceTitle(sp);
    if (!meta.completed && sp.kind === 'poll') {
      out.push({
        id: `agg-poll-${sp.id}`,
        user_id: '',
        kind: 'loop_hygiene',
        icon_key: 'code_bracket',
        topic: 'votacao',
        title: `${title}: votação aberta`,
        body_markdown: `Novo · ${meta.subtitle}`,
        source_links: [],
        provenance: {
          source: 'Colaborações',
          space_slug: sp.slug,
          _entityKind: 'space',
          _spaceId: sp.id,
          _compactDecision: true,
        },
        score: 88,
        feedback_state: 'none',
        group_key: `space:${sp.id}`,
        created_at: sp.updated_at,
      });
    } else if (!meta.completed) {
      out.push({
        id: `agg-space-${sp.id}`,
        user_id: '',
        kind: 'collaboration_network',
        icon_key: 'code_bracket',
        topic: 'colaboracoes',
        title,
        body_markdown: meta.subtitle,
        source_links: [],
        provenance: {
          source: 'Colaborações',
          space_slug: sp.slug,
          _entityKind: 'space',
          _spaceId: sp.id,
        },
        score: 56,
        feedback_state: 'none',
        group_key: `space:${sp.id}`,
        created_at: sp.updated_at,
      });
    }
  }
  return out;
}

function buildPendingInboxReminders(items: PendingItem[], nowIso: string): FeedItem[] {
  return items.slice(0, 3).map((p) => ({
    id: `agg-pending-${p.id}`,
    user_id: '',
    kind: 'loop_hygiene',
    icon_key: 'calendar_conflict',
    topic: p.category || 'pendentes',
    title: p.title,
    body_markdown: p.description?.trim() || 'Na caixa de pendências · toque para agendar hoje.',
    source_links: [],
    action_label: 'Agendar hoje',
    provenance: {
      source: 'Planos · Pendentes',
      _entityKind: 'pending_item',
      _pendingId: p.id,
      _compactDecision: true,
    },
    score: 85,
    feedback_state: 'none',
    group_key: `pending:${p.id}`,
    created_at: p.created_at || nowIso,
  }));
}

function buildInboxFeedItems(inbox: InboxNotification[], nowIso: string): FeedItem[] {
  return inbox
    .filter((n) => !n.is_dismissed)
    .map((n) => ({
      id: `agg-inbox-${n.id}`,
      user_id: '',
      kind: n.type === 'aprovar' ? 'cross_app_action' : n.type === 'alerta' ? 'loop_hygiene' : 'radar_interest',
      icon_key:
        n.source_domain === 'calendar' || n.source_domain === 'booking'
          ? 'calendar_conflict'
          : n.source_domain === 'finance'
            ? 'scissors_receipt'
            : 'target_price',
      topic: n.source_domain || 'inbox',
      title: n.title,
      body_markdown: n.body,
      source_links: [],
      action_label: n.actions?.[0]?.label,
      provenance: {
        source: n.source_domain || 'Vito',
        _entityKind: 'inbox',
        _inboxId: n.id,
        _inboxAction: n.actions?.[0]?.action,
        _compactDecision: n.type !== 'aprovar',
      },
      score: n.type === 'aprovar' ? 92 : n.type === 'alerta' ? 82 : 55,
      feedback_state: 'none',
      read_at: n.is_unread ? undefined : nowIso,
      group_key: n.source_id ? `${n.source_domain}:${n.source_id}` : `inbox:${n.id}`,
      created_at: n.created_at || nowIso,
    }));
}

/**
 * Enriquecimento unificado do Feed de Notificações com aprovações reais de bots,
 * negociações/votações de Colaborações, rotinas ativas e tarefas atrasadas.
 */
export async function loadEnrichedNotificationsFeed(
  baseFeedItems: FeedItem[],
): Promise<FeedItem[]> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const [bots, todos, spaces, negotiations, inbox, payableBills, accounts, pendingItems, gmailHighlights] =
    await Promise.all([
      api.listBots().catch(() => []),
      api.getTodos('pending').catch(() => []),
      fetchSpaces().catch(() => []),
      fetchNegotiations().catch(() => []),
      notificationsInboxStore.loadMergedNotifications().catch(() => []),
      api.finance.listPayableBills('PENDING').catch(() => []),
      api.finance.getAccounts().catch(() => []),
      api.getPendingItems('inbox').catch(() => []),
      loadCachedGmailHighlights().catch(() => ({ bills: [], urgent: [] })),
    ]);

  const overdueTodos = (todos || []).filter(
    (t) => t.status !== 'completed' && getTaskBucket(t.due_date, now) === 'atr',
  );
  const overdueFeedItem: FeedItem[] =
    overdueTodos.length > 0
      ? [
          {
            id: 'agg-tasks-overdue',
            user_id: '',
            kind: 'loop_hygiene',
            icon_key: 'calendar_conflict',
            topic: 'tarefas',
            title:
              overdueTodos.length === 1
                ? `Tarefa atrasada: ${overdueTodos[0].title}`
                : `${overdueTodos.length} tarefas atrasadas`,
            body_markdown: 'Toque para reagendar para hoje ou revisar em Planos.',
            source_links: [],
            action_label: 'Reagendar hoje',
            provenance: {
              source: 'Planos',
              _entityKind: 'overdue_tasks',
              _compactDecision: true,
            },
            score: 86,
            feedback_state: 'none',
            group_key: 'tasks:overdue',
            created_at: nowIso,
          },
        ]
      : [];

  const { readIds, dismissedIds } = await notificationsInboxStore.hydrateLocalFlags();
  const combined: FeedItem[] = [
    ...buildGmailUrgentItems(gmailHighlights.urgent, nowIso),
    ...buildBillFeedItems(payableBills || [], gmailHighlights.bills, nowIso),
    ...buildBotPendingFeedItems(bots || [], nowIso),
    ...buildNegotiationFeedItems(negotiations || []),
    ...enrichBaseFeedItems(baseFeedItems),
    ...buildSpaceFeedItems(spaces || []),
    ...buildFinanceCardAlerts(accounts || [], nowIso),
    ...buildPendingInboxReminders(pendingItems || [], nowIso),
    ...overdueFeedItem,
    ...buildBotActivityFeedItems(bots || []),
    ...buildInboxFeedItems(inbox || [], nowIso),
  ];

  return combined
    .filter((it) => !dismissedIds.has(it.id))
    .map((it) => (it.read_at || !readIds.has(it.id) ? it : { ...it, read_at: nowIso }));
}
