import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  getFrictionSummary,
  recordTurnMetric,
  resetChatTelemetry,
} from '../features/chat/services/chatTelemetry';
import {
  buildEditedConfirmPayload,
  hasEditableConfirmFields,
} from '../features/chat/components/cards/editableConfirmHelpers';

describe('chatTelemetry', () => {
  beforeEach(() => {
    resetChatTelemetry();
  });

  it('returns zeroed summary when no turns are recorded', () => {
    assert.deepEqual(getFrictionSummary(), {
      avgTtftMs: 0,
      reworkRate: 0,
      authErrorCount: 0,
      totalTurns: 0,
    });
  });

  it('computes avgTtftMs, reworkRate, authErrorCount and totalTurns', () => {
    recordTurnMetric({ ttftMs: 300, totalMs: 1200 });
    recordTurnMetric({ ttftMs: 500, totalMs: 2000, wasRetry: true });
    recordTurnMetric({ ttftMs: 400, totalMs: 1800, wasCorrection: true });
    recordTurnMetric({ authError: true });

    const summary = getFrictionSummary();
    assert.equal(summary.totalTurns, 4);
    assert.equal(summary.avgTtftMs, 400);
    assert.equal(summary.reworkRate, 0.5);
    assert.equal(summary.authErrorCount, 1);
  });

  it('counts retry + correction on the same turn only once in reworkRate', () => {
    recordTurnMetric({ ttftMs: 250, wasRetry: true, wasCorrection: true });
    recordTurnMetric({ ttftMs: 350 });

    const summary = getFrictionSummary();
    assert.equal(summary.totalTurns, 2);
    assert.equal(summary.reworkRate, 0.5);
    assert.equal(summary.avgTtftMs, 300);
  });

  it('ignores invalid ttftMs values when averaging', () => {
    recordTurnMetric({ ttftMs: 200 });
    recordTurnMetric({ ttftMs: -10 });
    recordTurnMetric({ ttftMs: Number.NaN });
    recordTurnMetric({ ttftMs: 600 });

    const summary = getFrictionSummary();
    assert.equal(summary.totalTurns, 4);
    assert.equal(summary.avgTtftMs, 400);
  });
});

describe('editableConfirmHelpers', () => {
  it('updates WhatsApp message text without mutating original payload', () => {
    const original = { to: '5511999999999', message: 'Oi, chego em 10 min' };
    const updated = buildEditedConfirmPayload(original, { text: 'Oi, chego em 5 min!' });

    assert.equal(updated.message, 'Oi, chego em 5 min!');
    assert.equal(updated.to, '5511999999999');
    assert.equal(original.message, 'Oi, chego em 10 min');
  });

  it('updates email body and subject when present', () => {
    const original = {
      to: 'ana@example.com',
      subject: 'Alinhamento',
      body: 'Segue pauta inicial.',
    };
    const updated = buildEditedConfirmPayload(original, {
      title: 'Alinhamento semanal',
      text: 'Segue pauta atualizada.',
    });

    assert.equal(updated.subject, 'Alinhamento semanal');
    assert.equal(updated.body, 'Segue pauta atualizada.');
    assert.equal(updated.to, 'ana@example.com');
  });

  it('updates calendar event title and start_time', () => {
    const original = { title: 'Sync', start_time: '2026-12-28T10:00:00-03:00', location: 'Meet' };
    const updated = buildEditedConfirmPayload(original, {
      title: 'Sync de Produto',
      time: '2026-12-28T11:30:00-03:00',
    });

    assert.equal(updated.title, 'Sync de Produto');
    assert.equal(updated.start_time, '2026-12-28T11:30:00-03:00');
    assert.equal(updated.location, 'Meet');
  });

  it('falls back to canonical keys and ignores blank edits', () => {
    const updated = buildEditedConfirmPayload({}, { text: '  Nova msg  ', time: '   ', title: undefined });

    assert.deepEqual(updated, { text: 'Nova msg' });
  });

  it('detects editable confirmation card types', () => {
    assert.equal(hasEditableConfirmFields('whatsapp_confirm'), true);
    assert.equal(hasEditableConfirmFields('gmail_draft'), true);
    assert.equal(hasEditableConfirmFields('calendar_event'), true);
    assert.equal(hasEditableConfirmFields('message_preview'), true);
    assert.equal(hasEditableConfirmFields('finance_summary'), false);
    assert.equal(hasEditableConfirmFields(undefined), false);
  });

  it('detects editable fields from schema properties or flat keys', () => {
    assert.equal(
      hasEditableConfirmFields('custom_card', {
        type: 'object',
        properties: { message: { type: 'string' } },
      }),
      true
    );
    assert.equal(
      hasEditableConfirmFields('custom_card', {
        start_time: '2026-12-28T10:00:00Z',
      }),
      true
    );
    assert.equal(
      hasEditableConfirmFields('custom_card', {
        type: 'object',
        properties: { amount: { type: 'number' } },
      }),
      false
    );
  });
});
