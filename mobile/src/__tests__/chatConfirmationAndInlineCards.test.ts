import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildAssistantMessage } from '../features/chat/utils/chatMessageBuilder';
import type { AssistantChatResponse } from '../types';

const MOBILE_SRC = path.resolve(__dirname, '..');

describe('AC-04: Cards HITL (ActionConfirmationCard) e Cards Inline no Mobile', () => {
  test('test_ac_04_buildAssistantMessage_preserva_hitl_e_entidades_inline', () => {
    const hitlRes: AssistantChatResponse & Record<string, any> = {
      intent: 'create_todo',
      reply: 'Preparei a tarefa "Pagar boleto". Deseja confirmar?',
      requires_confirmation: true,
      pending_confirmation_id: 'pend-123',
      cards: [
        {
          id: 'pend-123',
          type: 'confirm',
          title: 'Criar tarefa',
          subtitle: 'Pagar boleto',
          action_label: 'Confirmar',
          confirm: true,
          dismiss: true,
        },
      ],
    };

    const hitlMsg: any = buildAssistantMessage('vito', hitlRes, 'OK');
    assert.equal(hitlMsg.requires_confirmation, true);
    assert.equal(hitlMsg.pending_confirmation_id, 'pend-123');
    assert.equal(hitlMsg.confirmationStatus, 'pending');
    assert.ok(Array.isArray(hitlMsg.cards) && hitlMsg.cards.length === 1);
    assert.equal(hitlMsg.cards[0].type, 'confirm');

    const entitiesRes: AssistantChatResponse = {
      intent: 'multi_cards',
      reply: 'Itens criados.',
      action_performed: 'create_todo',
      todo: { id: 'todo-1', user_id: 'u-1', title: 'Pagar boleto', priority: 'medium', status: 'pending', created_at: '2026-11-24T10:00:00Z' },
      event: { id: 'evt-1', user_id: 'u-1', title: 'Alinhamento', start_at: '2026-11-25T10:00:00Z', end_at: '2026-11-25T11:00:00Z', created_at: '2026-11-24T10:00:00Z' },
      conflict: { has_conflict: true, conflicting_title: 'Call', suggested_slots: [] },
      booking: { id: 'bk-1', title: 'Café', duration_minutes: 30, public_url: 'https://vito.local/book/andre/cafe' },
      booking_url: 'https://vito.local/book/andre/cafe',
      meeting: { id: 'mt-1', user_id: 'u-1', title: 'Sync', duration_minutes: 45, mode: 'one_on_one', status: 'open', expires_at: '2026-12-01T10:00:00Z', created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-24T10:00:00Z', slots: [], participants: [] },
      meeting_url: 'https://vito.local/m/sync',
      pending: { id: 'pd-1', user_id: 'u-1', title: 'Responder contrato', category: 'geral', status: 'inbox', created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-24T10:00:00Z' },
      trigger: { id: 'tr-1', user_id: 'u-1', title: 'Monitor Dólar', category: 'custom', query: 'dolar', condition_type: 'change_detected', target_value: 'alert', current_value: '', frequency: 'daily_morning', status: 'active', created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-24T10:00:00Z' },
    };

    const entityMsg: any = buildAssistantMessage('vito', entitiesRes, 'OK');
    assert.equal(entityMsg.todo?.id, 'todo-1');
    assert.equal(entityMsg.event?.id, 'evt-1');
    assert.equal(entityMsg.conflict?.has_conflict, true);
    assert.equal(entityMsg.booking?.id, 'bk-1');
    assert.equal(entityMsg.meeting?.id, 'mt-1');
    assert.equal(entityMsg.pending?.id, 'pd-1');
    assert.equal(entityMsg.trigger?.id, 'tr-1');
  });

  test('test_ac_04_action_confirmation_card_e_wiring_mobile', () => {
    const cardPath = path.join(MOBILE_SRC, 'features/chat/components/cards/ActionConfirmationCard.tsx');
    assert.equal(fs.existsSync(cardPath), true, 'ActionConfirmationCard.tsx deve existir');
    const cardSrc = fs.readFileSync(cardPath, 'utf8');
    assert.equal(cardSrc.includes('@expo/vector-icons'), false);
    assert.ok(cardSrc.includes('ProtoUiIcon'));
    assert.ok(cardSrc.includes('Confirmar'));
    assert.ok(cardSrc.includes('Cancelar'));
    assert.ok(cardSrc.split('\n').length < 200, 'ActionConfirmationCard.tsx deve ter < 200 linhas');

    const structuredSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/components/cards/ChatStructuredCards.tsx'), 'utf8');
    assert.ok(structuredSrc.includes('ActionConfirmationCard'));
    assert.ok(structuredSrc.includes('TodoInlineCard'));
    assert.ok(structuredSrc.includes('EventInlineCard'));
    assert.ok(structuredSrc.includes('ConflictInlineCard'));
    assert.ok(structuredSrc.includes('BookingInlineCard'));
    assert.ok(structuredSrc.includes('MeetingInlineCard'));
    assert.ok(structuredSrc.includes('PendingInlineCard'));
    assert.ok(structuredSrc.includes('TriggerInlineCard'));

    const useMessagesSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/hooks/useChatMessages.ts'), 'utf8');
    assert.ok(useMessagesSrc.includes('resolveConfirmation'));
    assert.ok(useMessagesSrc.includes('assistantConfirm'));

    const chatScreenSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/screens/ChatScreen.tsx'), 'utf8');
    assert.ok(chatScreenSrc.includes('resolveConfirmation'));
  });

  test('test_ac_04_feedback_cards_financas_rotinas_integracoes_e_dedup', async () => {
    const { isActionFeedbackCardType, selectExtraFeedbackCards } = await import('../features/chat/utils/chatCards');

    assert.equal(isActionFeedbackCardType('finance'), true);
    assert.equal(isActionFeedbackCardType('bot'), true);
    assert.equal(isActionFeedbackCardType('todo'), true);
    assert.equal(isActionFeedbackCardType('event'), true);
    assert.equal(isActionFeedbackCardType('confirm'), false);

    const msg: any = {
      id: 'm1',
      sender: 'vito',
      text: 'Pronto',
      timestamp: '2026-12-14T10:00:00Z',
      todo: { id: 'todo-1', user_id: 'u1', title: 'Pagar luz', priority: 'medium', status: 'pending', created_at: '2026-12-14T10:00:00Z' },
      cards: [
        { id: 'todo-1', type: 'todo', title: 'Pagar luz' },
        { id: 'todo-2', type: 'todo', title: 'Pagar água' },
        { id: 'fin-1', type: 'finance', title: 'Almoço', subtitle: 'R$ 45,50' },
        { id: 'bot-1', type: 'bot', title: 'Monitor Dólar', subtitle: 'Rotina atualizada' },
        { id: 'int-1', type: 'integration', title: 'Página criada no Notion', action_value: 'notion' },
        { id: 'conf-1', type: 'confirm', title: 'Confirmar' },
      ],
    };

    const extras = selectExtraFeedbackCards(msg);
    assert.deepEqual(
      extras.map((c: any) => c.id),
      ['todo-2', 'fin-1', 'bot-1', 'int-1'],
      'Deve deduplicar todo-1 (já em msg.todo) e manter todo-2, finance, bot e integration'
    );

    const structuredSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/components/cards/ChatStructuredCards.tsx'), 'utf8');
    assert.ok(structuredSrc.includes('ActionFeedbackInlineCard'));
    assert.ok(structuredSrc.includes('IntegrationPreviewCard'));
    assert.ok(structuredSrc.includes('selectExtraFeedbackCards'));

    const feedbackSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/components/cards/ActionFeedbackInlineCard.tsx'), 'utf8');
    assert.equal(feedbackSrc.includes('@expo/vector-icons'), false);
    assert.ok(feedbackSrc.includes('ProtoUiIcon'));
    assert.ok(feedbackSrc.includes('tabNavigationBus.notify(spec.targetTab)'));

    const intCardSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/components/cards/IntegrationPreviewCard.tsx'), 'utf8');
    assert.ok(intCardSrc.includes('linear'));
    assert.ok(intCardSrc.includes('telegram'));
    assert.ok(intCardSrc.includes('connected_app'));
  });

  test('test_ac_04_sync_imediato_step_done_otimista_e_adaptive_pager_swipe', async () => {
    const { dataSync } = await import('../services/dataSync');
    const { resolveSyncEventsForTool, notifyAssistantResult } = await import('../features/chat/hooks/chatMessageEffects');

    assert.deepEqual(resolveSyncEventsForTool('record_manual_transaction'), ['refresh_finance']);
    assert.deepEqual(resolveSyncEventsForTool('create_todo'), ['refresh_todos']);
    assert.deepEqual(resolveSyncEventsForTool('list_transactions'), []);

    const receivedEntities: string[] = [];
    const refreshedTopics: string[] = [];
    let eventsNotified = false;
    const unsubEntity = dataSync.subscribeEntity((p) => receivedEntities.push(`${p.kind}:${p.item.id}`));
    const unsubFin = dataSync.subscribe('refresh_finance', () => refreshedTopics.push('refresh_finance'));
    const unsubTodo = dataSync.subscribe('refresh_todos', () => refreshedTopics.push('refresh_todos'));
    const unsubEvents = dataSync.subscribe('refresh_events', () => {
      eventsNotified = true;
    });

    const topics = notifyAssistantResult({
      intent: 'multi',
      reply: 'Feito',
      todo: { id: 'todo-99', user_id: 'u1', title: 'Teste', priority: 'medium', status: 'pending', created_at: '2026-12-14T10:00:00Z' },
      tool_calls: [{ tool: 'finance', operation: 'record_manual_transaction', status: 'COMPLETED' }],
    });

    unsubEntity();
    unsubFin();
    unsubTodo();
    unsubEvents();

    assert.deepEqual(receivedEntities, ['todo:todo-99']);
    assert.ok(refreshedTopics.includes('refresh_todos'));
    assert.ok(refreshedTopics.includes('refresh_finance'));
    assert.equal(topics.has('refresh_all'), false, 'Não deve disparar refresh_all quando tópicos específicos foram identificados');
    assert.equal(eventsNotified, false, 'Não deve disparar refresh_events quando apenas todo e finance foram alterados');

    const streamRunnerSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/hooks/chatStreamRunner.ts'), 'utf8');
    assert.ok(streamRunnerSrc.includes('notifySyncForToolStep'));

    const pagerSrc = fs.readFileSync(path.join(MOBILE_SRC, 'components/common/AdaptivePager.tsx'), 'utf8');
    assert.ok(pagerSrc.includes('Gesture.Pan()'));
    assert.ok(pagerSrc.includes('scrollEnabled = true'));
    assert.ok(pagerSrc.includes('activeOffsetX'));
  });

  test('test_ac_04_gmail_inbox_inline_card_wired', () => {
    const gmailInboxPath = path.join(MOBILE_SRC, 'features/chat/components/cards/GmailInboxInlineCard.tsx');
    assert.equal(fs.existsSync(gmailInboxPath), true, 'GmailInboxInlineCard.tsx deve existir');
    const gmailInboxSrc = fs.readFileSync(gmailInboxPath, 'utf8');
    assert.ok(gmailInboxSrc.includes('GMAIL · CAIXA DE ENTRADA'));
    assert.ok(gmailInboxSrc.includes('IntegrationAppIcon'));
    assert.equal(gmailInboxSrc.includes('@expo/vector-icons'), false);

    const structuredSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/components/cards/ChatStructuredCards.tsx'), 'utf8');
    assert.ok(structuredSrc.includes('GmailInboxInlineCard'));
    assert.ok(structuredSrc.includes("c.type === 'gmail_inbox'"));
  });
});
