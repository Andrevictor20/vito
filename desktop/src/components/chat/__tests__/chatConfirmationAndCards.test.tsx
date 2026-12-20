import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as fs from 'fs';
import * as path from 'path';
import { ChatStructuredCards } from '../cards/ChatStructuredCards';
import { GenericConnectSheet } from '../../profile/GenericConnectSheet';
import { ChatApi } from '../../../services/api/chat/chatApi';
import type { ApiClient } from '../../../services/api/client';
import type { ChatMessage } from '../../../types';

describe('AC-04 Desktop: ActionConfirmationCard HITL e Cards Inline', () => {
  it('renderiza ActionConfirmationCard quando requires_confirmation=true e todos os 7 cards inline', () => {
    const msg: ChatMessage & Record<string, any> = {
      id: 'm-1',
      sender: 'vito',
      text: 'Preparei sua tarefa.',
      timestamp: '2026-11-24T10:00:00Z',
      requires_confirmation: true,
      pending_confirmation_id: 'pend-desktop-1',
      cards: [
        {
          id: 'pend-desktop-1',
          type: 'confirm',
          title: 'Criar tarefa',
          subtitle: 'Enviar relatório',
          action_label: 'Confirmar',
          confirm: true,
          dismiss: true,
        },
      ],
      todo: { id: 'td-1', user_id: 'u1', title: 'Enviar relatório', priority: 'medium', category: 'geral', status: 'pending', created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-24T10:00:00Z' },
      event: { id: 'ev-1', user_id: 'u1', title: 'Daily', start_at: '2026-11-25T10:00:00Z', end_at: '2026-11-25T10:30:00Z' },
      conflict: { has_conflict: true, conflicting_title: 'Outra call', suggested_slots: [] },
      booking: { id: 'bk-1', user_id: 'u1', title: 'Café', slug: 'cafe', duration_minutes: 30, buffer_minutes: 0, start_hour: '09:00', end_hour: '18:00', days_of_week: '[1,2,3,4,5]', is_active: true, public_url: 'https://vito.local/book/andre/cafe', created_at: '2026-11-24T10:00:00Z' },
      meeting: { id: 'mt-1', user_id: 'u1', title: 'Sync', duration_minutes: 30, mode: 'one_on_one', status: 'open', created_at: '2026-11-24T10:00:00Z' },
      pending: { id: 'pd-1', title: 'Revisar PR', source: 'manual', status: 'pending', created_at: '2026-11-24T10:00:00Z' },
      trigger: { id: 'tr-1', user_id: 'u1', title: 'Monitor BTC', category: 'custom', query: 'btc', frequency: 'daily_morning', status: 'active', created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-24T10:00:00Z' },
    };

    const html = renderToStaticMarkup(React.createElement(ChatStructuredCards, { message: msg }));
    expect(html).toContain('Criar tarefa');
    expect(html).toContain('Confirmar');
    expect(html).toContain('Cancelar');
    expect(html).toContain('Enviar relatório');
    expect(html).toContain('Daily');
    expect(html).toContain('Café');
    expect(html).toContain('Sync');
    expect(html).toContain('Revisar PR');
    expect(html).toContain('Monitor BTC');
  });

  it('desktop/src/services/api/chatApi.ts preserva cards/HITL/entidades e expõe assistantConfirm', async () => {
    const mockClient = {
      request: async () => ({
        reply: 'Preparei a tarefa.',
        requires_confirmation: true,
        pending_confirmation_id: 'pend-d-1',
        cards: [{ id: 'pend-d-1', type: 'confirm', title: 'Criar tarefa', confirm: true, dismiss: true }],
        conflict: { has_conflict: true },
        pending: { id: 'pd-1', title: 'Pendência' },
        meeting: { id: 'mt-1', title: 'Reunião' },
      }),
    } as unknown as ApiClient;

    const api = new ChatApi(mockClient);
    const res = await api.assistantChat('teste');
    expect(res.requires_confirmation).toBe(true);
    expect(res.pending_confirmation_id).toBe('pend-d-1');
    expect(Array.isArray(res.cards)).toBe(true);
    expect(res.conflict?.has_conflict).toBe(true);
    expect(res.pending?.id).toBe('pd-1');
    expect(res.meeting?.id).toBe('mt-1');
    expect(typeof api.assistantConfirm).toBe('function');

    const cardPath = path.resolve(__dirname, '../cards/ActionConfirmationCard.tsx');
    expect(fs.existsSync(cardPath)).toBe(true);
  });

  it('renderiza campos de elicitação mid-tool (input_schema) em ActionConfirmationCard e GenericConnectSheet', () => {
    const msg: ChatMessage = {
      id: 'm-elicit',
      sender: 'vito',
      text: 'Escolha a lista do Trello',
      timestamp: '2026-12-13T10:00:00Z',
      requires_confirmation: true,
      pending_confirmation_id: 'pend-elicit-1',
      cards: [
        {
          id: 'pend-elicit-1',
          type: 'confirmation',
          title: 'Completar cartão no Trello',
          subtitle: 'Selecione a lista',
          confirm: true,
          dismiss: true,
          input_schema: {
            type: 'object',
            required: ['list_id'],
            properties: {
              list_id: {
                type: 'string',
                title: 'Lista de destino',
                enum: ['A Fazer', 'Fazendo'],
              },
            },
          },
        },
      ],
    };
    const html = renderToStaticMarkup(React.createElement(ChatStructuredCards, { message: msg }));
    expect(html).toContain('Lista de destino');
    expect(html).toContain('A Fazer');
    expect(html).toContain('Fazendo');

    const sheetHtml = renderToStaticMarkup(
      React.createElement(GenericConnectSheet, {
        open: true,
        onClose: () => {},
        provider: {
          provider_key: 'notion',
          display_name: 'Notion',
          category: 'Projetos',
          description: 'Wikis e atas',
          auth_method: 'secrets',
          available: true,
          instructions: ['Crie uma integração em notion.so'],
          fields: [
            { key: 'api_token', label: 'Internal Integration Secret', type: 'password', required: true },
          ],
        },
      })
    );
    expect(sheetHtml).toContain('Notion');
    expect(sheetHtml).toContain('Internal Integration Secret');
    expect(sheetHtml).toContain('Crie uma integração em notion.so');
  });

  it('renderiza gmail_inbox, route_map e integration cards no Desktop', () => {
    const msg: ChatMessage = {
      id: 'm-extra-cards',
      sender: 'vito',
      text: 'Aqui estão seus dados.',
      timestamp: '2026-12-20T19:00:00Z',
      cards: [
        {
          id: 'gmail-inbox',
          type: 'gmail_inbox',
          title: 'Últimos e-mails',
          subtitle: '1 e-mail encontrado',
          data: {
            count: 1,
            emails: [
              {
                from: 'Nubank',
                subject: 'Fatura fechou',
                snippet: 'Sua fatura de dezembro está disponível.',
                date: '20/12 18:30',
              },
            ],
          },
        },
        {
          id: 'route-1',
          type: 'route_map',
          title: 'Cruzeiro do Anil → Praça Maria Aragão',
          subtitle: 'Via Av. dos Franceses',
          action_value: 'https://maps.google.com/?q=Praca+Maria+Aragao',
          data: {
            origin: 'Cruzeiro do Anil',
            destination: 'Praça Maria Aragão',
            duration_sec: 1200,
            distance_meters: 8400,
          },
        },
        {
          id: 'int-notion-1',
          type: 'integration',
          title: 'Ação concluída no Notion',
          subtitle: 'Página atualizada com sucesso',
          action_value: 'notion',
          action_label: 'Abrir integrações',
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(ChatStructuredCards, { message: msg, onNavigateTab: () => {} })
    );
    expect(html).toContain('Últimos e-mails');
    expect(html).toContain('Nubank');
    expect(html).toContain('Fatura fechou');
    expect(html).toContain('Cruzeiro do Anil → Praça Maria Aragão');
    expect(html).toContain('20 min');
    expect(html).toContain('8,4 km');
    expect(html).toContain('Abrir no Google Maps');
    expect(html).toContain('Ação concluída no Notion');
  });
});
