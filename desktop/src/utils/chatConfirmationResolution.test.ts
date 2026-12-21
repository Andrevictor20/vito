import { describe, expect, it } from 'vitest';
import { applyDesktopConfirmationResolution } from './chatCardExtractors';
import type { ChatMessage } from '../types';

describe('applyDesktopConfirmationResolution', () => {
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
    const next = applyDesktopConfirmationResolution(
      [baseWaMsg],
      'm-wa-1',
      false,
      {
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

    expect(next).toHaveLength(1);
    expect(next[0].confirmationStatus).toBe('confirmed');
    expect(next[0].whatsapp_message?.status).toBe('sent');
    expect(next[0].whatsapp_message?.sent_at).toBe('2026-12-20T22:28:05Z');
    expect(next[0].whatsapp_message?.recipient_photo).toBe('https://pps.whatsapp.net/isa.jpg');
  });

  it('atualiza o card de WhatsApp in-place ao cancelar sem duplicar bolha', () => {
    const next = applyDesktopConfirmationResolution(
      [baseWaMsg],
      'm-wa-1',
      true,
      { reply: 'Cancelado.' },
      () => ({
        id: 'vito-dup',
        sender: 'vito',
        text: 'Cancelado.',
        timestamp: '2026-12-20T22:28:05Z',
      })
    );

    expect(next).toHaveLength(1);
    expect(next[0].confirmationStatus).toBe('cancelled');
    expect(next[0].whatsapp_message?.status).toBe('cancelled');
  });

  it('atualiza confirmação genérica in-place quando não há nova entidade', () => {
    const confirmMsg: ChatMessage = {
      id: 'm-c-1',
      sender: 'vito',
      text: 'Posso excluir?',
      timestamp: '2026-12-20T22:28:00Z',
      requires_confirmation: true,
      pending_confirmation_id: 'pend-2',
      confirmationStatus: 'pending',
    };
    const next = applyDesktopConfirmationResolution(
      [confirmMsg],
      'm-c-1',
      false,
      { reply: 'Ação concluída com sucesso.' },
      () => ({
        id: 'vito-done',
        sender: 'vito',
        text: 'Ação concluída com sucesso.',
        timestamp: '2026-12-20T22:28:05Z',
      })
    );
    expect(next).toHaveLength(1);
    expect(next[0].confirmationStatus).toBe('confirmed');
  });
});
