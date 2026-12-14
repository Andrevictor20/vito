import type { FinanceWebhookConfigResponse } from './financeApi';
import { authenticate, createPluggyWebhook, PluggyError } from './pluggyService';

export interface PluggyWebhookAutoDeps {
  getWebhookConfig: () => Promise<FinanceWebhookConfigResponse>;
  updateWebhookConfig: (payload: {
    enabled: boolean;
    pluggy_webhook_id?: string;
  }) => Promise<FinanceWebhookConfigResponse>;
  resolveApiKey?: () => Promise<string | null>;
  createWebhook?: typeof createPluggyWebhook;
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
    };
  }
  const { api } = await import('../../../services/api');
  return {
    getWebhookConfig: overrides?.getWebhookConfig ?? (() => api.finance.getWebhookConfig()),
    updateWebhookConfig: overrides?.updateWebhookConfig ?? ((payload) => api.finance.updateWebhookConfig(payload)),
    resolveApiKey: overrides?.resolveApiKey ?? resolveDefaultApiKey,
    createWebhook: overrides?.createWebhook ?? createPluggyWebhook,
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
