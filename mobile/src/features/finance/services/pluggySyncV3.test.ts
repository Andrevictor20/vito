import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { syncPluggyItem } from './pluggySync';
import { inspectPluggyItemHealth } from './pluggyMappers';
import { extractPassportItemIds } from '../utils/pluggyKeys';
import { latestSyncLabel, newestConnectionSyncIso } from '../utils/financeProtoFormat';

type FetchCall = { url: string; init?: RequestInit };

describe('SyncEngine v3 (Pluggy Passport & Falha Honesta)', () => {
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
        capturedSyncPayload = payload as unknown as Record<string, unknown>;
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

  it('tolera 409 Conflict e 403 Passport no PATCH /items/{id} sem marcar refreshFailed e lê dados reais', async () => {
    for (const patchStatus of [409, 403]) {
      const fakeFetch = (async (url: string, init?: RequestInit) => {
        if (url.endsWith('/items/item-ro') && init?.method === 'PATCH') {
          return {
            ok: false,
            status: patchStatus,
            json: async () => ({ codeDescription: patchStatus === 409 ? 'CLIENT_IS_UPDATING_BEFORE_ALLOWED_FREQUENCY' : 'ITEM_UPDATE_NOT_ALLOWED' }),
          } as Response;
        }
        if (url.endsWith('/items/item-ro')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'item-ro', status: 'UPDATED', connector: { id: 201, name: 'Itaú' } }),
          } as Response;
        }
        if (url.includes('/accounts')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ results: [{ id: 'a1', type: 'BANK', name: 'CC', balance: 100 }] }),
          } as Response;
        }
        return { ok: true, status: 200, json: async () => ({ results: [] }) } as Response;
      }) as unknown as typeof fetch;

      const res = await syncPluggyItem('api-k', 'item-ro', undefined, {
        mode: 'force_bank',
        onSyncCompleteCallback: async () => ({ processed_accounts: 1, processed_transactions: 0 }),
        httpOptions: { fetchImpl: fakeFetch, maxRetries: 0, sleepImpl: async () => {} },
      });

      assert.equal(res.status, 'UPDATED');
      assert.equal(res.cooldownBlocked, true);
      assert.equal(res.refreshFailed, false);
      assert.equal(res.accountsCount, 1);
    }
  });

  it('nunca persiste conexão fantasma quando Pluggy retorna LOGIN_ERROR', async () => {
    let callbackCalled = false;
    const fakeFetch = (async (url: string) => {
      if (url.endsWith('/items/item-fail')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'item-fail',
            status: 'LOGIN_ERROR',
            executionStatus: 'INVALID_CREDENTIALS',
            connector: { id: 212, name: 'Nubank' },
          }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({ results: [] }) } as Response;
    }) as unknown as typeof fetch;

    const res = await syncPluggyItem('api-k', 'item-fail', undefined, {
      mode: 'quick_sync',
      onSyncCompleteCallback: async () => {
        callbackCalled = true;
        return { processed_accounts: 0, processed_transactions: 0 };
      },
      httpOptions: { fetchImpl: fakeFetch, maxRetries: 0, sleepImpl: async () => {} },
    });

    assert.equal(res.status, 'LOGIN_ERROR');
    assert.equal(res.needsReconnect, true);
    assert.equal(res.accountsCount, 0);
    assert.equal(callbackCalled, false, 'Não deve enviar conexão com LOGIN_ERROR ao backend');
  });

  it('nunca persiste conexão fantasma quando item UPDATED retorna 0 contas', async () => {
    let callbackCalled = false;
    const fakeFetch = (async (url: string) => {
      if (url.endsWith('/items/item-empty')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'item-empty',
            status: 'UPDATED',
            executionStatus: 'SUCCESS',
            connector: { id: 208, name: 'Inter' },
          }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({ results: [] }) } as Response;
    }) as unknown as typeof fetch;

    const res = await syncPluggyItem('api-k', 'item-empty', undefined, {
      mode: 'quick_sync',
      onSyncCompleteCallback: async () => {
        callbackCalled = true;
        return { processed_accounts: 0, processed_transactions: 0 };
      },
      httpOptions: { fetchImpl: fakeFetch, maxRetries: 0, sleepImpl: async () => {} },
    });

    assert.equal(res.status, 'OUTDATED');
    assert.equal(res.needsReconnect, true);
    assert.equal(res.accountsCount, 0);
    assert.equal(callbackCalled, false, 'Não deve persistir conexão sem contas');
  });

  it('inspectPluggyItemHealth detecta LOGIN_ERROR, OUTDATED, erro explícito e consentimento expirado', () => {
    assert.equal(inspectPluggyItemHealth({ id: 'item-1', status: 'UPDATED', executionStatus: 'SUCCESS' }).healthy, true);
    assert.equal(inspectPluggyItemHealth({ id: 'item-1', status: 'LOGIN_ERROR' }).healthy, false);
    assert.equal(inspectPluggyItemHealth({ id: 'item-1', status: 'OUTDATED' }).healthy, false);
    assert.equal(
      inspectPluggyItemHealth({ id: 'item-1', status: 'UPDATED', error: { message: 'Falha MFA' } }).healthy,
      false,
    );
    assert.equal(
      inspectPluggyItemHealth({ id: 'item-1', status: 'UPDATED', consentExpiresAt: '2020-01-01T00:00:00.000Z' }).healthy,
      false,
    );
  });

  it('extractPassportItemIds extrai múltiplos UUIDs ignorando Client ID e Client Secret', () => {
    const cid = '11111111-1111-1111-1111-111111111111';
    const csec = '22222222-2222-2222-2222-222222222222';
    const it1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const it2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const raw = `clientId=${cid}\nclientSecret=${csec}\nInter: ${it1}\nNubank: ${it2}\nDup: ${it1}`;
    assert.deepEqual(extractPassportItemIds(raw, cid, csec), [it1, it2]);
  });

  it('newestConnectionSyncIso e latestSyncLabel priorizam o timestamp mais recente após sincronização manual', () => {
    const nowIso = new Date().toISOString();
    const fiveHoursAgo = new Date(Date.now() - 5 * 3600 * 1000).toISOString();
    const newest = newestConnectionSyncIso({
      last_sync_at: nowIso,
      pluggy_last_updated_at: fiveHoursAgo,
    });
    assert.equal(newest, nowIso);
    const label = latestSyncLabel(
      [
        {
          id: 'c1',
          user_id: 'u1',
          pluggy_item_id: 'it1',
          connector_id: 208,
          institution_name: 'Inter',
          status: 'UPDATED',
          last_sync_at: nowIso,
          pluggy_last_updated_at: fiveHoursAgo,
          created_at: fiveHoursAgo,
          updated_at: nowIso,
        },
      ],
      [],
    );
    assert.equal(label, 'agora');
  });
});
