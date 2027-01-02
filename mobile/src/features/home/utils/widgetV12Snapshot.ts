import type { FinanceAccount, FinanceConnection, FinancialSummary } from '../../finance/types/finance';
import type { FinanceGoalV3 } from '../../finance/services/financeV3Api';
import type { RecurringBillItem } from '../../../services/recurringBillsApi';
import type { Bot, BotPendingApproval } from '../../routines/types/routines';
import type { Event, MeetingWithDetails, Todo } from '../../../types';

export interface WidgetV12Event {
  id: string;
  title: string;
  startAtIso: string;
  endAtIso?: string;
  isAllDay?: boolean;
  isHoliday?: boolean;
}

export interface WidgetV12WeekDay {
  dayShort: string;
  dayNum: number;
  dateIso: string;
  isToday: boolean;
  hasDot: boolean;
}

export interface WidgetV12Task {
  id: string;
  title: string;
  dueDateIso?: string;
  isOverdue: boolean;
  done: boolean;
}

export interface WidgetV12Bill {
  id: string;
  title: string;
  amount: number;
  dueDateIso: string;
  status: string;
}

export interface WidgetV12Email {
  botId: string;
  confirmationId: string;
  subject: string;
  to: string;
  body: string;
  isFullBody: boolean;
}

export interface WidgetV12Budget {
  category: string;
  spent: number;
  limit: number;
  pct: number;
}

export interface WidgetV12Goal {
  id: string;
  title: string;
  currentCents: number;
  targetCents: number;
  pct: number;
}

export interface WidgetV12RoutineItem {
  id: string;
  title: string;
  subtitle: string;
  tone: 'blue' | 'green' | 'amber';
}

export interface WidgetV12Poll {
  id: string;
  title: string;
  userVoted: boolean;
  options: Array<{ label: string; votes: number; pct: number }>;
}

export interface WidgetV12Payload {
  version: 12;
  loggedIn: boolean;
  hideMoney: boolean;
  updatedAtIso: string;
  syncError?: string;
  nextEvent?: WidgetV12Event;
  upcomingHolidays: Array<{ title: string; dateIso: string }>;
  weekDays: WidgetV12WeekDay[];
  tasks: WidgetV12Task[];
  bills: WidgetV12Bill[];
  emails: WidgetV12Email[];
  finance: {
    hasConnection: boolean;
    freeBalance: number;
    cardLabel?: string;
    cardAmount?: number;
    cardLimitPct?: number;
    cardClosingDay?: number;
    cardDueDay?: number;
    lastSyncAtIso?: string;
    needsReviewBankName?: string;
    budgets: WidgetV12Budget[];
    budgetsTotalSpent: number;
    budgetsTotalLimit: number;
    goals: WidgetV12Goal[];
    nextRenewal?: { title: string; amount: number; dateIso: string };
  };
  routines: {
    doneToday: number;
    totalToday: number;
    nextRoutine?: { title: string; timeLabel: string };
    items: WidgetV12RoutineItem[];
  };
  polls: WidgetV12Poll[];
}

export interface WidgetV12Sources {
  loggedIn: boolean;
  hideMoney?: boolean;
  now?: Date;
  events?: Event[];
  todos?: Todo[];
  bots?: Bot[];
  summary?: Partial<FinancialSummary> | null;
  accounts?: FinanceAccount[];
  connections?: FinanceConnection[];
  bills?: RecurringBillItem[];
  goals?: FinanceGoalV3[];
  meetings?: MeetingWithDetails[];
  syncError?: string;
}

const WEEK_SHORTS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MAX_WIDGET_EMAIL_BODY_CHARS = 220;

