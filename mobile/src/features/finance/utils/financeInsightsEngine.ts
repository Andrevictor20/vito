import type { RecurringBillItem } from '../../../services/recurringBillsApi';
import type {
  FinanceAccount,
  FinanceConnection,
  FinanceTransaction,
  SubscriptionItem,
} from '../types/finance';
import {
  fmtMoneyNum,
  MONTHS_SHORT_PT,
  newestConnectionSyncIso,
  normalizeFinText,
  parseTxDate,
} from './financeProtoFormat';
import { cleanMerchantName, translateCategoryPtBr } from './transactionHygiene';

export interface DailyBudgetResult {
  payday: number;
  daysUntilPayday: number;
  netAvailable: number;
  dailyAllowance: number;
  upcomingBeforePaydayTotal: number;
  upcomingNames: string[];
}

export interface UpcomingDueItem {
  id: string;
  day: number;
  monthShort: string;
  name: string;
  amount: number;
  kind: 'bill' | 'card' | 'subscription';
  daysAway: number;
}

export interface CategoryComparisonItem {
  category: string;
  currentTotal: number;
  previousTotal: number;
  deltaPct: number | null;
  isUnsafeComparison: boolean;
  count: number;
  average: number;
  topTransactions: FinanceTransaction[];
  transactions: FinanceTransaction[];
}

export interface VitoProactiveAlert {
  id: string;
  kind: 'price_increase' | 'missing_charge' | 'stale_bank' | 'invoice_anomaly';
  text: string;
  actionLabel: string;
  target:
    | { type: 'category'; category: string }
    | { type: 'tab'; tab: 'cartoes' | 'bancos' | 'extrato' };
}

const UNSAFE_COMPARISON_CATEGORIES = new Set([
  'transferencias',
  'transferencia',
  'transferencia interna',
  'pix',
  'pagamento de fatura',
  'fatura',
]);

export function isTransferOrUnsafeComparisonCategory(categoryPtBr: string): boolean {
  const key = normalizeFinText(categoryPtBr);
  if (!key) return false;
  if (UNSAFE_COMPARISON_CATEGORIES.has(key)) return true;
  return key.includes('transfer') || key === 'pix' || key.includes('pagamento de fatura');
}

function daysInMonth(year: number, monthIdx: number): number {
  return new Date(year, monthIdx + 1, 0).getDate();
}

function isFutureMonthTx(tx: FinanceTransaction, now: Date): boolean {
  const d = parseTxDate(tx);
  if (!d) return false;
  const curYM = now.getFullYear() * 12 + now.getMonth();
  const txYM = d.getFullYear() * 12 + d.getMonth();
  return txYM > curYM;
}

/**
 * Calcula a fatura efetiva do cartão subtraindo lançamentos futuros (parcelas
 * dos próximos meses que a Pluggy já soma no saldo total do cartão), e sinaliza
 * possível anomalia quando o valor atual ultrapassa 2x a média anterior.
 */
export function computeEffectiveCardBill(
  card: FinanceAccount,
  transactions: FinanceTransaction[],
  now = new Date(),
): { effectiveBill: number; rawBalance: number; futureDeducted: number; isAnomaly: boolean } {
  const rawBalance = Math.abs(card.balance || 0);
  if (card.account_type !== 'CREDIT') {
    return { effectiveBill: 0, rawBalance, futureDeducted: 0, isAnomaly: false };
  }

  let futureDeducted = 0;
  const monthlyTotals = new Map<string, number>();
  const curYM = now.getFullYear() * 12 + now.getMonth();

  for (const tx of transactions) {
    if (tx.account_id !== card.id) continue;
    if (tx.is_internal_transfer) continue;
    const abs = Math.abs(Number(tx.amount) || 0);
    const isDebit = tx.transaction_type === 'DEBIT' || tx.amount < 0;
    if (isFutureMonthTx(tx, now)) {
      futureDeducted += isDebit ? abs : -abs;
      continue;
    }
    const d = parseTxDate(tx);
    if (!d) continue;
    const txYM = d.getFullYear() * 12 + d.getMonth();
    if (txYM < curYM && isDebit) {
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      monthlyTotals.set(key, (monthlyTotals.get(key) || 0) + abs);
    }
  }

  const effectiveBill = Math.max(0, rawBalance - Math.max(0, futureDeducted));
  const prevVals = Array.from(monthlyTotals.values()).filter((v) => v > 0);
  const avgPrev = prevVals.length > 0 ? prevVals.reduce((a, b) => a + b, 0) / prevVals.length : 0;
  const isAnomaly = avgPrev > 50 && rawBalance > avgPrev * 2;

  return { effectiveBill, rawBalance, futureDeducted: Math.max(0, futureDeducted), isAnomaly };
}

