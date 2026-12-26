import { api } from './api';

export type RecurringBillKind = 'card_bill' | 'telecom' | 'utility' | 'subscription' | 'manual';

export interface RecurringBillItem {
  id: string;
  name: string;
  merchant_key: string;
  kind: RecurringBillKind;
  expected_amount_cents: number;
  due_day: number;
  is_variable: boolean;
  source: string;
  status: 'active' | 'suggested' | 'paused' | 'dismissed';
  last_paid_at?: string;
  confidence: number;
}

export interface RecurringBillsResponse {
  items: RecurringBillItem[];
  monthly_total_cents: number;
}

export async function fetchRecurringBills(): Promise<RecurringBillsResponse> {
  return api.get<RecurringBillsResponse>('/api/v1/finance/recurring/');
}

export async function createRecurringBill(payload: {
  name: string;
  kind: RecurringBillKind;
  expected_amount_cents: number;
  due_day: number;
  is_variable: boolean;
}): Promise<RecurringBillItem> {
  return api.request<RecurringBillItem>('/api/v1/finance/recurring/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateRecurringBillStatus(
  id: string,
  status: 'active' | 'paused' | 'dismissed'
): Promise<void> {
  await api.request(`/api/v1/finance/recurring/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
