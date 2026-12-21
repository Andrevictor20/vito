import type { FinanceWebhookConfigResponse } from './financeApi';
import {
  authenticate,
  createPluggyWebhook,
  deletePluggyWebhook,
  listPluggyWebhooks,
  PluggyError,
} from './pluggyService';

export interface PluggyWebhookAutoDeps {
  getWebhookConfig: () => Promise<FinanceWebhookConfigResponse>;
  updateWebhookConfig: (payload: {
    enabled: boolean;
    pluggy_webhook_id?: string;
  }) => Promise<FinanceWebhookConfigResponse>;
  resolveApiKey?: () => Promise<string | null>;
  listWebhooks?: typeof listPluggyWebhooks;
  createWebhook?: typeof createPluggyWebhook;
  deleteWebhook?: typeof deletePluggyWebhook;
}

export interface PluggyWebhookAutoResult {
  status: 'enabled' | 'already_enabled' | 'manual_required' | 'skipped' | 'failed';
  webhookId?: string;
}

async function resolveDefaultApiKey(): Promise<string | null> {
  const { getKeys, restoreBackupKeys } = await import('./byokStore');
  const keys = (await getKeys()) ?? (await restoreBackupKeys());
  if (!keys) return null;
  return authenticate(keys.clientId, keys.clientSecret);
}

async function resolveDeps(overrides?: Partial<PluggyWebhookAutoDeps>): Promise<PluggyWebhookAutoDeps> {
  if (overrides?.getWebhookConfig && overrides?.updateWebhookConfig) {
    return {
      getWebhookConfig: overrides.getWebhookConfig,
      updateWebhookConfig: overrides.updateWebhookConfig,
      resolveApiKey: overrides.resolveApiKey ?? resolveDefaultApiKey,
      createWebhook: overrides.createWebhook ?? createPluggyWebhook,
      listWebhooks: overrides.listWebhooks,
      deleteWebhook: overrides.deleteWebhook ?? deletePluggyWebhook,
    };
  }
  const { api } = await import('../../../services/api');
  return {
    getWebhookConfig: overrides?.getWebhookConfig ?? (() => api.finance.getWebhookConfig()),
    updateWebhookConfig: overrides?.updateWebhookConfig ?? ((payload) => api.finance.updateWebhookConfig(payload)),
    resolveApiKey: overrides?.resolveApiKey ?? resolveDefaultApiKey,
    listWebhooks: overrides?.listWebhooks ?? listPluggyWebhooks,
    createWebhook: overrides?.createWebhook ?? createPluggyWebhook,
    deleteWebhook: overrides?.deleteWebhook ?? deletePluggyWebhook,
  };
}

/**
 * Tenta ativar automaticamente o webhook BYOK na conta Pluggy após uma conexão bancária.
 * - No-op se já estiver ativo.
 * - Não marca como ativo no backend se a Pluggy bloquear a API de webhooks (403).
 * - Best-effort: nunca lança exceção para não interromper o fluxo de conexão.
 */
export async function ensurePluggyWebhookEnabled(options?: {
  apiKey?: string;
  deps?: Partial<PluggyWebhookAutoDeps>;
}): Promise<PluggyWebhookAutoResult> {
  try {
    const deps = await resolveDeps(options?.deps);
    const cfg = await deps.getWebhookConfig();
    if (cfg.enabled) {
      return { status: 'already_enabled', webhookId: cfg.pluggy_webhook_id || '' };
    }

    const apiKey = options?.apiKey || (await deps.resolveApiKey?.()) || '';
    if (!apiKey || !cfg.webhook_url || !cfg.secret) {
      return { status: 'skipped' };
    }

    const listFn = deps.listWebhooks;
    const deleteFn = deps.deleteWebhook ?? deletePluggyWebhook;
    let reusableId = '';
    if (listFn) {
      const existing = await listFn(apiKey);
      const baseUrl = cfg.base_webhook_url || cfg.webhook_url.split('?')[0];
      for (const wh of existing) {
        if (!wh?.id || !wh.url) continue;
        if (wh.url === cfg.webhook_url && !wh.disabledAt && !reusableId) {
          reusableId = wh.id;
        } else if (baseUrl && wh.url.startsWith(baseUrl)) {
          await deleteFn(apiKey, wh.id).catch(() => {});
        }
      }
    }

    if (reusableId) {
      await deps.updateWebhookConfig({
        enabled: true,
        pluggy_webhook_id: reusableId,
      });
      return { status: 'enabled', webhookId: reusableId };
    }

    const createFn = deps.createWebhook ?? createPluggyWebhook;
    const created = await createFn(apiKey, cfg.webhook_url, cfg.secret, 'all');
    if (!created?.id) {
      return { status: 'manual_required' };
    }

    await deps.updateWebhookConfig({
      enabled: true,
      pluggy_webhook_id: created.id,
    });
    return { status: 'enabled', webhookId: created.id };
  } catch (err) {
    if (err instanceof PluggyError && err.kind === 'webhooks_api_disabled') {
      return { status: 'manual_required' };
    }
    return { status: 'failed' };
  }
}