function getDaysUntilDueDay(dueDay: number, now: Date): { daysAway: number; monthShort: string; day: number } {
  const safeDay = Math.min(31, Math.max(1, Math.round(dueDay)));
  const todayDay = now.getDate();
  const y = now.getFullYear();
  const m = now.getMonth();
  const dim = daysInMonth(y, m);
  if (safeDay >= todayDay && safeDay <= dim) {
    return {
      daysAway: safeDay - todayDay,
      monthShort: MONTHS_SHORT_PT[m],
      day: safeDay,
    };
  }
  const nextMonth = (m + 1) % 12;
  const nextYear = m === 11 ? y + 1 : y;
  const nextDim = daysInMonth(nextYear, nextMonth);
  const targetDay = Math.min(safeDay, nextDim);
  return {
    daysAway: dim - todayDay + targetDay,
    monthShort: MONTHS_SHORT_PT[nextMonth],
    day: targetDay,
  };
}

/**
 * Calcula quanto o usuário pode gastar por dia até o dia do pagamento (payday),
 * reservando contas recorrentes/assinaturas que vencem antes do salário.
 */
export function computeDailyBudget(params: {
  freeBalance: number;
  payday?: number;
  recurringItems?: RecurringBillItem[];
  subscriptions?: SubscriptionItem[];
  now?: Date;
}): DailyBudgetResult {
  const now = params.now ?? new Date();
  const payday = Math.min(28, Math.max(1, Math.round(params.payday || 23)));
  const todayDay = now.getDate();
  const dim = daysInMonth(now.getFullYear(), now.getMonth());
  const daysUntilPayday = Math.max(
    1,
    payday > todayDay ? payday - todayDay : dim - todayDay + payday,
  );

  let upcomingBeforePaydayTotal = 0;
  const upcomingNames: string[] = [];
  const seen = new Set<string>();

  for (const r of params.recurringItems || []) {
    if (r.status !== 'active' || r.kind === 'card_bill' || !r.due_day || r.expected_amount_cents <= 0) continue;
    const key = normalizeFinText(r.name);
    if (!key || seen.has(key)) continue;
    const due = getDaysUntilDueDay(r.due_day, now);
    if (due.daysAway > 0 && due.daysAway < daysUntilPayday) {
      seen.add(key);
      upcomingBeforePaydayTotal += r.expected_amount_cents / 100;
      upcomingNames.push(cleanMerchantName(r.name));
    }
  }

  for (const s of params.subscriptions || []) {
    if (!s.last_charged_at || !s.amount || s.amount <= 0) continue;
    const name = cleanMerchantName(s.merchant_name || s.name || '');
    const key = normalizeFinText(name);
    if (!key || seen.has(key)) continue;
    const d = new Date(s.last_charged_at);
    if (Number.isNaN(d.getTime())) continue;
    const due = getDaysUntilDueDay(d.getDate(), now);
    if (due.daysAway > 0 && due.daysAway < daysUntilPayday) {
      seen.add(key);
      upcomingBeforePaydayTotal += Math.abs(s.amount);
      upcomingNames.push(name);
    }
  }

  const netAvailable = params.freeBalance - upcomingBeforePaydayTotal;
  const dailyAllowance = Math.max(0, netAvailable) / daysUntilPayday;

  return {
    payday,
    daysUntilPayday,
    netAvailable,
    dailyAllowance,
    upcomingBeforePaydayTotal,
    upcomingNames,
  };
}

