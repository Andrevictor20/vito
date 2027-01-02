import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './botsContractCrashRegression.test';
import { RoutinesApi } from '../features/routines/services/routinesApi';
import type { ApiClient } from '../services/api/client';
import {
  ASK_VITO_CHIPS,
  DEFAULT_BOT_TEMPLATES,
  DEFAULT_SKILL_PACKAGES,
  MASCOT_PRESETS,
} from '../features/routines/data/routinesCatalogFallback';
import {
  BOTS_DEFAULT_SUBTITLE,
  findRadarCopyViolations,
  getAvailablePoliciesForAction,
  getBotsHeaderSubtitle,
  isAlwaysAskAction,
  parseBotSkin,
  resolveBotAnimState,
} from '../features/routines/utils/routineHelpers';
import {
  classifyBotsSyncError,
  computeDayRingCopy,
  getSyncBannerCopy,
  isCompletedToday,
  resolveHonestStatusBadge,
  resolveRoutineArchetype,
} from '../features/routines/utils/routinesOnda1Helpers';
import { normalizeBot } from '../features/routines/utils/routineNormalizers';

const MOBILE_SRC = path.resolve(__dirname, '..');

describe('Plano 04 — Bots UI Mobile (AC-03, AC-13, AC-14 & §7)', () => {
  test('AC-13: zero ocorrências de "radar" ou "radares" nas telas e componentes de Bots', () => {
    const filesToCheck = [
      'features/routines/screens/RoutinesScreen.tsx',
      'components/common/FloatingTabBar.tsx',
      'components/common/Header.tsx',
      'features/routines/data/routinesCatalogFallback.ts',
      'features/routines/data/botsSkillsFallback.ts',
      'features/routines/components/AgentRoutineCard.tsx',
      'features/routines/components/RoutinesMyTab.tsx',
      'features/routines/components/RoutinesCatalogTab.tsx',
      'features/routines/components/RoutineDetailView.tsx',
      'features/routines/components/BotDetailsTab.tsx',
      'components/mascot/MascotStudioModal.tsx',
      'features/routines/components/TemplateSheet.tsx',
      'features/routines/components/RoutineCatalogSheets.tsx',
    ];

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(MOBILE_SRC, rel), 'utf8');
      const violations = findRadarCopyViolations([content]);
      assert.equal(
        violations.length,
        0,
        `Arquivo ${rel} contém referência proibida a radar/radares`
      );
    }
  });

  test('AC-14: subtítulo dinâmico reflete pendências ou texto padrão', () => {
    assert.equal(getBotsHeaderSubtitle([]), BOTS_DEFAULT_SUBTITLE);
    assert.equal(
      getBotsHeaderSubtitle([
        {
          pending: [
            {
              confirmation_id: 'c1',
              action_key: 'evt',
              title: 'Criar evento',
              summary: 'Jogo amanhã',
              always_ask: false,
              created_at: '',
            },
          ],
        },
      ]),
      '1 ação aguarda sua aprovação'
    );
    assert.equal(
      getBotsHeaderSubtitle([
        {
          pending: [
            {
              confirmation_id: 'c1',
              action_key: 'evt',
              title: 'Criar evento',
              summary: 'Jogo',
              always_ask: false,
              created_at: '',
            },
          ],
        },
        {
          pending: [
            {
              confirmation_id: 'c2',
              action_key: 'wasend',
              title: 'Enviar WhatsApp',
              summary: 'Oi',
              always_ask: true,
              created_at: '',
            },
          ],
        },
      ]),
      '2 ações aguardam sua aprovação'
    );
  });

  test('AC-03: ações ALWAYS (wasend, share, publish, delete, pay) recusam auto e Sempre permitir', async () => {
    assert.equal(isAlwaysAskAction('wasend'), true);
    assert.equal(isAlwaysAskAction('evt', false), false);
    assert.deepEqual(getAvailablePoliciesForAction('wasend'), ['ask', 'off']);
    assert.deepEqual(getAvailablePoliciesForAction('evt'), ['auto', 'ask', 'off']);

    const client = {
      request: async () => ({}),
    } as unknown as ApiClient;
    const api = new RoutinesApi(client);

    await assert.rejects(() => api.updateBotAction('bot-1', 'wasend', 'auto'));
    await assert.rejects(() => api.resolvePending('bot-1', 'conf-1', 'always_allow', true));
  });

  test('Catálogo v5: 12 bots prontos, 9 habilidades, 10 presets de mascote e 4 chips Peça ao Vito', () => {
    assert.equal(DEFAULT_BOT_TEMPLATES.length, 12);
    assert.equal(DEFAULT_SKILL_PACKAGES.length, 9);
    assert.equal(MASCOT_PRESETS.length, 10);
    assert.equal(ASK_VITO_CHIPS.length, 4);
  });

  test('Skin e botAnimState resolvem corretamente para cards e studio', () => {
    const parsed = parseBotSkin(JSON.stringify(MASCOT_PRESETS[2].skin));
    assert.equal(parsed.fill, MASCOT_PRESETS[2].skin.fill);
    assert.equal(resolveBotAnimState({ status: 'paused', pending: [] }), 'sleeping');
    assert.equal(
      resolveBotAnimState({
        status: 'active',
        pending: [
          {
            confirmation_id: 'c1',
            action_key: 'evt',
            title: 'T',
            summary: 'S',
            always_ask: false,
            created_at: '',
          },
        ],
      }),
      'surprised'
    );
  });

  test('RoutinesApi cobre os endpoints REST de /api/v1/routines', async () => {
    const calls: { ep: string; method?: string }[] = [];
    const client = {
      request: async (ep: string, opt?: { method?: string }) => {
        calls.push({ ep, method: opt?.method });
        if (ep.includes('/catalog/templates')) return { templates: DEFAULT_BOT_TEMPLATES };
        if (ep.includes('/catalog/skills')) return { skills: DEFAULT_SKILL_PACKAGES };
        if (ep.includes('/routines/activity')) return { activity: [] };
        if (ep.includes('/routines/apps')) return { apps: [] };
        return [];
      },
    } as unknown as ApiClient;

    const api = new RoutinesApi(client);
    await api.listBots();
    await api.createBot({ template_key: 'flight_hunter' });
    await api.runBot('b1');
    await api.addBotSkill('b1', 'cmp');
    await api.removeBotSkill('b1', 'cmp');
    await api.upgradeBotSkill('b1', 'cmp');
    await api.resolvePending('b1', 'c1', 'allow_once', false);
    await api.updateBotModel('b1', { model_pref: 'srv:auto', effort_pref: 'auto' });
    await api.getActivity(20);
    await api.getCatalogTemplates();
    await api.getCatalogSkills();
    await api.suggestApp('Notion', 'Notas');

    assert.equal(calls[0].ep, '/api/v1/routines/');
    assert.equal(calls[1].ep, '/api/v1/routines/');
    assert.equal(calls[1].method, 'POST');
    assert.equal(calls[2].ep, '/api/v1/routines/b1/run');
    assert.equal(calls[3].ep, '/api/v1/routines/b1/skills');
    assert.equal(calls[4].ep, '/api/v1/routines/b1/skills/cmp');
    assert.equal(calls[5].ep, '/api/v1/routines/b1/skills/cmp/upgrade');
    assert.equal(calls[6].ep, '/api/v1/routines/b1/pending/c1/resolve');
    assert.equal(calls[7].ep, '/api/v1/routines/b1/model');
    assert.equal(calls[8].ep, '/api/v1/routines/activity?limit=20');
    assert.equal(calls[9].ep, '/api/v1/routines/catalog/templates');
    assert.equal(calls[10].ep, '/api/v1/routines/catalog/skills');
    assert.equal(calls[11].ep, '/api/v1/routines/apps/suggest');
  });

  test('Onda 1B: classificação de erro SWR diferencia offline real de timeout/500', () => {
    assert.equal(classifyBotsSyncError(new Error('Network request failed'), true), 'offline');
    assert.equal(classifyBotsSyncError(new Error('Qualquer erro'), false), 'offline');
    assert.equal(classifyBotsSyncError(new Error('Tempo limite esgotado'), true), 'stale_error');
    assert.equal(classifyBotsSyncError(new Error('HTTP 500 Internal Server Error'), true), 'stale_error');
    assert.equal(getSyncBannerCopy('stale_error')?.includes('Sem conexão'), false);
    assert.equal(getSyncBannerCopy('offline'), 'Sem internet · exibindo cache local');
    assert.equal(getSyncBannerCopy('ok'), null);
  });

  test('Onda 1B: isCompletedToday não infla hábitos incompletos nem monitores passivos', () => {
    const today = new Date('2026-12-29T12:00:00');
    const todayIso = today.toISOString();

    assert.equal(
      isCompletedToday({ last_run_at: todayIso, last_line: '0 de 8 copos', category: 'Saúde' }, today),
      false
    );
    assert.equal(
      isCompletedToday({ last_run_at: todayIso, last_line: '8 de 8 copos', category: 'Saúde' }, today),
      true
    );
    assert.equal(
      isCompletedToday(
        {
          last_run_at: todayIso,
          last_line: 'R$ 199,00',
          category: 'Compras',
          last_structured: { kind: 'price', price: { best_price: 199 } },
        },
        today
      ),
      false
    );

    const passiveOnly = computeDayRingCopy(0, 0, 3);
    assert.equal(passiveOnly.title, 'Monitoramentos ativos');
  });

  test('Lote 5D: arquétipos, badges honestos e componentes canônicos de Rotinas', () => {
    const habitBot = normalizeBot({
      id: 'h1',
      title: 'Beber água',
      goal: '8 copos por dia',
      category: 'Saúde',
      status: 'active',
    });
    const monitorBot = normalizeBot({
      id: 'm1',
      title: 'Monitor Dólar',
      goal: 'Avisar quando cair',
      category: 'Finanças',
      status: 'active',
      last_structured: { kind: 'price', price: { best_price: 5.2 } },
    });
    const agentBot = normalizeBot({
      id: 'a1',
      title: 'Resumo Executivo',
      goal: 'Enviar resumo no WhatsApp',
      category: 'Trabalho',
      status: 'active',
      pending: [
        {
          confirmation_id: 'c1',
          action_key: 'wasend',
          title: 'Enviar',
          summary: 'Resumo',
          always_ask: true,
          created_at: '',
        },
      ],
    });

    assert.equal(resolveRoutineArchetype(habitBot), 'habit');
    assert.equal(resolveRoutineArchetype(monitorBot), 'monitor');
    assert.equal(resolveRoutineArchetype(agentBot), 'agent_routine');

    const pausedBadge = resolveHonestStatusBadge({ ...habitBot, status: 'paused' });
    assert.equal(pausedBadge.label, 'Pausada');

    const expectedComponents = [
      'features/routines/components/ApprovalInboxSection.tsx',
      'features/routines/components/HabitRoutineCard.tsx',
      'features/routines/components/MonitorRoutineCard.tsx',
      'features/routines/components/AgentRoutineCard.tsx',
      'features/routines/components/RoutinesCatalogTab.tsx',
      'features/routines/components/RoutineCompileSheet.tsx',
      'features/routines/components/RoutineDetailView.tsx',
      'features/routines/components/RoutineConfigTab.tsx',
      'features/routines/components/RoutineActivityTab.tsx',
      'features/routines/components/RoutinesMyTab.tsx',
    ];
    for (const rel of expectedComponents) {
      assert.equal(fs.existsSync(path.join(MOBILE_SRC, rel)), true, `Ausente: ${rel}`);
    }

    const catalogSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'features/routines/components/RoutinesCatalogTab.tsx'),
      'utf8'
    );
    assert.equal(catalogSrc.includes("label: 'Habilidades'"), false, 'RoutinesCatalogTab não deve ter sub-aba Habilidades no topo');
  });
});
