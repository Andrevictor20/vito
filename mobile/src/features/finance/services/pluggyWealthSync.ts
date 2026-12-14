import type { FinanceSyncPayload } from '../types/finance';
import { PluggyError, type PluggyHttpOptions } from './pluggyService';

export async function fetchInvestmentsAndLoans(
  itemId: string,
  institutionName: string,
  fetchJson: (url: string) => Promise<unknown>,
): Promise<{
  investments: NonNullable<FinanceSyncPayload['investments']>;
  loans: NonNullable<FinanceSyncPayload['loans']>;
}> {
  const toArray = (j: unknown): Array<Record<string, unknown>> => {
    if (Array.isArray(j)) return j as Array<Record<string, unknown>>;
    if (j && typeof j === 'object') {
      const r = (j as Record<string, unknown>).results;
      if (Array.isArray(r)) return r as Array<Record<string, unknown>>;
    }
    return [];
  };

  const [invSettled, loanSettled] = await Promise.allSettled([
    fetchJson(`https://api.pluggy.ai/investments?itemId=${encodeURIComponent(itemId)}`),
    fetchJson(`https://api.pluggy.ai/loans?itemId=${encodeURIComponent(itemId)}`),
  ]);

  const investments: NonNullable<FinanceSyncPayload['investments']> =
    invSettled.status === 'fulfilled'
      ? toArray(invSettled.value)
          .map((inv) => ({
            pluggy_investment_id: String(inv.id || ''),
            institution_name: String((inv.institution as { name?: string } | undefined)?.name || institutionName),
            name: String(inv.name || 'Investimento'),
            asset_type: String(inv.type || 'FIXED_INCOME'),
            subtype: typeof inv.subtype === 'string' ? inv.subtype : undefined,
            balance: Number(inv.balance || 0),
            amount_original: typeof inv.amountOriginal === 'number' ? inv.amountOriginal : undefined,
            annual_rate: typeof inv.annualRate === 'number' ? inv.annualRate : undefined,
            liquidity_type: typeof inv.liquidityType === 'string' ? inv.liquidityType : undefined,
            due_date: typeof inv.dueDate === 'string' ? inv.dueDate.slice(0, 10) : undefined,
          }))
          .filter((x) => Boolean(x.pluggy_investment_id))
      : [];

  const loans: NonNullable<FinanceSyncPayload['loans']> =
    loanSettled.status === 'fulfilled'
      ? toArray(loanSettled.value)
          .map((l) => {
            const payments = (l.payments || {}) as Record<string, unknown>;
            return {
              pluggy_loan_id: String(l.id || ''),
              institution_name: String(l.institutionName || institutionName),
              product_name: String(l.productName || 'Empréstimo'),
              outstanding_balance: Number(l.outstandingBalance ?? payments.contractRemainingAmount ?? 0),
              total_amount: typeof l.contractAmount === 'number' ? l.contractAmount : undefined,
              installment_amount: typeof l.installmentAmount === 'number' ? l.installmentAmount : undefined,
              interest_rate: typeof l.interestRate === 'number' ? l.interestRate : undefined,
              due_date: typeof l.dueDate === 'string' ? l.dueDate.slice(0, 10) : undefined,
            };
          })
          .filter((x) => Boolean(x.pluggy_loan_id))
      : [];

  return { investments, loans };
}

export function buildCreatedAtFromIso(lastSyncAt: string | undefined, overlapMs: number): string | undefined {
  const cutoffMs = lastSyncAt ? Date.parse(lastSyncAt) - overlapMs : NaN;
  return !Number.isNaN(cutoffMs) ? new Date(cutoffMs).toISOString() : undefined;
}

export function isBadRequestError(err: unknown): boolean {
  return err instanceof PluggyError && err.status === 400;
}

export type { PluggyHttpOptions };