export function buildUpcomingDueItems(
  accounts: FinanceAccount[],
  recurringItems: RecurringBillItem[],
  subscriptions: SubscriptionItem[],
  transactions: FinanceTransaction[],
  now = new Date(),
): UpcomingDueItem[] {
  const items: UpcomingDueItem[] = [];
  const seen = new Set<string>();

  for (const card of accounts) {
    if (card.account_type !== 'CREDIT' || !card.due_day) continue;
    const { effectiveBill } = computeEffectiveCardBill(card, transactions, now);
    if (effectiveBill <= 0) continue;
    const due = getDaysUntilDueDay(card.due_day, now);
    const label = card.institution_name || card.name || 'Cartão';
    seen.add(`card_${normalizeFinText(label)}`);
    items.push({
      id: `card_${card.id}`,
      day: due.day,
      monthShort: due.monthShort,
      name: label,
      amount: effectiveBill,
      kind: 'card',
      daysAway: due.daysAway,
    });
  }

  const hasCreditCards = accounts.some((a) => a.account_type === 'CREDIT');
  for (const r of recurringItems) {
    if (r.status !== 'active' || !r.due_day || r.expected_amount_cents <= 0) continue;
    if (r.kind === 'card_bill' && hasCreditCards) continue;
    const clean = cleanMerchantName(r.name);
    const key = normalizeFinText(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const due = getDaysUntilDueDay(r.due_day, now);
    items.push({
      id: `rec_${r.id}`,
      day: due.day,
      monthShort: due.monthShort,
      name: clean,
      amount: r.expected_amount_cents / 100,
      kind: 'bill',
      daysAway: due.daysAway,
    });
  }

  for (const s of subscriptions) {
    if (!s.last_charged_at || !s.amount || s.amount <= 0) continue;
    const clean = cleanMerchantName(s.merchant_name || s.name || '');
    const key = normalizeFinText(clean);
    if (!key || seen.has(key)) continue;
    const d = new Date(s.last_charged_at);
    if (Number.isNaN(d.getTime())) continue;
    seen.add(key);
    const due = getDaysUntilDueDay(d.getDate(), now);
    items.push({
      id: `sub_${s.id || key}`,
      day: due.day,
      monthShort: due.monthShort,
      name: clean,
      amount: Math.abs(s.amount),
      kind: 'subscription',
      daysAway: due.daysAway,
    });
  }

  return items.sort((a, b) => a.daysAway - b.daysAway).slice(0, 8);
}

/**
 * Compara os gastos por categoria do mês atual contra o mesmo intervalo
 * do mês anterior (compareDay), omitindo percentual para transferências/Pix.
 */
export function computeCategoryComparisons(
  transactions: FinanceTransaction[],
  now = new Date(),
): CategoryComparisonItem[] {
  const curY = now.getFullYear();
  const curM = now.getMonth();
  const prevY = curM === 0 ? curY - 1 : curY;
  const prevM = curM === 0 ? 11 : curM - 1;
  const compareDay = Math.min(now.getDate(), daysInMonth(prevY, prevM));

  const curMap = new Map<string, FinanceTransaction[]>();
  const prevMap = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.exclude_from_totals || tx.is_internal_transfer) continue;
    const isDebit = tx.transaction_type === 'DEBIT' || tx.amount < 0;
    if (!isDebit) continue;
    const absAmt = Math.abs(Number(tx.amount) || 0);
    if (absAmt <= 0) continue;
    const d = parseTxDate(tx);
    if (!d) continue;
    const cat = translateCategoryPtBr(tx.category) || 'Outros';
    if (cat === 'Pagamento de fatura') continue;

    if (d.getFullYear() === curY && d.getMonth() === curM) {
      const bucket = curMap.get(cat) || [];
      bucket.push(tx);
      curMap.set(cat, bucket);
    } else if (d.getFullYear() === prevY && d.getMonth() === prevM && d.getDate() <= compareDay) {
      prevMap.set(cat, (prevMap.get(cat) || 0) + absAmt);
    }
  }

  const results: CategoryComparisonItem[] = [];
  for (const [category, list] of curMap.entries()) {
    const currentTotal = list.reduce((s, t) => s + Math.abs(Number(t.amount) || 0), 0);
    const previousTotal = prevMap.get(category) || 0;
    const unsafe = isTransferOrUnsafeComparisonCategory(category);
    const deltaPct =
      !unsafe && previousTotal > 0
        ? Math.round(((currentTotal - previousTotal) / previousTotal) * 100)
        : null;
    const sorted = [...list].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    results.push({
      category,
      currentTotal,
      previousTotal,
      deltaPct,
      isUnsafeComparison: unsafe,
      count: list.length,
      average: list.length > 0 ? currentTotal / list.length : 0,
      topTransactions: sorted.slice(0, 4),
      transactions: sorted,
    });
  }

  return results.sort((a, b) => b.currentTotal - a.currentTotal);
}

