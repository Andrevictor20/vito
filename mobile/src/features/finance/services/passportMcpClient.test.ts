import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseMcpHttpPayload,
  probePassportMcp,
} from './passportMcpClient';

describe('passportMcpClient', () => {
  it('faz parse de resposta JSON e de resposta Streamable HTTP SSE (text/event-stream)', () => {
    const jsonParsed = parseMcpHttpPayload(
      'application/json; charset=utf-8',
      JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'list_accounts' }] } }),
    );
    assert.deepEqual(jsonParsed.result, { tools: [{ name: 'list_accounts' }] });

    const sseBody = [
      'event: message',
      'data: {"jsonrpc":"2.0","id":2,"result":{"content":[{"type":"text","text":"[{\\"id\\":\\"acc-1\\"}]"}]}}',
      '',
    ].join('\n');
    const sseParsed = parseMcpHttpPayload('text/event-stream', sseBody);
    assert.ok(sseParsed.result);
  });

  it('inicializa sessão MCP, descobre tools e captura contas/transações em modo diagnóstico', async () => {
    const seenMethods: string[] = [];
    const seenSessionIds: Array<string | null> = [];

    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      seenSessionIds.push(headers.get('mcp-session-id'));
      const req = JSON.parse(String(init?.body || '{}')) as {
        id?: number;
        method: string;
        params?: { name?: string };
      };
      seenMethods.push(req.method);

      if (req.method === 'initialize') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: req.id,
            result: { protocolVersion: '2025-03-26', serverInfo: { name: 'pluggy-passport', version: '1.0.0' } },
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'mcp-session-id': 'sess_xyz',
            },
          },
        );
      }

      if (req.method === 'notifications/initialized') {
        return new Response('', { status: 202 });
      }

      if (req.method === 'tools/list') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: req.id,
            result: {
              tools: [
                { name: 'list_accounts', description: 'Lista contas bancárias conectadas' },
                { name: 'get_transactions', description: 'Lista transações de uma conta' },
                { name: 'list_investments', description: 'Lista investimentos' },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (req.method === 'tools/call') {
        if (req.params?.name === 'list_accounts') {
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: req.id,
              result: {
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify([
                      {
                        id: 'acc_1',
                        itemId: 'item_nubank_1',
                        name: 'Conta Nubank',
                        type: 'BANK',
                        subtype: 'CHECKING_ACCOUNT',
                        balance: 1250.5,
                        currencyCode: 'BRL',
                        institution: { name: 'Nubank' },
                      },
                    ]),
                  },
                ],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (req.params?.name === 'get_transactions') {
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: req.id,
              result: {
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify([
                      {
                        id: 'tx_1',
                        accountId: 'acc_1',
                        description: 'Supermercado Teste',
                        amount: -89.9,
                        date: '2027-01-01T12:00:00.000Z',
                        type: 'DEBIT',
                      },
                    ]),
                  },
                ],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (req.params?.name === 'list_investments') {
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: req.id,
              result: {
                content: [{ type: 'text', text: JSON.stringify([]) }],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
      }

      return new Response(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const probe = await probePassportMcp('access_tok_123', mockFetch);
    assert.equal(probe.serverName, 'pluggy-passport');
    assert.deepEqual(
      probe.tools.map((t) => t.name),
      ['list_accounts', 'get_transactions', 'list_investments'],
    );
    assert.equal(probe.accounts.length, 1);
    assert.equal(probe.transactions.length, 1);
    assert.equal(probe.syncPayloads.length, 1);
    assert.equal(probe.syncPayloads[0].institution_name, 'Nubank');
    assert.equal(probe.syncPayloads[0].accounts?.length, 1);
    assert.equal(probe.syncPayloads[0].transactions?.length, 1);
    assert.ok(seenMethods.includes('initialize'));
    assert.ok(seenMethods.includes('tools/list'));
    assert.equal(seenSessionIds[1], 'sess_xyz');
  });

  it('usa tools reais do Pluggy Passport (list_connections, get_balances, get_credit_cards, search_transactions paginado, get_investments)', async () => {
    const called: string[] = [];
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body || '{}')) as {
        id?: number;
        method: string;
        params?: { name?: string; arguments?: Record<string, unknown> };
      };
      if (req.method === 'initialize') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { serverInfo: { name: 'pluggy-passport', version: '1.0.0' } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (req.method === 'notifications/initialized') return new Response('', { status: 202 });
      if (req.method === 'tools/list') {
        return new Response(JSON.stringify({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            tools: [
              { name: 'list_connections' },
              { name: 'get_balances' },
              { name: 'get_credit_cards' },
              { name: 'search_transactions' },
              { name: 'get_investments' },
            ],
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      const name = req.params?.name || '';
      called.push(name);
      const wrap = (obj: unknown) =>
        new Response(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(obj) }] } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (name === 'list_connections') return wrap({ connections: [{ itemId: 'item_1', institutionName: 'Itaú', connectorId: 201, lastUpdatedAt: '2027-01-02' }] });
      if (name === 'get_balances') return wrap({ accounts: [{ id: 'acc_1', itemId: 'item_1', name: 'Conta', type: 'BANK', balance: 500 }] });
      if (name === 'get_credit_cards') return wrap({ creditCards: [{ accountId: 'card_1', itemId: 'item_1', name: 'Cartão', balance: 200, limit: 3000, availableLimit: 2800, bills: [{ id: 'b1', dueDate: '2027-01-15', totalAmount: 200 }] }] });
      if (name === 'search_transactions') {
        assert.ok(Number(req.params?.arguments?.pageSize) <= 50, 'pageSize deve respeitar limite <= 50 do Pluggy Passport');
        assert.ok(typeof req.params?.arguments?.from === 'string' && typeof req.params?.arguments?.to === 'string', 'deve enviar janela from/to de 360 dias');
        return wrap(req.params?.arguments?.cursor
          ? { transactions: [{ id: 't2', accountId: 'card_1', description: 'Café', amount: 15, date: '2026-11-10', type: 'DEBIT' }], nextCursor: null }
          : { transactions: [{ id: 't1', accountId: 'acc_1', description: 'Mercado', amount: -90, date: '2027-01-02', type: 'DEBIT' }], nextCursor: 'cur_2' });
      }
      if (name === 'get_investments') return wrap({ investments: [{ id: 'inv_1', itemId: 'item_1', name: 'CDB', type: 'FIXED_INCOME', balance: 1000 }] });
      return wrap({});
    }) as typeof fetch;

    const report = await probePassportMcp('tok_real', mockFetch);
    assert.equal(report.connections?.length, 1);
    assert.equal(report.accounts.length, 1);
    assert.equal(report.creditCards?.length, 1);
    assert.equal(report.transactions.length, 2);
    assert.equal(report.investments.length, 1);
    assert.equal(report.syncPayloads.length, 1);
    assert.equal(report.syncPayloads[0].institution_name, 'Itaú');
    assert.equal(report.syncPayloads[0].pluggy_last_updated_at, '2027-01-02T12:00:00.000Z');
    assert.match(report.syncPayloads[0].transactions?.[0]?.occurred_at || '', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.equal(report.syncPayloads[0].accounts?.length, 2);
    assert.equal(report.syncPayloads[0].transactions?.length, 2);
    assert.equal(report.syncPayloads[0].investments?.length, 1);
    assert.deepEqual(called, ['list_connections', 'get_balances', 'get_credit_cards', 'search_transactions', 'search_transactions', 'get_investments']);
  });
});
