import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  FinanceAccount,
  FinanceConnection,
  FinanceTransaction,
  SubscriptionItem,
} from '../../types/finance';
import type { RecurringBillItem } from '../../../../services/recurringBillsApi';
import {
  buildVitoProactiveAlerts,
  computeCategoryComparisons,
  computeDailyBudget,
  computeEffectiveCardBill,
  computeMonthRecapStats,
  matchesMoneySearch,
  shiftYearMonth,
} from '../financeInsightsEngine';

function makeTx(overrides: Partial<FinanceTransaction>): FinanceTransaction {
  return {
    id: overrides.id ?? 'tx-1',
    account_id: overrides.account_id ?? 'acc-1',
    pluggy_transaction_id: overrides.pluggy_transaction_id ?? 'p-1',
    description: overrides.description ?? 'Uber',
    amount: overrides.amount ?? -20,
    transaction_type: overrides.transaction_type ?? 'DEBIT',
    category: overrides.category ?? 'Transporte',
    occurred_at: overrides.occurred_at ?? '2027-01-02T12:00:00Z',
    ...overrides,
  };
}

function makeCard(overrides: Partial<FinanceAccount>): FinanceAccount {
  return {
    id: overrides.id ?? 'card-1',
    connection_id: 'conn-1',
    pluggy_account_id: 'p-card-1',
    institution_name: 'Inter',
    account_type: 'CREDIT',
    name: 'Inter Gold',
    balance: -1112,
    currency_code: 'BRL',
    due_day: 15,
    closing_day: 8,
    updated_at: '2027-01-01T10:00:00Z',
    ...overrides,
  };
}

