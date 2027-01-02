import { isGenericPluggyName, normalizeInstitutionName } from '../utils/bankBrands';
import type { FinanceAccount, FinanceConnection, FinanceSyncPayload } from '../types/finance';
import type { PluggyItem } from './pluggyService';

export interface RawRecord {
  [k: string]: unknown;
}

const RECURRING_PATTERNS = [
  /\bnetflix\b/i, /\bspotify\b/i, /\bgoogle\s*(?:one|workspace|storage|play\s*pass)\b/i,
  /\bamazon\s*prime\b/i, /\bprime\s*video\b/i, /\bicloud\b/i, /\bapple\s*(?:one|music|tv\+|arcade)\b/i,
  /\bclaro\s*(?:residencial|internet|movel|tv|flex|controle|pos|fibra)\b/i,
  /\bvivo\s*(?:fibra|controle|pos|easy|total)\b/i,
  /\btim\s*(?:fibra|controle|pos|black|ultrafibra)\b/i,
  /\bdeezer\b/i, /\bhbo\s*max\b/i, /\bdisney\s*\+?/i, /\buber\s*pass\b/i,
  /\byoutube\s*(?:premium|music)\b/i, /\bchatgpt\s*plus\b/i, /\bopenai\b/i,
  /\bgympass\b/i, /\bwellhub\b/i, /\btotalpass\b/i, /\bsmart\s*fit\b/i,
  /\bassinatura\b/i, /\bmensalidade\b/i, /\bstreaming\b/i, /\bsem\s*parar\b/i, /\bveloe\b/i,
  /\bdropbox\b/i, /\bgithub\b/i, /\bnotion\b/i, /\bcursor\b/i,
  /\bglobo\s*play\b/i, /\bpremiere\b/i, /\btelecine\b/i, /\bparamount\s*\+?\b/i,
];

const NON_SUBSCRIPTION_PATTERNS = [
  /\bdrogaria\b/i, /\bfarm[aá]cia\b/i, /\bmercado\b/i, /\bsupermercado\b/i,
  /\bpadaria\b/i, /\brestaurante\b/i, /\blanchonete\b/i, /\bposto\b/i,
  /\bhortifruti\b/i, /\bpizzaria\b/i, /\bbarbearia\b/i, /\bsal[aã]o\b/i,
  /\bcompra\s+no\s+d[eé]bito\b/i, /\buber\s*\*?\s*trip\b/i, /\buberrides\b/i,
];

export function isExplicitSubscription(desc: string, cleanMerchant?: string): boolean {
  const combined = `${desc} ${cleanMerchant || ''}`;
  if (NON_SUBSCRIPTION_PATTERNS.some((p) => p.test(combined))) {
    return false;
  }
  return RECURRING_PATTERNS.some((p) => p.test(desc) || (cleanMerchant ? p.test(cleanMerchant) : false));
}

export const extractPluggyResults = (j: RawRecord | RawRecord[] | null): RawRecord[] => {
  if (Array.isArray(j)) return j;
  const r = j?.results;
  return Array.isArray(r) ? (r as RawRecord[]) : [];
};

export function extractDay(dateStr: unknown): number | undefined {
  if (!dateStr || typeof dateStr !== 'string') return undefined;
  const d = new Date(dateStr);
  const day = d.getUTCDate();
  return isNaN(day) || day < 1 || day > 31 ? undefined : day;
}

export function mapPluggyStatus(rawStatus?: string): FinanceConnection['status'] {
  switch (rawStatus) {
    case 'WAITING_USER_INPUT':
      return 'WAITING_USER_INPUT';
    case 'LOGIN_ERROR':
      return 'LOGIN_ERROR';
    case 'OUTDATED':
      return 'OUTDATED';
    case 'UPDATING':
      return 'UPDATING';
    default:
      return 'UPDATED';
  }
}

