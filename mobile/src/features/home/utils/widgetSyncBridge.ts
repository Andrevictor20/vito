import { Platform } from 'react-native';
import type { Event, Todo } from '../../../types';
import { buildWidgetV12Payload, type WidgetV12Payload } from './widgetV12Snapshot';

interface VitoWidgetNativeBridge {
  updateSnapshot?: (headline: string, subtitle: string) => void;
  updateSnapshotJson?: (payload: string) => void;
  updateV12Json?: (payload: string) => void;
  setHideMoney?: (hidden: boolean) => void;
  setAuthSession?: (baseUrl: string, token: string) => void;
  clearOnLogout?: () => void;
}

let cachedHideMoney = false;

function getNativeWidgetModule(): VitoWidgetNativeBridge | null {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as { NativeModules?: { VitoWidgetModule?: VitoWidgetNativeBridge } };
    return rn.NativeModules?.VitoWidgetModule ?? null;
  } catch {
    return null;
  }
}

export function setWidgetHideMoney(hidden: boolean): void {
  cachedHideMoney = hidden;
  getNativeWidgetModule()?.setHideMoney?.(hidden);
}

export function syncWidgetAuthSession(baseUrl: string, token: string): void {
  getNativeWidgetModule()?.setAuthSession?.(baseUrl, token);
}

export function clearWidgetOnLogout(): void {
  cachedHideMoney = false;
  getNativeWidgetModule()?.clearOnLogout?.();
}

export async function syncWidgetV12FromApp(params: {
  events?: Event[];
  todos?: Todo[];
  hideMoney?: boolean;
}): Promise<WidgetV12Payload | null> {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { api } = require('../../../services/api') as typeof import('../../../services/api');
    const token = api.getToken();
    if (!token) {
      clearWidgetOnLogout();
      return null;
    }

    syncWidgetAuthSession(api.getBaseUrl(), token);
    const hideMoney = params.hideMoney ?? cachedHideMoney;

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { fetchRecurringBills } = require('../../../services/recurringBillsApi') as typeof import('../../../services/recurringBillsApi');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { financeV3Api } = require('../../finance/services/financeV3Api') as typeof import('../../finance/services/financeV3Api');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { mergeLimitsIntoSummary } = require('../../finance/components/dashboard/FinancePromptChipsBar') as typeof import('../../finance/components/dashboard/FinancePromptChipsBar');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { normalizeSummary } = require('../../finance/utils/financeHelpers') as typeof import('../../finance/utils/financeHelpers');

    const [
      eventsRes,
      todosRes,
      botsRes,
      sumRes,
      accRes,
      connRes,
      limitsRes,
      billsRes,
      goalsRes,
      bookingsRes,
    ] = await Promise.allSettled([
      params.events ? Promise.resolve(params.events) : api.getEvents(),
      params.todos ? Promise.resolve(params.todos) : api.getTodos(),
      api.listBots(),
      api.finance.getSummary(),
      api.finance.getAccounts(),
      api.finance.getConnections(),
      api.finance.getLimits(),
      fetchRecurringBills(),
      financeV3Api.listGoals(),
      api.getMeetings('open').catch(() => []),
    ]);

    const baseSummary = sumRes.status === 'fulfilled' && sumRes.value ? normalizeSummary(sumRes.value) : null;
    const summary =
      baseSummary && limitsRes.status === 'fulfilled' && Array.isArray(limitsRes.value)
        ? mergeLimitsIntoSummary(baseSummary, limitsRes.value)
        : baseSummary;

    const allFailed =
      botsRes.status === 'rejected' &&
      sumRes.status === 'rejected' &&
      accRes.status === 'rejected';

    const payload = buildWidgetV12Payload({
      loggedIn: true,
      hideMoney,
      events: eventsRes.status === 'fulfilled' ? eventsRes.value : [],
      todos: todosRes.status === 'fulfilled' ? todosRes.value : [],
      bots: botsRes.status === 'fulfilled' ? botsRes.value : [],
      summary,
      accounts: accRes.status === 'fulfilled' ? accRes.value : [],
      connections: connRes.status === 'fulfilled' ? connRes.value : [],
      bills: billsRes.status === 'fulfilled' ? billsRes.value?.items ?? [] : [],
      goals: goalsRes.status === 'fulfilled' ? goalsRes.value?.goals ?? [] : [],
      meetings: bookingsRes.status === 'fulfilled' ? bookingsRes.value : [],
      syncError: allFailed ? 'Sem conexão com o servidor' : undefined,
    });

    getNativeWidgetModule()?.updateV12Json?.(JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}