describe('financeInsightsEngine', () => {
  it('computeEffectiveCardBill subtrai lançamentos futuros e detecta anomalia', () => {
    const now = new Date('2027-01-02T12:00:00Z');
    const card = makeCard({ balance: -1112 });
    const txs = [
      makeTx({ id: 'past-1', account_id: 'card-1', amount: -222.41, occurred_at: '2026-12-10T12:00:00Z' }),
      makeTx({ id: 'past-2', account_id: 'card-1', amount: -222.41, occurred_at: '2026-11-10T12:00:00Z' }),
      makeTx({ id: 'fut-1', account_id: 'card-1', amount: -222.41, occurred_at: '2027-02-10T12:00:00Z' }),
      makeTx({ id: 'fut-2', account_id: 'card-1', amount: -222.41, occurred_at: '2027-03-10T12:00:00Z' }),
    ];

    const res = computeEffectiveCardBill(card, txs, now);
    assert.equal(Math.round(res.futureDeducted * 100), 44482);
    assert.equal(Math.round(res.effectiveBill * 100), 66718);
    assert.equal(res.isAnomaly, true);
  });

  it('computeDailyBudget desconta contas recorrentes que vencem antes do salário', () => {
    const now = new Date('2027-01-02T12:00:00Z');
    const recurring: RecurringBillItem[] = [
      {
        id: 'r-card',
        name: 'Inter GOLD',
        merchant_key: 'inter',
        kind: 'card_bill',
        expected_amount_cents: 111200,
        due_day: 15,
        is_variable: false,
        source: 'pluggy',
        status: 'active',
        confidence: 1,
      },
      {
        id: 'r1',
        name: 'Claro',
        merchant_key: 'claro',
        kind: 'telecom',
        expected_amount_cents: 22580,
        due_day: 7,
        is_variable: false,
        source: 'pluggy',
        status: 'active',
        confidence: 0.95,
      },
      {
        id: 'r2',
        name: 'Nio Fibra',
        merchant_key: 'nio',
        kind: 'telecom',
        expected_amount_cents: 15000,
        due_day: 17,
        is_variable: false,
        source: 'pluggy',
        status: 'active',
        confidence: 0.95,
      },
      {
        id: 'r3',
        name: 'Academia',
        merchant_key: 'acad',
        kind: 'subscription',
        expected_amount_cents: 10000,
        due_day: 25,
        is_variable: false,
        source: 'manual',
        status: 'active',
        confidence: 1,
      },
    ];

    const res = computeDailyBudget({
      freeBalance: 477.17,
      payday: 23,
      recurringItems: recurring,
      subscriptions: [],
      now,
    });

    assert.equal(res.daysUntilPayday, 21);
    assert.equal(Math.round(res.upcomingBeforePaydayTotal * 100), 37580);
    assert.deepEqual(res.upcomingNames, ['Claro', 'Nio Fibra']);
    assert.equal(Math.round(res.netAvailable * 100), 10137);
    assert.equal(Math.round(res.dailyAllowance * 100), 483);
  });

  it('computeCategoryComparisons usa compareDay e ignora delta em Transferências/Pix', () => {
    const now = new Date('2027-01-10T12:00:00Z');
    const txs = [
      makeTx({ id: 'u-jan', category: 'Transporte', amount: -120, occurred_at: '2027-01-05T12:00:00Z' }),
      makeTx({ id: 'u-dec-in', category: 'Transporte', amount: -100, occurred_at: '2026-12-08T12:00:00Z' }),
      makeTx({ id: 'u-dec-out', category: 'Transporte', amount: -500, occurred_at: '2026-12-25T12:00:00Z' }),
      makeTx({ id: 'p-jan', category: 'Pix', amount: -300, occurred_at: '2027-01-04T12:00:00Z' }),
      makeTx({ id: 'p-dec', category: 'Pix', amount: -100, occurred_at: '2026-12-04T12:00:00Z' }),
    ];

    const comps = computeCategoryComparisons(txs, now);
    const transport = comps.find((c) => c.category === 'Transporte');
    const pix = comps.find((c) => c.category === 'Pix');

    assert.ok(transport);
    assert.equal(transport.currentTotal, 120);
    assert.equal(transport.previousTotal, 100);
    assert.equal(transport.deltaPct, 20);
    assert.equal(transport.isUnsafeComparison, false);

    assert.ok(pix);
    assert.equal(pix.isUnsafeComparison, true);
    assert.equal(pix.deltaPct, null);
  });

  it('buildVitoProactiveAlerts gera alertas de aumento, ausência e banco parado e respeita dismissedIds', () => {
    const now = new Date('2027-01-20T12:00:00Z');
    const subs: SubscriptionItem[] = [
      {
        id: 's1',
        name: 'Claro',
        category: 'Telecom',
        amount: 225.8,
        previous_amount: 155.52,
        has_price_increase: true,
        frequency: 'monthly',
      },
      {
        id: 's2',
        name: 'Spotify',
        category: 'Assinaturas',
        amount: 21.9,
        frequency: 'monthly',
        last_charged_at: '2026-12-10T12:00:00Z',
      },
    ];
    const conns: FinanceConnection[] = [
      {
        id: 'conn-nu',
        pluggy_item_id: 'item-nu',
        connector_id: 212,
        institution_name: 'Nubank',
        status: 'OUTDATED',
        last_sync_at: '2026-12-16T12:00:00Z',
        created_at: '2026-10-01T12:00:00Z',
        updated_at: '2026-12-16T12:00:00Z',
      },
    ];

    const all = buildVitoProactiveAlerts({
      accounts: [],
      connections: conns,
      transactions: [],
      subscriptions: subs,
      recurringItems: [],
      dismissedIds: [],
      now,
    });
    assert.equal(all.length, 3);
    assert.ok(all.some((a) => a.kind === 'price_increase' && a.text.includes('Claro')));
    assert.ok(all.some((a) => a.kind === 'missing_charge' && a.text.includes('Spotify')));
    assert.ok(all.some((a) => a.kind === 'stale_bank' && a.text.includes('Nubank')));

    const filtered = buildVitoProactiveAlerts({
      accounts: [],
      connections: conns,
      transactions: [],
      subscriptions: subs,
      recurringItems: [],
      dismissedIds: ['up_claro'],
      now,
    });
    assert.equal(filtered.length, 2);
  });

  it('matchesMoneySearch encontra valores em formato BR e decimal', () => {
    assert.equal(matchesMoneySearch(-225.8, '225,80'), true);
    assert.equal(matchesMoneySearch(225.8, '225.80'), true);
    assert.equal(matchesMoneySearch(225.8, 'R$ 225,80'), true);
    assert.equal(matchesMoneySearch(225.8, '225'), true);
    assert.equal(matchesMoneySearch(225.8, '999'), false);
    assert.equal(matchesMoneySearch(225, '225'), true);
    assert.equal(matchesMoneySearch(225.8, 'uber'), false);
  });

  it('shiftYearMonth navega corretamente na virada de ano e computeMonthRecapStats agrega mês anterior', () => {
    assert.deepEqual(shiftYearMonth({ year: 2027, month: 0 }, -1), { year: 2026, month: 11 });
    assert.deepEqual(shiftYearMonth({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 });

    const now = new Date('2027-01-02T12:00:00Z');
    const txs = [
      makeTx({ id: 'd-in', transaction_type: 'CREDIT', amount: 2000, category: 'Salário', occurred_at: '2026-12-23T12:00:00Z' }),
      makeTx({ id: 'd-out', description: 'Mercado X', amount: -500, category: 'Mercado', occurred_at: '2026-12-10T12:00:00Z' }),
      makeTx({ id: 'n-out', description: 'Luz', amount: -250, category: 'Energia', occurred_at: '2026-11-10T12:00:00Z' }),
    ];

    const dec = computeMonthRecapStats(txs, { month_income: 0, month_expenses: 0, category_spending: [] }, 2026, 11, now);
    assert.equal(dec.isCurrentMonth, false);
    assert.equal(dec.monthName, 'dezembro');
    assert.equal(dec.prevMonthName, 'novembro');
    assert.equal(dec.monthIncome, 2000);
    assert.equal(dec.monthExpenses, 500);
    assert.equal(dec.leftover, 1500);
    assert.equal(dec.pacePct, 100);
    assert.equal(dec.biggestExpense?.amount, 500);
    assert.equal(dec.topCategories[0]?.category, 'Mercado');
  });
});
