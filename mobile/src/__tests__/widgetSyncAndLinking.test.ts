import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDeepLinkTarget, TabNavigationBus } from '../services/dataSync';
import {
  buildHomeWidgetSnapshot,
  buildWidgetExtrasFromSources,
  pickUpcomingWidgetCandidates,
  syncFullHomeWidgetFromServer,
} from '../features/home/utils/widgetSnapshot';

const mobileRoot = path.resolve(__dirname, '../..');

describe('Lote B — Widgets Android, Dados Reais e Deep-Link de Abas', () => {
  it('resolveDeepLinkTarget mapeia todas as rotas vito:// esperadas', () => {
    assert.deepEqual(resolveDeepLinkTarget('vito://home'), { tab: 'chat' });
    assert.deepEqual(resolveDeepLinkTarget('vito://calendar'), { tab: 'calendar', subTab: 'day' });
    assert.deepEqual(resolveDeepLinkTarget('vito://agenda'), { tab: 'calendar', subTab: 'day' });
    assert.deepEqual(resolveDeepLinkTarget('vito://plans'), { tab: 'calendar', subTab: 'day' });
    assert.deepEqual(resolveDeepLinkTarget('vito://tasks'), { tab: 'tasks', subTab: 'tasks' });
    assert.deepEqual(resolveDeepLinkTarget('vito://tarefas'), { tab: 'tasks', subTab: 'tasks' });
    assert.deepEqual(resolveDeepLinkTarget('vito://finance'), { tab: 'finance' });
    assert.deepEqual(resolveDeepLinkTarget('vito://financas'), { tab: 'finance' });
    assert.deepEqual(resolveDeepLinkTarget('vito://routines'), { tab: 'triggers' });
    assert.deepEqual(resolveDeepLinkTarget('vito://rotinas'), { tab: 'triggers' });
    assert.deepEqual(resolveDeepLinkTarget('vito://radares'), { tab: 'triggers' });
    assert.deepEqual(resolveDeepLinkTarget('vito://chat?mode=voice'), { tab: 'chat', chatMode: 'voice' });
    assert.deepEqual(resolveDeepLinkTarget('vito://chat?mode=text'), { tab: 'chat', chatMode: 'text' });
    assert.deepEqual(resolveDeepLinkTarget('vito://profile'), { tab: 'profile' });
    assert.equal(resolveDeepLinkTarget('https://example.com'), null);
  });

  it('TabNavigationBus enfileira navegação no cold-start e drena ao consumir', () => {
    const bus = new TabNavigationBus();
    const handled = bus.navigateFromUrl('vito://tasks');
    assert.equal(handled, true);
    const pending = bus.consumePendingAction();
    assert.deepEqual(pending, { tab: 'tasks', subTab: 'tasks' });
    assert.equal(bus.consumePendingAction(), null);
  });

  it('buildHomeWidgetSnapshot inclui novos deep links de rotinas e finanças', () => {
    const snap = buildHomeWidgetSnapshot(
      [{ title: 'Reunião', timeLabel: '14:00', kind: 'event' }],
      { routines: '3/4', decision: 'Revisar fatura', canSpend: 'R$ 500' },
    );
    assert.equal(snap.deepLinkChat, 'vito://chat?mode=text');
    assert.equal(snap.deepLinkVoice, 'vito://chat?mode=voice');
    assert.equal(snap.deepLinkRoutines, 'vito://routines');
    assert.equal(snap.deepLinkFinance, 'vito://finance');
    assert.equal(snap.routines, '3/4');
    assert.equal(snap.decision, 'Revisar fatura');
  });

  it('AndroidManifest.xml registra os 3 receivers e os 3 XMLs existem', () => {
    const manifest = fs.readFileSync(
      path.join(mobileRoot, 'android/app/src/main/AndroidManifest.xml'),
      'utf8',
    );
    assert.ok(manifest.includes('VitoHomeWidgetCompactProvider'));
    assert.ok(manifest.includes('VitoHomeWidgetProvider'));
    assert.ok(manifest.includes('VitoHomeWidgetExpandedProvider'));
    assert.ok(manifest.includes('@xml/vito_home_widget_2x2_info'));
    assert.ok(manifest.includes('@xml/vito_home_widget_info'));
    assert.ok(manifest.includes('@xml/vito_home_widget_4x4_info'));

    for (const file of [
      'vito_home_widget_2x2_info.xml',
      'vito_home_widget_info.xml',
      'vito_home_widget_4x4_info.xml',
    ]) {
      const fullPath = path.join(mobileRoot, 'android/app/src/main/res/xml', file);
      assert.ok(fs.existsSync(fullPath), `Arquivo ausente: ${file}`);
    }
  });

  it('VitoHomeWidgetProvider.kt não contém dados mockados legados', () => {
    const kt = fs.readFileSync(
      path.join(
        mobileRoot,
        'android/app/src/main/java/com/andrevmp/vito/platform/VitoHomeWidgetProvider.kt',
      ),
      'utf8',
    );
    assert.equal(kt.includes('Café c/ Andre'), false);
    assert.equal(kt.includes('787'), false);
    assert.equal(kt.includes('7761'), false);
    assert.equal(kt.includes('Radares ativos'), false);
  });

  it('buildWidgetExtrasFromSources preenche dados reais de finanças, hábitos e pendência', () => {
    const extras = buildWidgetExtrasFromSources({
      bots: [
        {
          title: 'Água diária',
          status: 'active',
          archetype: 'habit',
          habit_done_today: 3,
          habit_target_today: 8,
          habit_unit: 'copos',
        },
        {
          title: 'Monitor de voos',
          status: 'paused',
          pending: [{ confirmation_id: 'c1', action_key: 'notify', title: 'Aprovar alerta de tarifa', summary: 'R$ 850', always_ask: false, created_at: '2026-12-30T00:00:00Z' }],
        },
      ],
      summary: {
        safe_to_spend_daily: 120.5,
        monthly_spend_planned: 3000,
        monthly_spend_actual: 1200,
        safe_to_spend_budget_percent: 40,
      },
      accounts: [
        { name: 'Nubank Ultravioleta', balance: -1540.25 },
        { name: 'Itaú Personalité', balance: 4200 },
      ],
    });
    assert.equal(extras.water, '3 de 8');
    assert.equal(extras.routinesDone, '1/2');
    assert.equal(extras.routines, '1/2 ativas');
    assert.equal(extras.routinesSubtitle, 'Água diária');
    assert.equal(extras.decision, 'Aprovar alerta de tarifa');
    assert.equal(extras.budgetPct, 40);
    assert.ok(extras.canSpend?.includes('120,50'));
    assert.ok(extras.financeSubtitle?.includes('1.800,00'));
    assert.ok(extras.financeSubtitle?.includes('3.000,00'));
    assert.equal(extras.card1Label, 'Nubank Ultravioleta');
    assert.ok(extras.card1Amount?.includes('1.540,25'));
    assert.equal(extras.card2Label, 'Itaú Personalité');
    assert.ok(extras.card2Amount?.includes('4.200,00'));
  });

  it('pickUpcomingWidgetCandidates prioriza próximo evento e faz fallback para todo', () => {
    const now = new Date('2026-12-30T10:00:00Z');
    const fromEvent = pickUpcomingWidgetCandidates(
      [
        { title: 'Passado', start_at: '2026-12-30T08:00:00Z', end_at: '2026-12-30T09:00:00Z' },
        { title: 'Call Vito', start_at: '2026-12-30T14:00:00Z', end_at: '2026-12-30T15:00:00Z' },
      ],
      [{ title: 'Comprar café', status: 'pending' }],
      now,
    );
    assert.equal(fromEvent[0]?.title, 'Call Vito');
    assert.equal(fromEvent[0]?.kind, 'event');

    const fromTodo = pickUpcomingWidgetCandidates(
      [],
      [{ title: 'Feita', status: 'completed' }, { title: 'Enviar proposta', status: 'pending' }],
      now,
    );
    assert.deepEqual(fromTodo, [{ title: 'Enviar proposta', kind: 'todo' }]);
  });

  it('syncFullHomeWidgetFromServer é resiliente a falhas parciais', async () => {
    const snap = await syncFullHomeWidgetFromServer(
      [{ title: 'Revisão', kind: 'todo' }],
      {
        listBots: async () => { throw new Error('offline'); },
        getSummary: async () => ({
          total_balance: 500,
          open_credit_card_bills: 0,
          safe_to_spend_daily: 50,
          safe_to_spend_total: 500,
          days_remaining_in_month: 10,
          monthly_spend_planned: 1000,
          monthly_spend_actual: 500,
          pace_percent: 50,
          month_progress_percent: 50,
          projected_leftover: 0,
          headline_status: 'ok',
          connected_institutions_count: 1,
          attention_alerts: [],
          category_spending: [],
          subscriptions: [],
        }),
        getAccounts: async () => [],
      },
    );
    assert.equal(snap.headline, 'Revisão');
    assert.ok(snap.canSpend?.includes('50,00'));
    assert.equal(snap.budgetPct, 50);
  });
});