/**
 * Gera alertas proativos para a seção "O Vito reparou".
 */
export function buildVitoProactiveAlerts(params: {
  accounts: FinanceAccount[];
  connections: FinanceConnection[];
  transactions: FinanceTransaction[];
  subscriptions: SubscriptionItem[];
  recurringItems: RecurringBillItem[];
  dismissedIds: string[];
  now?: Date;
}): VitoProactiveAlert[] {
  const now = params.now ?? new Date();
  const dismissed = new Set(params.dismissedIds);
  const alerts: VitoProactiveAlert[] = [];
  const curY = now.getFullYear();
  const curM = now.getMonth();
  const prevY = curM === 0 ? curY - 1 : curY;
  const prevM = curM === 0 ? 11 : curM - 1;
  const curMonthName = MONTHS_SHORT_PT[curM];

  for (const s of params.subscriptions) {
    const name = cleanMerchantName(s.merchant_name || s.name || 'Assinatura');
    const key = normalizeFinText(name);
    if ((s.has_price_increase || s.is_price_increased) && s.previous_amount && s.amount > s.previous_amount) {
      const diff = s.amount - s.previous_amount;
      const id = `up_${key}`;
      if (!dismissed.has(id)) {
        const cat = translateCategoryPtBr(s.category) || 'Assinaturas';
        alerts.push({
          id,
          kind: 'price_increase',
          text: `${name} subiu ${fmtMoneyNum(diff)}`,
          actionLabel: 'Ver',
          target: { type: 'category', category: cat },
        });
      }
    } else if (s.frequency === 'monthly' && s.last_charged_at) {
      const d = new Date(s.last_charged_at);
      if (
        !Number.isNaN(d.getTime()) &&
        d.getFullYear() === prevY &&
        d.getMonth() === prevM &&
        now.getDate() >= d.getDate() + 3
      ) {
        const id = `miss_${key}`;
        if (!dismissed.has(id)) {
          alerts.push({
            id,
            kind: 'missing_charge',
            text: `${name} sem cobrança em ${curMonthName}`,
            actionLabel: 'Conferir',
            target: { type: 'tab', tab: 'cartoes' },
          });
        }
      }
    }
  }

  for (const conn of params.connections) {
    const syncIso = newestConnectionSyncIso(conn);
    const syncDate = syncIso ? new Date(syncIso) : null;
    const daysStale =
      syncDate && !Number.isNaN(syncDate.getTime())
        ? Math.floor((now.getTime() - syncDate.getTime()) / 86400000)
        : 0;
    const isBroken =
      conn.status === 'LOGIN_ERROR' || conn.status === 'OUTDATED' || conn.status === 'WAITING_USER_INPUT';
    if (isBroken || daysStale > 5) {
      const id = `stale_${conn.id}`;
      if (!dismissed.has(id)) {
        const dateStr =
          syncDate && !Number.isNaN(syncDate.getTime())
            ? ` desde ${String(syncDate.getDate()).padStart(2, '0')}/${String(syncDate.getMonth() + 1).padStart(2, '0')}`
            : '';
        alerts.push({
          id,
          kind: 'stale_bank',
          text: `${conn.institution_name || 'Banco'} parado${dateStr}`,
          actionLabel: 'Ver banco',
          target: { type: 'tab', tab: 'bancos' },
        });
      }
    }
  }

  for (const card of params.accounts) {
    if (card.account_type !== 'CREDIT') continue;
    const { isAnomaly } = computeEffectiveCardBill(card, params.transactions, now);
    if (isAnomaly) {
      const id = `inv_${card.id}`;
      if (!dismissed.has(id)) {
        alerts.push({
          id,
          kind: 'invoice_anomaly',
          text: `Fatura ${card.institution_name || card.name} acima da média`,
          actionLabel: 'Conferir',
          target: { type: 'tab', tab: 'cartoes' },
        });
      }
    }
  }

  return alerts;
}

/**
 * Permite buscar lançamentos no extrato digitando o valor (ex.: "225,80", "225.80", "R$ 225,80").
 */
