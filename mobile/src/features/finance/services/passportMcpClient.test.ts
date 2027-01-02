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
});
