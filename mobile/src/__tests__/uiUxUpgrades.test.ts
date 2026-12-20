import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  applyConnectorMention,
  buildPromptWithConnectors,
  detectConnectorTrigger,
  filterConnectors,
} from '../features/chat/utils/chatConnectorMention';
import { computeIntegrationsCounts } from '../features/profile/services/integrationsCounts';
import { DEFAULT_VAULT_PROVIDERS } from '../features/profile/screens/defaultVaultProviders';

describe('Chat Connector Mentions (@ and /)', () => {
  const sample = [
    { id: 'gcal', slug: 'google_calendar', name: 'Google Agenda', connected: true },
    { id: 'composio_gmail', slug: 'gmail', name: 'Gmail', connected: true },
    { id: 'composio_notion', slug: 'notion', name: 'Notion', connected: false },
  ];

  it('detecta @ e / no início ou após espaço', () => {
    assert.deepStrictEqual(detectConnectorTrigger('@gm'), {
      trigger: '@',
      query: 'gm',
      startIndex: 0,
    });
    assert.deepStrictEqual(detectConnectorTrigger('resumir meus emails /gm'), {
      trigger: '/',
      query: 'gm',
      startIndex: 20,
    });
    assert.strictEqual(detectConnectorTrigger('email@dominio.com'), null);
  });

  it('filtra conectores priorizando os conectados', () => {
    const emptyQuery = filterConnectors(sample, '');
    assert.strictEqual(emptyQuery.length, 2);
    assert.ok(emptyQuery.every((c) => c.connected));

    const notQuery = filterConnectors(sample, 'not');
    assert.strictEqual(notQuery.length, 1);
    assert.strictEqual(notQuery[0].slug, 'notion');
  });

  it('remove gatilho ao selecionar e monta prompt com contexto da integração', () => {
    const trig = detectConnectorTrigger('listar emails @gm');
    assert.ok(trig);
    assert.strictEqual(applyConnectorMention('listar emails @gm', trig), 'listar emails ');
    assert.strictEqual(
      buildPromptWithConnectors('ultimos 5', [{ slug: 'gmail', name: 'Gmail' }]),
      '[Usar integração: Gmail (gmail)]\nultimos 5'
    );
  });
});

describe('computeIntegrationsCounts (Perfil x Integrações)', () => {
  it('calcula exatamente a mesma contagem sem hardcode de 7', () => {
    const result = computeIntegrationsCounts({
      calConnected: true,
      waConnected: true,
      vaultProviders: DEFAULT_VAULT_PROVIDERS,
      composioCatalog: {
        configured: true,
        categories: ['Comunicação & Social'],
        items: [
          {
            slug: 'gmail',
            display_name: 'Gmail',
            category: 'Comunicação & Social',
            description: 'E-mails',
            auth_config_id: 'ac_1',
            auth_type: 'oauth2',
            connected: true,
          },
          {
            slug: 'notion',
            display_name: 'Notion',
            category: 'Projetos & Tarefas',
            description: 'Páginas',
            auth_config_id: 'ac_2',
            auth_type: 'oauth2',
            connected: false,
          },
        ],
      },
    });
    assert.strictEqual(result.totalConnected, 3);
    assert.strictEqual(result.totalAvailable, result.totalCount - 3);
    assert.ok(result.totalCount > 7);
  });
});