function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateSafe(raw?: string | null): Date | null {
  if (!raw) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const d = dateOnly ? new Date(`${raw}T12:00:00`) : new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isEventAllDay(ev: Event): boolean {
  const withFlag = ev as Event & { is_all_day?: boolean; all_day?: boolean };
  if (typeof withFlag.is_all_day === 'boolean') return withFlag.is_all_day;
  if (typeof withFlag.all_day === 'boolean') return withFlag.all_day;
  return /T00:00/.test(ev.start_at) && /T23:5[89]/.test(ev.end_at);
}

function isHolidayEvent(ev: Event): boolean {
  if (ev.source === 'holiday' || ev.category === 'holiday') return true;
  if (isEventAllDay(ev) && /feriado|ano novo|natal|páscoa|pascoa|tiradentes|carnaval|independ[eê]ncia|finados|proclama[cç][aã]o/i.test(ev.title)) {
    return true;
  }
  return false;
}

function nextDueDateIso(dueDay: number, now: Date): string {
  const safeDay = Math.max(1, Math.min(31, Math.round(dueDay || 1)));
  const year = now.getFullYear();
  const month = now.getMonth();
  const candidate = new Date(year, month, safeDay, 12, 0, 0);
  if (candidate.getTime() < new Date(year, month, now.getDate(), 0, 0, 0).getTime()) {
    return localDateKey(new Date(year, month + 1, safeDay, 12, 0, 0));
  }
  return localDateKey(candidate);
}

export function buildWidgetV12Payload(sources: WidgetV12Sources): WidgetV12Payload {
  const now = sources.now ?? new Date();
  const updatedAtIso = now.toISOString();

  if (!sources.loggedIn) {
    return {
      version: 12,
      loggedIn: false,
      hideMoney: Boolean(sources.hideMoney),
      updatedAtIso,
      upcomingHolidays: [],
      weekDays: [],
      tasks: [],
      bills: [],
      emails: [],
      finance: {
        hasConnection: false,
        freeBalance: 0,
        budgets: [],
        budgetsTotalSpent: 0,
        budgetsTotalLimit: 0,
        goals: [],
      },
      routines: { doneToday: 0, totalToday: 0, items: [] },
      polls: [],
    };
  }

  const events = Array.isArray(sources.events) ? sources.events : [];
  const futureEvents = events
    .filter((ev) => {
      const end = parseDateSafe(ev.end_at || ev.start_at);
      return end ? end >= now : false;
    })
    .sort((a, b) => (parseDateSafe(a.start_at)?.getTime() ?? 0) - (parseDateSafe(b.start_at)?.getTime() ?? 0));

  const nonHolidayNext = futureEvents.find((ev) => !isHolidayEvent(ev)) ?? futureEvents[0];
  const nextEvent: WidgetV12Event | undefined = nonHolidayNext
    ? {
        id: nonHolidayNext.id,
        title: nonHolidayNext.title,
        startAtIso: nonHolidayNext.start_at,
        endAtIso: nonHolidayNext.end_at,
        isAllDay: isEventAllDay(nonHolidayNext),
        isHoliday: isHolidayEvent(nonHolidayNext),
      }
    : undefined;

  const upcomingHolidays = futureEvents
    .filter((ev) => isHolidayEvent(ev) || ev.id !== nonHolidayNext?.id)
    .slice(0, 3)
    .map((ev) => ({ title: ev.title, dateIso: ev.start_at }));

  // Faixa da semana (7 dias a partir de hoje no fuso do aparelho)
  const eventDayKeys = new Set<string>();
  for (const ev of events) {
    const d = parseDateSafe(ev.start_at);
    if (d) eventDayKeys.add(localDateKey(d));
  }
  const weekDays: WidgetV12WeekDay[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const key = localDateKey(d);
    weekDays.push({
      dayShort: WEEK_SHORTS[d.getDay()],
      dayNum: d.getDate(),
      dateIso: key,
      isToday: offset === 0,
      hasDot: eventDayKeys.has(key),
    });
  }

  // Boletos pendentes (fonte real: recurringBillsApi)
  const rawBills = Array.isArray(sources.bills) ? sources.bills : [];
  const pendingBills: WidgetV12Bill[] = rawBills
    .filter((b) => b.status === 'active' && b.kind !== 'subscription')
    .map((b) => ({
      id: b.id,
      title: b.name || 'Conta a pagar',
      amount: Number(b.expected_amount_cents || 0) / 100,
      dueDateIso: nextDueDateIso(b.due_day, now),
      status: b.status,
    }))
    .sort((a, b) => (parseDateSafe(a.dueDateIso)?.getTime() ?? 0) - (parseDateSafe(b.dueDateIso)?.getTime() ?? 0))
    .slice(0, 3);

  const billTitlesNorm = new Set(pendingBills.map((b) => b.title.trim().toLowerCase()));

  // Tarefas (exclui boletos que já aparecem como decisão!)
  const rawTodos = Array.isArray(sources.todos) ? sources.todos : [];
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const tasks: WidgetV12Task[] = rawTodos
    .filter((t) => t.status !== 'completed')
    .filter((t) => {
      const titleLower = (t.title || '').trim().toLowerCase();
      if (billTitlesNorm.has(titleLower)) return false;
      for (const bt of billTitlesNorm) {
        if (bt && bt.length >= 4 && (titleLower.includes(bt) || bt.includes(titleLower))) return false;
      }
      return true;
    })
    .map((t) => {
      const due = parseDateSafe(t.due_date);
      const isOverdue = Boolean(due && due.getTime() < todayStart);
      return {
        id: t.id,
        title: t.title,
        dueDateIso: t.due_date,
        isOverdue,
        done: false,
      };
    })
    .sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue))
    .slice(0, 5);

  // E-mails pendentes / aprovações (de bots[].pending)
  const bots = Array.isArray(sources.bots) ? sources.bots : [];
  const emails: WidgetV12Email[] = [];
  for (const bot of bots) {
    for (const rawPending of bot.pending ?? []) {
      const p = rawPending as BotPendingApproval & { payload?: Record<string, unknown>; action?: string };
      const payload = (p.payload ?? {}) as Record<string, unknown>;
      const isEmailLike =
        /gmail|mail|email/i.test(`${p.app_key ?? ''} ${p.action_key ?? ''} ${p.action ?? ''} ${p.title ?? ''}`) ||
        typeof payload.to === 'string' ||
        typeof payload.subject === 'string';
      if (!isEmailLike) continue;
      const body = String(payload.body ?? payload.text ?? p.summary ?? '').trim();
      const subject = String(payload.subject ?? p.title ?? 'E-mail pendente').trim();
      const to = String(payload.to ?? payload.recipient ?? '').trim();
      const isFullBody = body.length > 0 && body.length <= MAX_WIDGET_EMAIL_BODY_CHARS;
      emails.push({
        botId: bot.id,
        confirmationId: p.confirmation_id,
        subject,
        to,
        body,
        isFullBody,
      });
    }
  }

  // Finanças (somente leitura Pluggy)
  const accounts = Array.isArray(sources.accounts) ? sources.accounts : [];
  const connections = Array.isArray(sources.connections) ? sources.connections : [];
  const summary = sources.summary ?? null;
  const hasConnection = connections.length > 0 || accounts.length > 0 || Boolean(summary && (summary.connected_institutions_count ?? 0) > 0);

  const bankTotal = accounts.filter((a) => a.account_type !== 'CREDIT').reduce((s, a) => s + (a.balance || 0), 0);
  const billsTotal = accounts.filter((a) => a.account_type === 'CREDIT').reduce((s, a) => s + Math.abs(a.balance || 0), 0);
  const freeBalance =
    accounts.length > 0
      ? bankTotal - billsTotal
      : (summary?.safe_to_spend_total ?? summary?.total_balance ?? 0);

  const primaryCredit =
    accounts.find((a) => a.account_type === 'CREDIT' && Math.abs(a.balance || 0) > 0) ||
    accounts.find((a) => a.account_type === 'CREDIT');
  const cardAmount = primaryCredit ? Math.abs(primaryCredit.balance || 0) : (summary?.open_credit_card_bills ?? undefined);
  const cardLimit = primaryCredit?.credit_limit;
  const cardLimitPct =
    cardAmount !== undefined && cardLimit && cardLimit > 0
      ? Math.max(0, Math.min(100, Math.round((cardAmount / cardLimit) * 100)))
      : undefined;

  const latestSyncMs = [...connections.map((c) => c.last_sync_at || c.pluggy_last_updated_at), ...accounts.map((a) => a.updated_at)]
    .map((iso) => (iso ? Date.parse(iso) : NaN))
    .filter((ms) => !Number.isNaN(ms))
    .sort((a, b) => b - a)[0];
  const lastSyncAtIso = latestSyncMs ? new Date(latestSyncMs).toISOString() : undefined;

  const needsReviewConn = connections.find((c) => c.status !== 'UPDATED' && c.status !== 'UPDATING');

  const rawBudgets = Array.isArray(summary?.budgets) ? summary.budgets : [];
  const budgets: WidgetV12Budget[] = rawBudgets
    .filter((b) => (b.effective_limit ?? b.target_amount ?? 0) > 0)
    .map((b) => {
      const limit = b.effective_limit ?? b.target_amount ?? 0;
      const spent = b.used_amount ?? 0;
      const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
      return {
        category: b.title || 'Orçamento',
        spent,
        limit,
        pct,
      };
    })
    .sort((a, b) => b.pct - a.pct);

  const budgetsTotalSpent = budgets.reduce((s, b) => s + b.spent, 0);
  const budgetsTotalLimit = budgets.reduce((s, b) => s + b.limit, 0);

  const rawGoals = Array.isArray(sources.goals) ? sources.goals : [];
  const goals: WidgetV12Goal[] = rawGoals
    .filter((g) => (g.target_cents ?? 0) > 0)
    .slice(0, 3)
    .map((g) => {
      const pct = g.target_cents > 0 ? Math.max(0, Math.min(100, Math.round((g.current_cents / g.target_cents) * 100))) : 0;
      return {
        id: g.id,
        title: g.title,
        currentCents: g.current_cents,
        targetCents: g.target_cents,
        pct,
      };
    });

  const subscriptionItem = rawBills
    .filter((b) => b.status === 'active' && b.kind === 'subscription')
    .map((b) => ({
      title: b.name,
      amount: Number(b.expected_amount_cents || 0) / 100,
      dateIso: nextDueDateIso(b.due_day, now),
    }))
    .sort((a, b) => (parseDateSafe(a.dateIso)?.getTime() ?? 0) - (parseDateSafe(b.dateIso)?.getTime() ?? 0))[0];

  // Rotinas do dia
  const activeBots = bots.filter((b) => b.status === 'active');
  const habits = activeBots.filter((b) => b.archetype === 'habit' || (b.habit_target_today ?? 0) > 0);
  const routineSource = habits.length > 0 ? habits : activeBots;
  const doneToday = routineSource.filter((b) => {
    if ((b.habit_target_today ?? 0) > 0) return (b.habit_done_today ?? 0) >= (b.habit_target_today ?? 1);
    return Boolean(b.last_run_at && localDateKey(new Date(b.last_run_at)) === localDateKey(now));
  }).length;
  const totalToday = routineSource.length;
  const getBotScheduleLabel = (b: Bot): string =>
    b.triggers?.find((t) => t.kind === 'schedule')?.label ?? b.triggers?.[0]?.label ?? '';
  const nextBot = activeBots.find((b) => Boolean(getBotScheduleLabel(b)));
  const routineItems: WidgetV12RoutineItem[] = activeBots.slice(0, 4).map((b) => {
    const isHabit = (b.habit_target_today ?? 0) > 0;
    const schedLabel = getBotScheduleLabel(b);
    const subtitle = isHabit
      ? `${b.habit_done_today ?? 0} de ${b.habit_target_today} ${b.habit_unit || 'hoje'}`
      : schedLabel
        ? schedLabel
        : 'Ativa';
    const tone: WidgetV12RoutineItem['tone'] = isHabit
      ? 'blue'
      : b.status === 'active'
        ? 'green'
        : 'amber';
    return { id: b.id, title: b.title, subtitle, tone };
  });

  // Votações de horário (Meetings)
  const meetings = Array.isArray(sources.meetings) ? sources.meetings : [];
  const polls: WidgetV12Poll[] = [];
  for (const mt of meetings) {
    if (mt.status !== 'open' || (mt.slots?.length ?? 0) === 0) continue;
    const slots = mt.slots ?? [];
    const totalVotes = slots.reduce((s, sl) => s + (sl.votes_count || 0), 0);
    const userVoted = Boolean(mt.participants && mt.participants.some((pt) => (pt.voted_slot_ids?.length ?? 0) > 0));
    polls.push({
      id: mt.id,
      title: mt.title || 'Votação de horário',
      userVoted,
      options: slots.slice(0, 3).map((sl) => {
        const d = parseDateSafe(sl.start_at);
        const label = d
          ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
          : 'Horário';
        return {
          label,
          votes: sl.votes_count || 0,
          pct: totalVotes > 0 ? Math.round(((sl.votes_count || 0) / totalVotes) * 100) : 0,
        };
      }),
    });
  }

  return {
    version: 12,
    loggedIn: true,
    hideMoney: Boolean(sources.hideMoney),
    updatedAtIso,
    syncError: sources.syncError,
    nextEvent,
    upcomingHolidays,
    weekDays,
    tasks,
    bills: pendingBills,
    emails,
    finance: {
      hasConnection,
      freeBalance,
      cardLabel: primaryCredit?.name,
      cardAmount,
      cardLimitPct,
      cardClosingDay: primaryCredit?.closing_day,
      cardDueDay: primaryCredit?.due_day,
      lastSyncAtIso,
      needsReviewBankName: needsReviewConn?.institution_name,
      budgets: budgets.slice(0, 5),
      budgetsTotalSpent,
      budgetsTotalLimit,
      goals,
      nextRenewal: subscriptionItem
        ? {
            title: subscriptionItem.title,
            amount: subscriptionItem.amount,
            dateIso: subscriptionItem.dateIso,
          }
        : undefined,
    },
    routines: {
      doneToday,
      totalToday,
      nextRoutine: nextBot ? { title: nextBot.title, timeLabel: getBotScheduleLabel(nextBot) } : undefined,
      items: routineItems,
    },
    polls,
  };
}
