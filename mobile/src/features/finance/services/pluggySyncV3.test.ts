import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { syncPluggyItem } from './pluggySync';
import {
  createPluggyWebhook,
  deletePluggyWebhook,
  listPluggyWebhooks,
  PluggyError,
} from './pluggyService';
import { ensurePluggyWebhookEnabled } from './pluggyWebhookAuto';

type FetchCall = { url: string; init?: RequestInit };

describe('SyncEngine v3 (Onda 0)', () => {
  it('envia body {} no PATCH /items/{id}, faz fetch completo em force_bank e repassa pluggy_last_updated_at', async () => {
    const calls: FetchCall[] = [];
    let capturedSyncPayload: Record<string, unknown> = {};

    const fakeFetch = (async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url.endsWith('/items/item-1') && init?.method === 'PATCH') {
          return { ok: true, status: 200, json: async () => ({ id: 'item-1', status: 'UPDATING' }) } as Response;
        }
        if (url.endsWith('/items/item-1')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 'item-1',
              status: 'UPDATED',
              executionStatus: 'SUCCESS',
              lastUpdatedAt: '2026-12-13T20:00:00.000Z',
              nextAutoSyncAt: '2026-12-14T08:00:00.000Z',
              connector: { id: 212, name: 'Nubank' },
            }),
          } as Response;
        }
        if (url.includes('/accounts?itemId=item-1')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [{ id: 'acc-1', type: 'BANK', name: 'Conta', balance: 500, currencyCode: 'BRL' }],
            }),
          } as Response;
        }
        if (url.includes('/v2/transactions')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  id: 'tx-1',
                  amount: -42.5,
                  type: 'DEBIT',
                  description: 'Padaria',
                  date: '2026-12-13T18:00:00.000Z',
                  status: 'PENDING',
                },
              ],
            }),
          } as Response;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as Response;
      }) as unknown as typeof fetch;

      const res = await syncPluggyItem('api-k', 'item-1', undefined, {
        mode: 'force_bank',
        lastSyncAt: '2026-12-12T10:00:00.000Z',
        onSyncCompleteCallback: async (payload) => {
          capturedSyncPayload = payload as Record<string, unknown>;
          return { processed_accounts: 1, processed_transactions: 1 };
        },
        httpOptions: { fetchImpl: fakeFetch, maxRetries: 0, sleepImpl: async () => {} },
      });

      assert.equal(res.status, 'UPDATED');
      assert.equal(res.pluggyLastUpdatedAt, '2026-12-13T20:00:00.000Z');
      const patchCall = calls.find((c) => c.init?.method === 'PATCH');
      assert.ok(patchCall);
      assert.equal(patchCall?.init?.body, '{}');
      const txCall = calls.find((c) => c.url.includes('/v2/transactions'));
      assert.ok(txCall);
      assert.equal(txCall?.url.includes('createdAtFrom='), false);
      assert.equal(capturedSyncPayload.pluggy_last_updated_at, '2026-12-13T20:00:00.000Z');
      assert.equal(capturedSyncPayload.next_auto_sync_at, '2026-12-14T08:00:00.000Z');
  });

  it('tolera 409 Conflict (cooldown 1h) e ainda lê dados atuais da Pluggy', async () => {
      const fakeFetch = (async (url: string, init?: RequestInit) => {
        if (url.endsWith('/items/item-409') && init?.method === 'PATCH') {
          return {
            ok: false,
            status: 409,
            json: async () => ({ codeDescription: 'CLIENT_IS_UPDATING_BEFORE_ALLOWED_FREQUENCY' }),
          } as Response;
        }
        if (url.endsWith('/items/item-409')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'item-409', status: 'UPDATED', connector: { id: 201, name: 'Itaú' } }),
          } as Response;
        }
        if (url.includes('/accounts')) {
          return { ok: true, status: 200, json: async () => ({ results: [{ id: 'a1', type: 'BANK', name: 'CC', balance: 100 }] }) } as Response;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as Response;
      }) as unknown as typeof fetch;

      const res = await syncPluggyItem('api-k', 'item-409', undefined, {
        mode: 'force_bank',
        onSyncCompleteCallback: async () => ({ processed_accounts: 1, processed_transactions: 0 }),
        httpOptions: { fetchImpl: fakeFetch, maxRetries: 0, sleepImpl: async () => {} },
      });

      assert.equal(res.status, 'UPDATED');
      assert.equal(res.cooldownBlocked, true);
      assert.equal(res.accountsCount, 1);
  });

  it('cria webhook BYOK direto na Pluggy (POST /webhooks) com header X-Pluggy-Webhook-Secret', async () => {
    let capturedMethod = '';
    let capturedBody = '';
    let capturedUrl = '';
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedMethod = init?.method ?? '';
      capturedBody = String(init?.body ?? '');
      return {
        ok: true,
        status: 201,
        json: async () => ({
          id: 'wh-123',
          event: 'all',
          url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=abc',
        }),
      } as Response;
    }) as unknown as typeof fetch;

    const created = await createPluggyWebhook(
      'api-k',
      'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=abc',
      'abc',
      'all',
      fakeFetch,
    );

    assert.equal(created.id, 'wh-123');
    assert.equal(capturedMethod, 'POST');
    assert.ok(capturedUrl.endsWith('/webhooks'));
    const parsed = JSON.parse(capturedBody) as { event: string; url: string; headers: Record<string, string> };
    assert.equal(parsed.event, 'all');
    assert.equal(parsed.headers['X-Pluggy-Webhook-Secret'], 'abc');
  });

  it('mapeia 403 em POST /webhooks para webhooks_api_disabled e tolera 404/403 no delete', async () => {
    const blockedFetch = (async () => ({
      ok: false,
      status: 403,
      json: async () => ({ codeDescription: 'WEBHOOKS_API_FEATURE_NOT_ENABLED' }),
    }) as Response) as unknown as typeof fetch;

    await assert.rejects(
      () => createPluggyWebhook('api-k', 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=abc', 'abc', 'all', blockedFetch),
      (err: unknown) => err instanceof PluggyError && err.kind === 'webhooks_api_disabled',
    );

    const notFoundFetch = (async () => ({ ok: false, status: 404, json: async () => ({}) }) as Response) as unknown as typeof fetch;
    await deletePluggyWebhook('api-k', 'wh-missing', notFoundFetch);
  });

  it('auto-ativa webhook BYOK após conexão quando desativado e API da Pluggy permite', async () => {
    let createdArgs: { apiKey: string; url: string; secret: string; event: string } | null = null;
    let updatedPayload: { enabled: boolean; pluggy_webhook_id?: string } | null = null;

    const result = await ensurePluggyWebhookEnabled({
      apiKey: 'api-fresh',
      deps: {
        getWebhookConfig: async () => ({
          enabled: false,
          webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-1',
          base_webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy',
          secret: 'sec-1',
          secret_required: true,
          header_name: 'X-Pluggy-Webhook-Secret',
          pluggy_webhook_id: '',
          recommended_events: ['item/updated'],
        }),
        createWebhook: async (apiKey, url, secret, event = 'all') => {
          createdArgs = { apiKey, url, secret, event };
          return { id: 'wh-auto-1', event, url };
        },
        updateWebhookConfig: async (payload) => {
          updatedPayload = payload;
          return {
            enabled: payload.enabled,
            webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-1',
            base_webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy',
            secret: 'sec-1',
            secret_required: true,
            header_name: 'X-Pluggy-Webhook-Secret',
            pluggy_webhook_id: payload.pluggy_webhook_id ?? '',
            recommended_events: ['item/updated'],
          };
        },
      },
    });

    assert.equal(result.status, 'enabled');
    assert.equal(result.webhookId, 'wh-auto-1');
    assert.deepEqual(createdArgs, {
      apiKey: 'api-fresh',
      url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-1',
      secret: 'sec-1',
      event: 'all',
    });
    assert.deepEqual(updatedPayload, { enabled: true, pluggy_webhook_id: 'wh-auto-1' });
  });

  it('não recria webhook na Pluggy quando já está ativo', async () => {
    let createCalls = 0;
    let updateCalls = 0;

    const result = await ensurePluggyWebhookEnabled({
      apiKey: 'api-fresh',
      deps: {
        getWebhookConfig: async () => ({
          enabled: true,
          webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-1',
          base_webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy',
          secret: 'sec-1',
          secret_required: true,
          header_name: 'X-Pluggy-Webhook-Secret',
          pluggy_webhook_id: 'wh-existing',
          recommended_events: ['item/updated'],
        }),
        createWebhook: async () => {
          createCalls += 1;
          return { id: 'wh-dup', event: 'all', url: '' };
        },
        updateWebhookConfig: async () => {
          updateCalls += 1;
          throw new Error('não deveria atualizar');
        },
      },
    });

    assert.equal(result.status, 'already_enabled');
    assert.equal(result.webhookId, 'wh-existing');
    assert.equal(createCalls, 0);
    assert.equal(updateCalls, 0);
  });

  it('retorna manual_required sem ativar no backend quando Pluggy bloqueia API de webhooks (403)', async () => {
    let updateCalls = 0;

    const result = await ensurePluggyWebhookEnabled({
      apiKey: 'api-fresh',
      deps: {
        getWebhookConfig: async () => ({
          enabled: false,
          webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-1',
          base_webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy',
          secret: 'sec-1',
          secret_required: true,
          header_name: 'X-Pluggy-Webhook-Secret',
          pluggy_webhook_id: '',
          recommended_events: ['item/updated'],
        }),
        createWebhook: async () => {
          throw new PluggyError('webhooks_api_disabled', 'API de webhooks indisponível', 403);
        },
        updateWebhookConfig: async () => {
          updateCalls += 1;
          throw new Error('não deveria ativar sem webhook registrado');
        },
      },
    });

    assert.equal(result.status, 'manual_required');
    assert.equal(updateCalls, 0);
  });

  it('tolera falhas de rede em modo best-effort sem lançar exceção', async () => {
    const result = await ensurePluggyWebhookEnabled({
      apiKey: 'api-fresh',
      deps: {
        getWebhookConfig: async () => {
          throw new Error('offline');
        },
      },
    });

    assert.equal(result.status, 'failed');
  });

  it('lista webhooks, reaproveita ativo com mesma URL e remove obsoletos', async () => {
    const deleted: string[] = [];
    let createCalls = 0;
    let updatedPayload: { enabled: boolean; pluggy_webhook_id?: string } | null = null;

    const listFetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          { id: 'wh-keep', event: 'all', url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-new' },
          { id: 'wh-stale', event: 'all', url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-old' },
        ],
      }),
    }) as Response) as unknown as typeof fetch;

    const webhooks = await listPluggyWebhooks('api-k', listFetch);
    assert.equal(webhooks.length, 2);

    const result = await ensurePluggyWebhookEnabled({
      apiKey: 'api-fresh',
      deps: {
        getWebhookConfig: async () => ({
          enabled: false,
          webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-new',
          base_webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy',
          secret: 'sec-new',
          header_name: 'X-Pluggy-Webhook-Secret',
          pluggy_webhook_id: '',
          recommended_events: ['item/updated'],
        }),
        listWebhooks: async () => webhooks,
        deleteWebhook: async (_key, id) => {
          deleted.push(id);
        },
        createWebhook: async () => {
          createCalls += 1;
          return { id: 'wh-dup', event: 'all', url: '' };
        },
        updateWebhookConfig: async (payload) => {
          updatedPayload = payload;
          return {
            enabled: payload.enabled,
            webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy?secret=sec-new',
            base_webhook_url: 'https://vito.rasppi.cloud/api/v1/webhooks/pluggy',
            secret: 'sec-new',
            header_name: 'X-Pluggy-Webhook-Secret',
            pluggy_webhook_id: payload.pluggy_webhook_id ?? '',
            recommended_events: ['item/updated'],
          };
        },
      },
    });

    assert.equal(result.status, 'enabled');
    assert.equal(result.webhookId, 'wh-keep');
    assert.equal(createCalls, 0);
    assert.deepEqual(deleted, ['wh-stale']);
    assert.deepEqual(updatedPayload, { enabled: true, pluggy_webhook_id: 'wh-keep' });
  });

  it('mapeia 403 em GET /webhooks para webhooks_api_disabled', async () => {
    const blockedFetch = (async () => ({
      ok: false,
      status: 403,
      json: async () => ({ codeDescription: 'WEBHOOKS_API_FEATURE_NOT_ENABLED' }),
    }) as Response) as unknown as typeof fetch;

    await assert.rejects(
      () => listPluggyWebhooks('api-k', blockedFetch),
      (err: unknown) => err instanceof PluggyError && err.kind === 'webhooks_api_disabled',
    );
  });
});
