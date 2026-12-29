import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyConnectorMention,
  buildPromptWithConnectors,
  detectConnectorTrigger,
  filterConnectors,
  parseConnectorMentionsFromMessage,
} from '../features/chat/utils/chatConnectorMention';
import { computeIntegrationsCounts } from '../features/profile/services/integrationsCounts';
import { DEFAULT_VAULT_PROVIDERS } from '../features/profile/screens/defaultVaultProviders';
import { filterSessionsByDrawer } from '../features/chat/utils/chatHistoryGrouping';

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

  it('faz parse de menções de conectores na bolha do chat', () => {
    const single = parseConnectorMentionsFromMessage(
      '[Usar integração: Circleback (circleback_mcp)]\nQuais minhas últimas reuniões?'
    );
    assert.deepStrictEqual(single, {
      connectors: [{ name: 'Circleback', slug: 'circleback_mcp' }],
      body: 'Quais minhas últimas reuniões?',
    });

    const multi = parseConnectorMentionsFromMessage(
      '[Usar integração: Gmail (gmail), Google Agenda (google_calendar)]\nResumo de hoje'
    );
    assert.deepStrictEqual(multi, {
      connectors: [
        { name: 'Gmail', slug: 'gmail' },
        { name: 'Google Agenda', slug: 'google_calendar' },
      ],
      body: 'Resumo de hoje',
    });

    const plain = parseConnectorMentionsFromMessage('Mensagem normal');
    assert.deepStrictEqual(plain, { connectors: [], body: 'Mensagem normal' });
  });

  it('usa IntegrationAppIcon no sheet, fallback local no popover (sem ponto verde) e prioriza email/label no detail sheet', () => {
    const sheetSrc = fs.readFileSync(
      path.resolve(__dirname, '../features/chat/components/ChatAttachmentSheet.tsx'),
      'utf8'
    );
    const popoverSrc = fs.readFileSync(
      path.resolve(__dirname, '../features/chat/components/ChatConnectorPopover.tsx'),
      'utf8'
    );
    const dockSrc = fs.readFileSync(
      path.resolve(__dirname, '../features/chat/components/ChatInputDock.tsx'),
      'utf8'
    );
    const detailSrc = fs.readFileSync(
      path.resolve(__dirname, '../features/profile/components/IntegrationDetailSheet.tsx'),
      'utf8'
    );

    assert.ok(sheetSrc.includes('IntegrationAppIcon'));
    assert.ok(!sheetSrc.includes('styles.dot'));
    assert.ok(popoverSrc.includes('styles.iconFallback'));
    assert.ok(!popoverSrc.includes('IntegrationAppIcon'));
    assert.ok(!popoverSrc.includes('styles.dot'));
    assert.ok(!dockSrc.includes('styles.connDot'));
    assert.ok(detailSrc.includes('acc.email') && detailSrc.includes('acc.account_label'));
  });

  it('usa tile OSM sem API key, eyebrow neutro de Agenda e botão Meus Artefatos no menu lateral', () => {
    const mapHtmlSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/maps/routeMapHtml.ts'),
      'utf8'
    );
    const feedbackSrc = fs.readFileSync(
      path.resolve(__dirname, '../features/chat/components/cards/ActionFeedbackInlineCard.tsx'),
      'utf8'
    );
    const drawerSrc = fs.readFileSync(
      path.resolve(__dirname, '../features/chat/components/ChatHistoryDrawer.tsx'),
      'utf8'
    );

    assert.ok(mapHtmlSrc.includes('tile.openstreetmap.org') && !mapHtmlSrc.includes('cartocdn.com'));
    assert.ok(!feedbackSrc.includes('AGENDA · ADICIONADO'));
    assert.ok(!drawerSrc.includes('ChatHistoryDrawerFooter'));
    assert.ok(!drawerSrc.includes('onOpenArtifacts'));
    assert.ok(drawerSrc.includes('filterSessionsByDrawer'));
    assert.ok(drawerSrc.includes('onToggleArchive'));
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

describe('filterSessionsByDrawer (Todas, Fixadas, Arquivadas)', () => {
  const sessions = [
    { id: 'c1', title: 'Roteiro Campos', preview: 'Hotel', timestamp: '2026-12-29T10:00:00Z', messages: [], pinned: true },
    { id: 'c2', title: 'Limite cartão', preview: 'Inter', timestamp: '2026-12-29T11:00:00Z', messages: [] },
    { id: 'c3', title: 'Antiga viagem', preview: 'Archived', timestamp: '2026-12-28T10:00:00Z', messages: [], archived: true },
  ];

  it('separa conversas ativas, fixadas e arquivadas com busca textual', () => {
    assert.deepStrictEqual(filterSessionsByDrawer(sessions, '', 'all').map((s) => s.id), ['c1', 'c2']);
    assert.deepStrictEqual(filterSessionsByDrawer(sessions, '', 'pinned').map((s) => s.id), ['c1']);
    assert.deepStrictEqual(filterSessionsByDrawer(sessions, '', 'archived').map((s) => s.id), ['c3']);
    assert.deepStrictEqual(filterSessionsByDrawer(sessions, 'viagem', 'archived').map((s) => s.id), ['c3']);
    assert.deepStrictEqual(filterSessionsByDrawer(sessions, 'viagem', 'all'), []);
  });
});
