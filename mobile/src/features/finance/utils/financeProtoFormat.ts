import type { FinanceAccount, FinanceConnection, FinanceTransaction } from '../types/finance';

export const MONTHS_FULL_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
] as const;

export const MONTHS_SHORT_PT = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
] as const;

const SHORT_CATEGORY_MAP: Record<string, string> = {
  'Internet e celular': 'Internet/celular',
  'Pagamento de fatura': 'Fatura',
  'Transferências': 'Transferência',
  'Alimentação': 'Alimentação',
  'Assinaturas': 'Assinaturas',
  'Transporte': 'Transporte',
  'Mercado': 'Mercado',
  'Salário': 'Salário',
  'Lazer': 'Lazer',
  'Saúde': 'Saúde',
  'Outros': 'Outros',
};

export function fmtMoneyNum(value: number, hidden = false): string {
  if (hidden) return 'R$ ••••';
  return (value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtMoneyInt(value: number, hidden = false): string {
  if (hidden) return 'R$ ••••';
  const rounded = Math.round(value || 0);
  const abs = Math.abs(rounded).toLocaleString('pt-BR');
  return rounded < 0 ? `−R$ ${abs}` : `R$ ${abs}`;
}

export function fmtSignedMoney(value: number, hidden = false, integerOnly = false): string {
  if (hidden) return 'R$ ••••';
  const prefix = value < 0 ? '−' : '+';
  const abs = Math.abs(value || 0);
  return prefix + (integerOnly ? fmtMoneyInt(abs, false) : fmtMoneyNum(abs, false));
}

export function normalizeFinText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function shortCategoryPt(category: string): string {
  return SHORT_CATEGORY_MAP[category] || category || 'Outros';
}

export function getCardLast4(account: Pick<FinanceAccount, 'id' | 'pluggy_account_id'>): string {
  const digits = (account.pluggy_account_id || account.id || '').replace(/\D/g, '');
  if (digits.length >= 4) return digits.slice(-4);
  return (account.id || '0000').slice(-4).padStart(4, '0');
}

export function shortAccountLabel(account: FinanceAccount | undefined): string {
  if (!account) return 'Conta';
  if (account.account_type === 'CREDIT') {
    return `Cartão ${getCardLast4(account)}`;
  }
  const inst = (account.institution_name || '').trim();
  if (inst) return inst;
  return account.name || 'Conta';
}

export function fullAccountLabel(account: FinanceAccount | undefined): string {
  if (!account) return 'Conta conectada';
  if (account.account_type === 'CREDIT') {
    return `${account.institution_name || account.name || 'Cartão'} · •••• ${getCardLast4(account)}`;
  }
  return `${account.institution_name || account.name} · conta`;
}

export function parseTxDate(tx: Pick<FinanceTransaction, 'occurred_at'> & { date?: string; posted_at?: string }): Date | null {
  const raw = tx.occurred_at || tx.posted_at || tx.date;
  if (!raw) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const parsed = dateOnly ? new Date(`${raw}T12:00:00`) : new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatRelativeSync(isoOrText?: string | null): string {
  if (!isoOrText) return 'agora';
  const ts = Date.parse(isoOrText);
  if (Number.isNaN(ts)) return 'recente';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'agora';
  if (diffMin === 1) return 'há 1 min';
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH === 1) return 'há 1 hora';
  if (diffH < 24) return `há ${diffH} horas`;
  return 'ontem';
}

export function newestConnectionSyncIso(
  conn: Pick<FinanceConnection, 'last_sync_at' | 'last_bank_refresh_at' | 'pluggy_last_updated_at'>,
): string | undefined {
  const candidates = [conn.last_sync_at, conn.last_bank_refresh_at, conn.pluggy_last_updated_at]
    .filter((v): v is string => Boolean(v))
    .map((v) => Date.parse(v))
    .filter((ms) => !Number.isNaN(ms));
  if (candidates.length === 0) return undefined;
  return new Date(Math.max(...candidates)).toISOString();
}

export function latestSyncLabel(connections: FinanceConnection[], accounts: FinanceAccount[]): string {
  const timestamps: number[] = [];
  for (const conn of connections) {
    const raw = newestConnectionSyncIso(conn);
    if (raw) {
      const parsed = Date.parse(raw);
      if (!Number.isNaN(parsed)) timestamps.push(parsed);
    }
  }
  for (const acc of accounts) {
    if (acc.updated_at) {
      const parsed = Date.parse(acc.updated_at);
      if (!Number.isNaN(parsed)) timestamps.push(parsed);
    }
  }
  if (timestamps.length === 0) return 'sincronizado recentemente';
  const newest = Math.max(...timestamps);
  return formatRelativeSync(new Date(newest).toISOString());
}

export function goalArrivalEstimate(
  current: number,
  target: number,
  monthlyContribution: number,
): { months: number; label: string } {
  if (current >= target && target > 0) {
    return { months: 0, label: 'meta atingida' };
  }
  if (monthlyContribution <= 0) {
    return { months: Number.POSITIVE_INFINITY, label: 'sem aporte mensal' };
  }
  const months = Math.max(1, Math.ceil((target - current) / monthlyContribution));
  const now = new Date();
  const totalMonths = now.getFullYear() * 12 + now.getMonth() + months;
  const year = Math.floor(totalMonths / 12);
  const monthIdx = totalMonths % 12;
  return { months, label: `${MONTHS_SHORT_PT[monthIdx]}/${year}` };
}

export function formatPctWidth(pct: number): `${number}%` {
  const clamped = Math.min(100, Math.max(0, Math.round(pct || 0)));
  return `${clamped}%`;
}

export function formatDayGroupLabel(date: Date): string {
  const today = new Date();
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const d0 = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((t0 - d0) / 86400000);
  const shortDate = `${date.getDate()} de ${MONTHS_SHORT_PT[date.getMonth()]}`;
  if (diffDays === 0) return `Hoje · ${shortDate}`;
  if (diffDays === 1) return `Ontem · ${shortDate}`;
  return shortDate;
}
