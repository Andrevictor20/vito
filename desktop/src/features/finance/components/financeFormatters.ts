import type { DesktopFinanceLimitRule } from '@/services/api/finance/financeApi';

export const SCOPE_LABELS: Record<string, string> = {
  ALL: 'Todos',
  CARD: 'Cartão',
  CATEGORY: 'Categoria',
  SUBSCRIPTIONS: 'Assinaturas',
  MERCHANT: 'Estabelecimento',
  GLOBAL_MONTHLY: 'Total mensal',
  SAVINGS_GOAL: 'Meta de economia',
};

export const STATUS_LABELS: Record<string, string> = {
  EXCEEDED: 'Excedido',
  WARNING: 'Atenção',
  PACE_RISK: 'Ritmo alto',
  OK: 'Dentro do limite',
  PAID: 'Pago',
  PENDING: 'Pendente',
  OVERDUE: 'Vencido',
  OPEN: 'Em aberto',
  SCHEDULED: 'Agendado',
  CANCELLED: 'Cancelado',
  CANCELED: 'Cancelado',
  UNPAID: 'Não pago',
};

export const VERDICT_LABELS: Record<string, string> = {
  SAFE: 'Seguro',
  BUY: 'Seguro',
  OK: 'Seguro',
  CAUTION: 'Atenção',
  WAIT: 'Atenção',
  AVOID: 'Evitar',
  NO: 'Evitar',
};

export const CATEGORY_LABELS: Record<string, string> = {
  Food: 'Alimentação',
  'Food & Drink': 'Alimentação',
  Groceries: 'Mercado',
  Restaurants: 'Restaurantes',
  Delivery: 'Delivery',
  Transport: 'Transporte',
  Transportation: 'Transporte',
  Fuel: 'Combustível',
  Shopping: 'Compras',
  Health: 'Saúde',
  Healthcare: 'Saúde',
  Pharmacy: 'Farmácia',
  Subscriptions: 'Assinaturas',
  Subscription: 'Assinaturas',
  Salary: 'Salário',
  Income: 'Receita',
  Services: 'Serviços',
  Leisure: 'Lazer',
  Entertainment: 'Lazer',
  Education: 'Educação',
  Housing: 'Moradia',
  Rent: 'Aluguel',
  Bills: 'Contas',
  Utilities: 'Contas',
  Investments: 'Investimentos',
  Investment: 'Investimentos',
  Transfer: 'Transferência',
  Transfers: 'Transferência',
  Travel: 'Viagem',
  Other: 'Outros',
  Others: 'Outros',
  Uncategorized: 'Sem categoria',
  Fees: 'Tarifas',
  Taxes: 'Impostos',
};

export function translateScope(scope?: string): string {
  if (!scope) return 'Geral';
  return SCOPE_LABELS[scope.toUpperCase()] ?? scope;
}

export function translateStatus(status?: string): string {
  if (!status) return 'Pendente';
  return STATUS_LABELS[status.toUpperCase()] ?? status;
}

export function translateVerdict(verdict?: string): string {
  if (!verdict) return 'Indefinido';
  return VERDICT_LABELS[verdict.toUpperCase()] ?? verdict;
}

export function translateCategory(category?: string): string {
  if (!category) return 'Sem categoria';
  const direct = CATEGORY_LABELS[category];
  if (direct) return direct;
  const lower = category.toLowerCase();
  const match = Object.entries(CATEGORY_LABELS).find(([k]) => k.toLowerCase() === lower);
  return match ? match[1] : category;
}

export function formatDatePtBR(iso?: string): string {
  if (!iso) return '—';
  const datePart = iso.slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const KNOWN_BANKS = [
  'Nubank',
  'Itaú',
  'Itau',
  'Bradesco',
  'Santander',
  'Banco do Brasil',
  'Caixa',
  'Inter',
  'C6',
  'BTG',
  'XP',
  'Sicredi',
  'Sicoob',
  'PicPay',
  'Mercado Pago',
  'PagBank',
  'Neon',
  'Original',
  'Pan',
  'Safra',
];

export function formatCardBankName(rule: DesktopFinanceLimitRule, index = 0): {
  bankName: string;
  cardLabel: string;
  accountHint: string;
} {
  const title = rule.title?.trim() || 'Cartão';
  const accountId = rule.account_id?.trim() || '';
  const combined = `${title} ${accountId}`.toLowerCase();

  const foundBank = KNOWN_BANKS.find((b) => combined.includes(b.toLowerCase()));
  const bankName = foundBank
    ? foundBank === 'Itau'
      ? 'Itaú'
      : foundBank
    : accountId
      ? `Instituição ···${accountId.slice(-4)}`
      : `Instituição ${index + 1}`;

  const lastDigitsMatch = accountId.match(/(\d{4})$/) || title.match(/(\d{4})/);
  const accountHint = lastDigitsMatch ? `Final ${lastDigitsMatch[1]}` : 'Cartão vinculado';

  return {
    bankName,
    cardLabel: title,
    accountHint,
  };
}

export function getStatusBarClass(statusLabel?: string): string {
  const s = (statusLabel ?? '').toUpperCase();
  if (s === 'EXCEEDED' || s === 'OVERDUE') return 'bg-[var(--coral)]';
  if (s === 'WARNING' || s === 'PACE_RISK') return 'bg-[var(--fin)]';
  return 'bg-[var(--emerald)]';
}

export function getStatusTextClass(statusLabel?: string): string {
  const s = (statusLabel ?? '').toUpperCase();
  if (s === 'EXCEEDED' || s === 'OVERDUE') return 'text-[var(--coral-fg)] dark:text-[var(--coral)]';
  if (s === 'WARNING' || s === 'PACE_RISK') return 'text-[var(--fin)]';
  return 'text-[var(--emerald-fg)] dark:text-[var(--emerald)]';
}

export function getVerdictBadgeClass(verdict?: string): string {
  const v = (verdict ?? '').toUpperCase();
  if (v === 'SAFE' || v === 'BUY' || v === 'OK') {
    return 'bg-[var(--emerald)]/15 text-[var(--emerald-fg)] dark:text-[var(--emerald)] border-[var(--emerald)]/30';
  }
  if (v === 'AVOID' || v === 'NO') {
    return 'bg-[var(--coral)]/15 text-[var(--coral-fg)] dark:text-[var(--coral)] border-[var(--coral)]/30';
  }
  return 'bg-[var(--fin-bg)] text-[var(--fin)] border-[var(--fin)]/30';
}
