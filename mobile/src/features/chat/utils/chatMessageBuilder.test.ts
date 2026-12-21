import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfirmationResolution } from './chatMessageBuilder';
import type { ChatMessage } from '../../../types';

describe('applyConfirmationResolution', () => {
  const baseWaMsg: ChatMessage = {
    id: 'm-wa-1',
    sender: 'vito',
    text: 'Preparei a mensagem para Isa:',
    timestamp: '2026-12-20T22:28:00Z',
    requires_confirmation: true,
    pending_confirmation_id: 'pend-1',
    confirmationStatus: 'pending',
    whatsapp_message: {
      id: 'pend-1',
      recipient_name: 'Isa',
      recipient_phone: '(98) 8409-7322',
      recipient_photo: 'https://pps.whatsapp.net/isa.jpg',
      message: 'Tô testando o envio via wpp',
      status: 'ready',
    },
  };

  it('atualiza o card de WhatsApp in-place sem duplicar bolha ao confirmar', () => {
    const next = applyConfirmationResolution(
      [baseWaMsg],
      'm-wa-1',
      false,
      {
        intent: 'whatsapp',
        reply: 'Mensagem WhatsApp enviada com sucesso para Isa.',
        whatsapp_message: {
          recipient_name: 'Isa',
          recipient_phone: '(98) 8409-7322',
          message: 'Tô testando o envio via wpp',
          status: 'sent',
          sent_at: '2026-12-20T22:28:05Z',
        },
      },
      () => ({
        id: 'vito-dup',
        sender: 'vito',
        text: 'Mensagem WhatsApp enviada com sucesso para Isa.',
        timestamp: '2026-12-20T22:28:05Z',
        whatsapp_message: {
          recipient_name: 'Isa',
          message: 'Tô testando o envio via wpp',
          status: 'sent',
        },
      })
    );

    assert.equal(next.length, 1);
    assert.equal(next[0].confirmationStatus, 'confirmed');
    assert.equal(next[0].whatsapp_message?.status, 'sent');
    assert.equal(next[0].whatsapp_message?.sent_at, '2026-12-20T22:28:05Z');
    assert.equal(next[0].whatsapp_message?.recipient_photo, 'https://pps.whatsapp.net/isa.jpg');
  });

  it('atualiza o card de WhatsApp in-place ao cancelar sem duplicar bolha', () => {
    const next = applyConfirmationResolution(
      [baseWaMsg],
      'm-wa-1',
      true,
      { intent: 'whatsapp', reply: 'Cancelado.' },
      () => ({
        id: 'vito-dup',
        sender: 'vito',
        text: 'Cancelado.',
        timestamp: '2026-12-20T22:28:05Z',
      })
    );

    assert.equal(next.length, 1);
    assert.equal(next[0].confirmationStatus, 'cancelled');
    assert.equal(next[0].whatsapp_message?.status, 'cancelled');
  });

  it('anexa nova bolha quando confirmação genérica cria nova entidade (ex: evento)', () => {
    const confirmMsg: ChatMessage = {
      id: 'm-c-1',
      sender: 'vito',
      text: 'Posso criar este evento?',
      timestamp: '2026-12-20T22:28:00Z',
      requires_confirmation: true,
      pending_confirmation_id: 'pend-2',
      confirmationStatus: 'pending',
    };
    const next = applyConfirmationResolution(
      [confirmMsg],
      'm-c-1',
      false,
      { intent: 'calendar', reply: 'Evento criado.' },
      () => ({
        id: 'vito-event',
        sender: 'vito',
        text: 'Evento criado.',
        timestamp: '2026-12-20T22:28:05Z',
        event: {
          id: 'ev-1',
          user_id: 'u-1',
          title: 'Reunião',
          start_at: '2026-12-21T10:00:00Z',
          end_at: '2026-12-21T11:00:00Z',
          created_at: '2026-12-20T22:28:05Z',
        },
      })
    );
    assert.equal(next.length, 2);
    assert.equal(next[0].confirmationStatus, 'confirmed');
    assert.equal(next[1].event?.id, 'ev-1');
  });
});