const FAIL_EXECUTION_STATUSES = new Set([
  'INVALID_CREDENTIALS',
  'ALREADY_LOGGED_IN',
  'UNEXPECTED_ERROR',
  'USER_AUTHORIZATION_PENDING',
  'USER_AUTHORIZATION_NOT_GRANTED',
  'USER_INPUT_TIMEOUT',
  'USER_INPUT_ERROR',
  'SITE_NOT_AVAILABLE',
  'ACCOUNT_LOCKED',
  'ERROR',
  'LOGIN_IN_PROGRESS_ERROR',
  'CONNECTION_ERROR',
]);

export interface PluggyItemHealth {
  healthy: boolean;
  updating: boolean;
  mappedStatus: FinanceConnection['status'];
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Inspeciona status, executionStatus, error e expiração de consentimento de um Item Pluggy.
 * Fail-closed: item ausente, com falha de login ou erro de execução NUNCA é tratado como conectado.
 */
export function inspectPluggyItemHealth(item: PluggyItem | null | undefined): PluggyItemHealth {
  if (!item) {
    return {
      healthy: false,
      updating: false,
      mappedStatus: 'LOGIN_ERROR',
      errorCode: 'ITEM_UNAVAILABLE',
      errorMessage: 'Não foi possível validar a conexão deste banco no Pluggy Passport.',
    };
  }

  const rawStatus = (item.status || '').toUpperCase();
  const execStatus = (item.executionStatus || '').toUpperCase();
  const errCode = typeof item.error?.code === 'string' ? item.error.code.trim() : '';
  const errMsg = typeof item.error?.message === 'string' ? item.error.message.trim() : '';

  const consentExpired =
    Boolean(item.consentExpiresAt) &&
    !Number.isNaN(Date.parse(String(item.consentExpiresAt))) &&
    Date.parse(String(item.consentExpiresAt)) < Date.now();

  if (
    rawStatus === 'LOGIN_ERROR' ||
    rawStatus === 'WAITING_USER_INPUT' ||
    rawStatus === 'OUTDATED' ||
    FAIL_EXECUTION_STATUSES.has(execStatus) ||
    Boolean(errCode) ||
    Boolean(errMsg) ||
    consentExpired
  ) {
    const mappedStatus: FinanceConnection['status'] =
      rawStatus === 'WAITING_USER_INPUT' || execStatus.includes('USER_INPUT') || execStatus.includes('AUTHORIZATION')
        ? 'WAITING_USER_INPUT'
        : rawStatus === 'OUTDATED' || consentExpired
          ? 'OUTDATED'
          : 'LOGIN_ERROR';

    const fallbackMsg = consentExpired
      ? 'O consentimento Open Finance expirou. Renove a autorização deste banco no Pluggy Passport.'
      : mappedStatus === 'WAITING_USER_INPUT'
        ? 'Este banco aguarda confirmação adicional ou autorização no Pluggy Passport.'
        : 'O login deste banco falhou no Pluggy Passport. Refaça a conexão lá e sincronize novamente.';

    return {
      healthy: false,
      updating: false,
      mappedStatus,
      errorCode: errCode || execStatus || mappedStatus,
      errorMessage: errMsg || fallbackMsg,
    };
  }

  const mappedStatus = mapPluggyStatus(rawStatus || undefined);
  return {
    healthy: true,
    updating: mappedStatus === 'UPDATING',
    mappedStatus,
  };
}

export function mapPluggyAccount(
  a: RawRecord,
  instFallback: string,
  latestBill?: RawRecord,
): NonNullable<FinanceSyncPayload['accounts']>[number] {
  const accType = a.type === 'CREDIT' ? ('CREDIT' as const) : ('BANK' as const);
  const creditData = (a.creditData || {}) as Record<string, unknown>;
  const creditLimit = typeof creditData.creditLimit === 'number' ? creditData.creditLimit : undefined;
  const availableCreditLimit =
    typeof creditData.availableCreditLimit === 'number' ? creditData.availableCreditLimit : undefined;
  let closingDay = extractDay(creditData.balanceCloseDate);
  let dueDay = extractDay(creditData.balanceDueDate);
  let minimumPayment = typeof creditData.minimumPayment === 'number' ? creditData.minimumPayment : undefined;

  if (latestBill) {
    if (!dueDay) dueDay = extractDay(latestBill.dueDate);
    if (!closingDay) closingDay = extractDay(latestBill.billClosingDate);
    if (typeof latestBill.minimumPaymentAmount === 'number' && !minimumPayment) {
      minimumPayment = latestBill.minimumPaymentAmount;
    }
  }

  const rawConnector = String(instFallback || '').trim();
  const isGenericConnector = isGenericPluggyName(rawConnector);
  const accMarketing = String(a.marketingName || '').trim();
  const accRawName = String(a.name || '').trim();
  const normalizedFromAcc =
    normalizeInstitutionName(accMarketing) || normalizeInstitutionName(accRawName);
  const normalizedConnector = !isGenericConnector ? normalizeInstitutionName(rawConnector) : '';
  const isKnownFromName = ['Inter', 'Nubank', 'Itaú', 'Bradesco', 'Santander', 'Banco do Brasil', 'Caixa', 'C6 Bank', 'PicPay'].includes(normalizedFromAcc);
  const derivedInst = normalizedConnector
    || (accMarketing && !isGenericPluggyName(accMarketing) && accMarketing.toLowerCase() !== accRawName.toLowerCase()
      ? normalizeInstitutionName(accMarketing)
      : isKnownFromName
        ? normalizedFromAcc
        : '');

  return {
    pluggy_account_id: String(a.id),
    institution_name: derivedInst || rawConnector || accMarketing || accRawName,
    account_type: accType,
    account_subtype: a.subtype as FinanceAccount['account_subtype'],
    name: String(a.name || (accType === 'CREDIT' ? 'Cartão de Crédito' : 'Conta Corrente')),
    balance: Number(a.balance || 0),
    credit_limit: creditLimit,
    available_credit_limit: availableCreditLimit,
    currency_code: String(a.currencyCode || 'BRL'),
    closing_day: closingDay,
    due_day: dueDay,
    minimum_payment: minimumPayment,
  };
}

export function mapPluggyTransaction(
  t: RawRecord,
  pluggyAccountId: string,
  accountType: FinanceAccount['account_type'] | undefined,
  occurredAtStr: string,
): NonNullable<FinanceSyncPayload['transactions']>[number] {
  const rawAmount = Math.abs(Number(t.amount || 0));
  const isDebit = t.type === 'DEBIT' || Number(t.amount || 0) < 0;
  const amount = isDebit ? -rawAmount : rawAmount;
  const transactionType = isDebit ? ('DEBIT' as const) : ('CREDIT' as const);

  const merchant = t.merchant as { name?: string } | undefined;
  const desc = String(t.description || 'Lançamento');
  const cleanMerchant = merchant?.name || (t.merchantName as string | undefined) || undefined;
  const isRecurring = Boolean(t.isRecurring || isExplicitSubscription(desc, cleanMerchant));

  const cardMeta = (t.creditCardMetadata || {}) as Record<string, unknown>;
  const installment = (t.installment || {}) as Record<string, unknown>;
  const installmentNumber = Number(cardMeta.installmentNumber ?? installment.number ?? 0) || undefined;
  const totalInstallments = Number(cardMeta.totalInstallments ?? installment.total ?? 0) || undefined;
  const mcc = Number(cardMeta.mcc) || undefined;
  const paymentType = (cardMeta.paymentType as string | undefined) || undefined;
  const txStatus = (t.status as string | undefined) || 'POSTED';

  return {
    pluggy_account_id: pluggyAccountId,
    pluggy_transaction_id: String(t.id),
    description: desc,
    clean_merchant_name: cleanMerchant,
    amount,
    transaction_type: transactionType,
    payment_method:
      (t.paymentMethod as string | undefined) || (accountType === 'CREDIT' ? 'CREDIT_CARD' : undefined),
    category: String(t.category || 'Geral'),
    is_recurring: isRecurring,
    occurred_at: occurredAtStr,
    installment_number: installmentNumber,
    total_installments: totalInstallments,
    payment_type: paymentType,
    mcc,
    status: txStatus,
  };
}