export function matchesMoneySearch(amount: number, query: string): boolean {
  const raw = query.trim().toLowerCase().replace(/r\$\s*/g, '').replace(/\s+/g, '');
  if (!raw || !/\d/.test(raw)) return false;
  const abs = Math.abs(Number(amount) || 0);
  const dot = abs.toFixed(2);
  const comma = dot.replace('.', ',');
  const intPart = String(Math.round(abs));
  if (dot.includes(raw) || comma.includes(raw) || intPart === raw) return true;
  const normalized = raw.replace(/\./g, '').replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isNaN(parsed) && parsed > 0) {
    return Math.abs(abs - parsed) < 0.01;
  }
  return false;
}

export interface YearMonthRef {
  year: number;
  month: number; // 0..11
}

export interface MonthRecapStats {
  year: number;
  month: number;
  isCurrentMonth: boolean;
  monthName: string;
  prevMonthName: string;
  daysInMonth: number;
  monthIncome: number;
  monthExpenses: number;
  leftover: number;
  prevExpenses: number;
  prevLeftover: number;
  deltaLeftover: number | null;
  pacePct: number | null;
  biggestExpense: { name: string; amount: number } | null;
  topCategories: Array<{ category: string; amount: number }>;
  txCount: number;
}

export function shiftYearMonth(ym: YearMonthRef, delta: number): YearMonthRef {
  const total = ym.year * 12 + ym.month + delta;
  const year = Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  return { year, month };
}

const FULL_MONTH_NAMES_PT = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
] as const;

export function computeMonthRecapStats(
  transactions: FinanceTransaction[],
  summary: { month_income?: number; month_expenses?: number; monthly_spend_actual?: number; category_spending?: Array<{ category: string; amount?: number; total_amount?: number }> },
  year: number,
  month: number,
  now = new Date(),
): MonthRecapStats {
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();
  const prev = shiftYearMonth({ year, month }, -1);
  const dim = daysInMonth(year, month);
  const curPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const prevPrefix = `${prev.year}-${String(prev.month + 1).padStart(2, '0')}`;

  let txIn = 0;
  let txOut = 0;
  let pIn = 0;
  let pOut = 0;
  let txCount = 0;
  let biggest: { name: string; amount: number } | null = null;
  const catTotals = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.exclude_from_totals || tx.is_internal_transfer) continue;
    const d = parseTxDate(tx);
    if (!d) continue;
    const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const isDebit = tx.transaction_type === 'DEBIT' || tx.amount < 0;
    const absAmt = Math.abs(Number(tx.amount) || 0);
    if (prefix === curPrefix) {
      txCount += 1;
      if (isDebit) {
        txOut += absAmt;
        const cat = translateCategoryPtBr(tx.category) || 'Outros';
        catTotals.set(cat, (catTotals.get(cat) || 0) + absAmt);
        if (!biggest || absAmt > biggest.amount) {
          biggest = { name: cleanMerchantName(tx.clean_merchant_name || tx.description), amount: absAmt };
        }
      } else {
        txIn += absAmt;
      }
    } else if (prefix === prevPrefix) {
      if (isDebit) pOut += absAmt;
      else pIn += absAmt;
    }
  }

  const monthIncome = isCurrentMonth && (summary.month_income ?? 0) > 0 ? (summary.month_income ?? 0) : txIn;
  const summaryExp = summary.month_expenses ?? summary.monthly_spend_actual ?? 0;
  const monthExpenses = isCurrentMonth && summaryExp > 0 ? summaryExp : txOut;
  const leftover = monthIncome - monthExpenses;
  const prevLeftover = pIn - pOut;
  const deltaLeftover = pOut > 0 ? leftover - prevLeftover : null;
  const pacePct = pOut > 0 ? Math.round(((monthExpenses - pOut) / pOut) * 100) : null;

  const summaryCats = summary.category_spending || [];
  const topCategories =
    isCurrentMonth && summaryCats.length > 0
      ? summaryCats.slice(0, 5).map((c) => ({
          category: c.category,
          amount: Math.max(1, c.amount ?? c.total_amount ?? 0),
        }))
      : Array.from(catTotals.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([category, amount]) => ({ category, amount }));

  return {
    year,
    month,
    isCurrentMonth,
    monthName: FULL_MONTH_NAMES_PT[month],
    prevMonthName: FULL_MONTH_NAMES_PT[prev.month],
    daysInMonth: dim,
    monthIncome,
    monthExpenses,
    leftover,
    prevExpenses: pOut,
    prevLeftover,
    deltaLeftover,
    pacePct,
    biggestExpense: biggest,
    topCategories,
    txCount,
  };
}
