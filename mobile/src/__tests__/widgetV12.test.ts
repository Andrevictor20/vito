import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildWidgetV12Payload } from '../features/home/utils/widgetV12Snapshot';
import type { Bot, BotPendingApproval } from '../features/routines/types/routines';
import type { Event, FinanceAccount, FinanceConnection, MeetingWithDetails, Todo } from '../types';
import type { RecurringBillItem } from '../services/recurringBillsApi';

const mobileRoot = path.resolve(__dirname, '../..');

function makeBot(partial: Partial<Bot> & { id: string; title: string }): Bot {
  return {
    category: 'personal',
    goal: 'rotina',
    status: 'active',
    skills: [],
    apps: [],
    actions: [],
    triggers: [],
    pending: [],
    ...partial,
  };
}

describe('Widgets v12 — Dados reais, conta vazia, deslogado e manifesto Android', () => {
  it('retorna payload deslogado limpo quando loggedIn=false', () => {
    const payload = buildWidgetV12Payload({
      loggedIn: false,
      hideMoney: true,
      now: new Date('2026-12-30T14:00:00Z'),
    });
    assert.equal(payload.version, 12);
    assert.equal(payload.loggedIn, false);
    assert.equal(payload.tasks.length, 0);
    assert.equal(payload.bills.length, 0);
    assert.equal(payload.emails.length, 0);
    assert.equal(payload.finance.hasConnection, false);
    assert.equal(payload.routines.totalToday, 0);
    assert.equal(payload.polls.length, 0);
  });

  it('trata conta vazia sem inventar valores nem mocks', () => {
    const payload = buildWidgetV12Payload({
      loggedIn: true,
      hideMoney: false,
      now: new Date('2026-12-30T14:00:00Z'),
      events: [],
      todos: [],
      bills: [],
      bots: [],
      accounts: [],
      connections: [],
      goals: [],
      meetings: [],
    });
    assert.equal(payload.loggedIn, true);
    assert.equal(payload.nextEvent, undefined);
    assert.equal(payload.tasks.length, 0);
    assert.equal(payload.bills.length, 0);
    assert.equal(payload.emails.length, 0);
    assert.equal(payload.finance.hasConnection, false);
    assert.equal(payload.finance.freeBalance, 0);
    assert.equal(payload.finance.budgets.length, 0);
    assert.equal(payload.finance.goals.length, 0);
    assert.equal(payload.routines.totalToday, 0);
    assert.equal(payload.polls.length, 0);
    assert.equal(payload.weekDays.length, 7);
    assert.equal(payload.weekDays.filter((d) => d.isToday).length, 1);
  });

  it('monta conta real completa sem duplicar boleto como tarefa e calcula orçamentos/e-mail', () => {
    const now = new Date('2026-12-30T12:00:00-03:00');
    const events: Event[] = [
      {
        id: 'ev1',
        user_id: 'u1',
        title: 'Alinhamento Produto',
        start_at: '2026-12-30T13:20:00-03:00',
        end_at: '2026-12-30T14:00:00-03:00',
        created_at: '2026-12-29T10:00:00Z',
      },
      {
        id: 'hol1',
        user_id: 'u1',
        title: 'Feriado Confraternização Universal',
        start_at: '2027-01-01T00:00:00-03:00',
        end_at: '2027-01-01T23:59:00-03:00',
        source: 'holiday',
        created_at: '2026-12-29T10:00:00Z',
      },
    ];
    const todos: Todo[] = [
      { id: 't1', user_id: 'u1', priority: 'medium', title: 'Pagar Energia Enel', status: 'pending', due_date: '2026-12-30T18:00:00-03:00', created_at: '2026-12-29T10:00:00Z' },
      { id: 't2', user_id: 'u1', priority: 'high', title: 'Enviar contrato', status: 'pending', due_date: '2026-12-29T18:00:00-03:00', created_at: '2026-12-28T10:00:00Z' },
    ];
    const bills: RecurringBillItem[] = [
      { id: 'b1', name: 'Energia Enel', merchant_key: 'enel', kind: 'utility', expected_amount_cents: 24550, due_day: 31, is_variable: false, source: 'pluggy', status: 'active', confidence: 0.95 },
      { id: 'sub1', name: 'iCloud+', merchant_key: 'icloud', kind: 'subscription', expected_amount_cents: 1490, due_day: 5, is_variable: false, source: 'pluggy', status: 'active', confidence: 0.98 },
    ];
    const bots: Bot[] = [
      makeBot({
        id: 'bot-mail',
        title: 'Secretária de E-mail',
        pending: [
          {
            confirmation_id: 'conf-short',
            action_key: 'send_email',
            title: 'Confirmar envio',
            summary: 'Confirmo nossa reunião amanhã às 10h.',
            created_at: '2026-12-30T11:00:00-03:00',
            always_ask: true,
            payload: { to: 'ana@empresa.com', subject: 'Reunião amanhã', body: 'Oi Ana, confirmo nossa reunião amanhã às 10h.' },
          } as BotPendingApproval,
          {
            confirmation_id: 'conf-long',
            action_key: 'send_email',
            title: 'Proposta longa',
            summary: 'Resumo',
            created_at: '2026-12-30T11:05:00-03:00',
            always_ask: true,
            payload: { to: 'carlos@empresa.com', subject: 'Proposta Q1', body: 'A'.repeat(260) },
          } as BotPendingApproval,
        ],
      }),
      makeBot({
        id: 'bot-water',
        title: 'Beber água',
        archetype: 'habit',
        habit_done_today: 5,
        habit_target_today: 8,
        habit_unit: 'copos',
      }),
    ];
    const accounts: FinanceAccount[] = [
      { id: 'a1', connection_id: 'c1', pluggy_account_id: 'pa1', institution_name: 'Itaú', name: 'Conta Corrente', account_type: 'BANK', balance: 3500, currency_code: 'BRL', updated_at: '2026-12-30T11:00:00-03:00' },
      { id: 'a2', connection_id: 'c1', pluggy_account_id: 'pa2', institution_name: 'Nubank', name: 'Nubank Ultravioleta', account_type: 'CREDIT', balance: -1200, credit_limit: 4000, currency_code: 'BRL', updated_at: '2026-12-30T11:00:00-03:00' },
    ];
    const connections: FinanceConnection[] = [
      { id: 'c1', pluggy_item_id: 'item1', connector_id: 201, institution_name: 'Nubank', status: 'LOGIN_ERROR', last_sync_at: '2026-12-30T11:30:00-03:00', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-30T11:30:00-03:00' },
    ];
    const meetings: MeetingWithDetails[] = [
      {
        id: 'bk1',
        user_id: 'u1',
        title: 'Almoço da equipe',
        duration_minutes: 60,
        mode: 'group_consensus',
        status: 'open',
        expires_at: '2027-01-02T12:00:00Z',
        created_at: '2026-12-29T10:00:00Z',
        updated_at: '2026-12-29T10:00:00Z',
        slots: [
          { id: 's1', meeting_id: 'bk1', start_at: '2026-12-31T12:00:00-03:00', end_at: '2026-12-31T13:00:00-03:00', votes_count: 2, created_at: '' },
          { id: 's2', meeting_id: 'bk1', start_at: '2027-01-02T12:00:00-03:00', end_at: '2027-01-02T13:00:00-03:00', votes_count: 1, created_at: '' },
        ],
        participants: [],
      },
    ];
    const payload = buildWidgetV12Payload({
      loggedIn: true,
      hideMoney: false,
      now,
      events,
      todos,
      bills,
      bots,
      accounts,
      connections,
      summary: {
        total_balance: 3500,
        open_credit_card_bills: 1200,
        safe_to_spend_daily: 100,
        safe_to_spend_total: 2300,
        days_remaining_in_month: 2,
        monthly_spend_planned: 4000,
        monthly_spend_actual: 2800,
        pace_percent: 70,
        month_progress_percent: 95,
        projected_leftover: 500,
        headline_status: 'ok',
        connected_institutions_count: 1,
        attention_alerts: [],
        category_spending: [],
        subscriptions: [],
        budgets: [
          { id: 'bg1', title: 'Mercado', used_amount: 850, target_amount: 1000 },
          { id: 'bg2', title: 'Lazer', used_amount: 200, target_amount: 500 },
        ],
      },
      goals: [
        { id: 'g1', title: 'Reserva', current_cents: 500000, target_cents: 1000000, progress_pct: 50, target_date: '2027-06-01', required_monthly_cents: 100000, status: 'active' },
      ],
      meetings,
    });

    assert.equal(payload.nextEvent?.title, 'Alinhamento Produto');
    assert.equal(payload.upcomingHolidays[0]?.title, 'Feriado Confraternização Universal');
    // Boleto "Energia Enel" não deve repetir como tarefa "Pagar Energia Enel"
    assert.equal(payload.bills.length, 1);
    assert.equal(payload.tasks.length, 1);
    assert.equal(payload.tasks[0]?.title, 'Enviar contrato');
    assert.equal(payload.tasks[0]?.isOverdue, true);

    // E-mail curto cabe inteiro (isFullBody=true); longo exige abrir no app (isFullBody=false)
    assert.equal(payload.emails.length, 2);
    assert.equal(payload.emails[0]?.isFullBody, true);
    assert.equal(payload.emails[1]?.isFullBody, false);

    // Finanças e orçamento >= 80%
    assert.equal(payload.finance.hasConnection, true);
    assert.equal(payload.finance.freeBalance, 2300);
    assert.equal(payload.finance.cardLimitPct, 30);
    assert.equal(payload.finance.needsReviewBankName, 'Nubank');
    assert.equal(payload.finance.budgets[0]?.category, 'Mercado');
    assert.equal(payload.finance.budgets[0]?.pct, 85);
    assert.equal(payload.finance.nextRenewal?.title, 'iCloud+');

    // Rotinas e votação
    assert.equal(payload.routines.totalToday, 1);
    assert.equal(payload.polls.length, 1);
    assert.equal(payload.polls[0]?.userVoted, false);
  });

  it('AndroidManifest, infos XML, layouts e providers estão configurados sem BAL nem @font em RemoteViews', () => {
    const manifest = fs.readFileSync(path.join(mobileRoot, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    assert.ok(manifest.includes('VitoWidgetConfigureActivity'));
    assert.ok(manifest.includes('VitoWidgetLaunchActivity'));
    assert.ok(manifest.includes('VitoWidgetFlipperService'));
    assert.ok(manifest.includes('android.permission.BIND_REMOTEVIEWS'));

    for (const file of [
      'vito_home_widget_2x2_info.xml',
      'vito_home_widget_info.xml',
      'vito_home_widget_4x4_info.xml',
    ]) {
      const xml = fs.readFileSync(path.join(mobileRoot, 'android/app/src/main/res/xml', file), 'utf8');
      assert.ok(xml.includes('VitoWidgetConfigureActivity'), `${file} sem configure`);
      assert.ok(xml.includes('reconfigurable'), `${file} sem reconfigurable`);
    }

    for (const layoutFile of [
      'vito_widget_fixed_2x2.xml',
      'vito_widget_fixed_4x2.xml',
      'vito_widget_fixed_4x4.xml',
      'vito_widget_page_2x2.xml',
      'vito_widget_page_4x2.xml',
      'vito_widget_page_4x4.xml',
    ]) {
      const xml = fs.readFileSync(path.join(mobileRoot, 'android/app/src/main/res/layout', layoutFile), 'utf8');
      assert.equal(xml.includes('@font/'), false, `${layoutFile} não pode usar @font/ em RemoteViews`);
    }

    const gradle = fs.readFileSync(path.join(mobileRoot, 'android/app/build.gradle'), 'utf8');
    assert.ok(gradle.includes('androidx.work:work-runtime-ktx'));

    const providerKt = fs.readFileSync(
      path.join(mobileRoot, 'android/app/src/main/java/com/andrevmp/vito/platform/VitoHomeWidgetProvider.kt'),
      'utf8',
    );
    assert.equal(providerKt.includes('Café c/ Andre'), false);
    assert.equal(providerKt.includes('7761'), false);
    assert.ok(providerKt.includes('VitoWidgetLaunchActivity::class.java'), 'Flipper template deve usar Activity para evitar bloqueio BAL');
    assert.ok(providerKt.includes('MainActivity::class.java'), 'Deep links devem apontar explicitamente para MainActivity');

    const workerKt = fs.readFileSync(
      path.join(mobileRoot, 'android/app/src/main/java/com/andrevmp/vito/platform/VitoWidgetActionWorker.kt'),
      'utf8',
    );
    assert.equal(workerKt.includes('/api/v1/bots/'), false, 'Worker não deve usar rota /api/v1/bots/ extinta');
    assert.ok(workerKt.includes('/api/v1/routines/'));
  });
});
