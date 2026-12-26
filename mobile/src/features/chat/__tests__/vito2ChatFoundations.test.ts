import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ResumableTurnClient, parseSseChunk } from '../services/chatStreamClient';
import { formatUpdatedAgo } from '../services/localSnapshotStore';

describe('Vito 2.0 Plano 01 — Mobile Foundations', () => {
  it('gerencia retomada SSE com Last-Event-ID sem duplicação', () => {
    const client = new ResumableTurnClient();
    client.startTurn('turn_42');
    assert.equal(client.recordEvent(1), true);
    assert.equal(client.recordEvent(1), false);
    assert.equal(client.recordEvent(2), true);

    assert.equal(
      client.buildResumeUrl('https://vito.local/'),
      'https://vito.local/api/v1/chat/turns/turn_42/stream?last_event_id=2'
    );
    assert.equal(client.buildResumeHeaders()['Last-Event-ID'], '2');
  });

  it('faz parse de eventos SSE com id, event e data', () => {
    const raw = 'id: 3\nevent: tool.progress\ndata: Checando Google Agenda...\n\nid: 4\nevent: token\ndata: Olá\n\n';
    const events = parseSseChunk(raw);
    assert.deepEqual(events, [
      { seq: 3, event: 'tool.progress', data: 'Checando Google Agenda...' },
      { seq: 4, event: 'token', data: 'Olá' },
    ]);
  });

  it('formata timestamp do snapshot local em PT-BR', () => {
    const now = 1_700_000_000_000;
    assert.equal(formatUpdatedAgo(now - 20_000, now), 'Atualizado agora');
    assert.equal(formatUpdatedAgo(now - 5 * 60_000, now), 'Atualizado há 5 min');
    assert.equal(formatUpdatedAgo(now - 2 * 3_600_000, now), 'Atualizado há 2 h');
  });
});
