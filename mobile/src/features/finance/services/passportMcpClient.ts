import type { FinanceSyncPayload } from '../types/finance';
import { mapPluggyAccount, mapPluggyTransaction, type RawRecord } from './pluggyMappers';
import { PASSPORT_MCP_RESOURCE } from './passportMcpOAuth';

/**
 * Cliente MCP Streamable HTTP (JSON-RPC 2.0) para o Pluggy Passport
 * (`https://mcp.passport.pluggy.ai/mcp`).
 *
 * Roda 100% no celular (Zero IP Leak): descobre as tools expostas pelo Passport,
 * captura contas/transações/investimentos e produz payloads compatíveis com
 * `api.finance.sync(...)` além de um relatório detalhado para validação prática.
 */

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpToolCallLog {
  tool: string;
  ok: boolean;
  itemCount?: number;
  preview?: string;
  error?: string;
}

export interface PassportMcpProbeReport {
  serverName: string;
  serverVersion?: string;
  tools: McpToolInfo[];
  accounts: RawRecord[];
  transactions: RawRecord[];
  investments: RawRecord[];
  syncPayloads: FinanceSyncPayload[];
  toolCallLogs: McpToolCallLog[];
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string };
}

interface McpSession {
  accessToken: string;
  sessionId?: string;
  nextId: number;
  fetchImpl: typeof fetch;
}

export function parseMcpHttpPayload(contentType: string, rawBody: string): JsonRpcResponse {
  const trimmed = rawBody.trim();
  if (!trimmed) return {};
  if (contentType.toLowerCase().includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const lines = trimmed.split(/\r?\n/);
    let lastParsed: JsonRpcResponse = {};
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const parsed = JSON.parse(data) as JsonRpcResponse;
        if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) {
          lastParsed = parsed;
        }
      } catch {
        // Ignora fragmentos não-JSON
      }
    }
    return lastParsed;
  }
  return JSON.parse(trimmed) as JsonRpcResponse;
}

async function mcpRequest(
  session: McpSession,
  method: string,
  params?: Record<string, unknown>,
  isNotification = false,
): Promise<JsonRpcResponse> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (session.sessionId) {
    headers['mcp-session-id'] = session.sessionId;
  }
  const payload = isNotification
    ? { jsonrpc: '2.0', method, ...(params ? { params } : {}) }
    : { jsonrpc: '2.0', id: session.nextId++, method, ...(params ? { params } : {}) };

  const res = await session.fetchImpl(PASSPORT_MCP_RESOURCE, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const newSessionId = res.headers.get('mcp-session-id');
  if (newSessionId) {
    session.sessionId = newSessionId;
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error(`Sessão OAuth do Pluggy Passport expirada ou sem permissão (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro MCP Pluggy Passport (HTTP ${res.status}): ${errText.slice(0, 160)}`);
  }
  if (isNotification || res.status === 202 || res.status === 204) {
    return {};
  }
  const raw = await res.text();
  const parsed = parseMcpHttpPayload(res.headers.get('content-type') || '', raw);
  if (parsed.error) {
    throw new Error(`MCP ${method}: ${parsed.error.message || 'erro desconhecido'}`);
  }
  return parsed;
}

function extractRecordsFromToolResult(result: Record<string, unknown> | undefined): {
  records: RawRecord[];
  preview: string;
} {
  if (!result) return { records: [], preview: '' };

  const unwrap = (val: unknown): RawRecord[] => {
    if (Array.isArray(val)) {
      return val.filter((x): x is RawRecord => Boolean(x && typeof x === 'object'));
    }
    if (val && typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      for (const key of ['results', 'accounts', 'transactions', 'investments', 'items', 'data', 'bills']) {
        if (Array.isArray(obj[key])) {
          return (obj[key] as unknown[]).filter((x): x is RawRecord => Boolean(x && typeof x === 'object'));
        }
      }
      return [obj];
    }
    return [];
  };

  if (result.structuredContent !== undefined) {
    const recs = unwrap(result.structuredContent);
    return { records: recs, preview: JSON.stringify(result.structuredContent).slice(0, 220) };
  }

  const content = Array.isArray(result.content) ? (result.content as Array<Record<string, unknown>>) : [];
  const texts = content
    .map((c) => (typeof c?.text === 'string' ? c.text : ''))
    .filter(Boolean);
  const combined = texts.join('\n').trim();
  if (!combined) return { records: [], preview: '' };

  try {
    const parsed = JSON.parse(combined);
    return { records: unwrap(parsed), preview: combined.slice(0, 220) };
  } catch {
    return { records: [], preview: combined.slice(0, 220) };
  }
}

function resolveAccountIdArgKey(tool: McpToolInfo): string | null {
  const props = (tool.inputSchema?.properties || {}) as Record<string, unknown>;
  for (const key of ['accountId', 'account_id', 'id']) {
    if (key in props) return key;
  }
  return 'accountId';
}

function buildSyncPayloadsFromMcp(
  rawAccounts: RawRecord[],
  rawTransactions: RawRecord[],
): FinanceSyncPayload[] {
  const byItem = new Map<string, { institution: string; accounts: RawRecord[]; txs: RawRecord[] }>();

  for (const acc of rawAccounts) {
    const accId = String(acc.id || acc.accountId || '').trim();
    if (!accId) continue;
    const itemId = String(acc.itemId || acc.item_id || acc.connectionId || 'passport-mcp').trim();
    const instObj = acc.institution as { name?: string } | undefined;
    const institution =
      String(instObj?.name || acc.institutionName || acc.bankName || acc.name || 'Pluggy Passport').trim();
    const entry = byItem.get(itemId) || { institution, accounts: [], txs: [] };
    entry.accounts.push({ ...acc, id: accId });
    byItem.set(itemId, entry);
  }

  const accToItem = new Map<string, { itemId: string; accountType: 'CREDIT' | 'BANK' }>();
  for (const [itemId, entry] of byItem.entries()) {
    for (const acc of entry.accounts) {
      const id = String(acc.id);
      const t = String(acc.type || 'BANK').toUpperCase();
      accToItem.set(id, { itemId, accountType: t === 'CREDIT' ? 'CREDIT' : 'BANK' });
    }
  }

  for (const tx of rawTransactions) {
    const accId = String(tx.accountId || tx.account_id || '').trim();
    const owner =
      accToItem.get(accId) ||
      (byItem.size === 1 ? { itemId: Array.from(byItem.keys())[0], accountType: 'BANK' as const } : null);
    if (!owner) continue;
    byItem.get(owner.itemId)?.txs.push({
      ...tx,
      _vitoAccId: accId || String(byItem.get(owner.itemId)?.accounts[0]?.id || ''),
      _vitoAccType: owner.accountType,
    });
  }

  const payloads: FinanceSyncPayload[] = [];
  for (const [itemId, entry] of byItem.entries()) {
    const mappedAccounts = entry.accounts.map((a) => mapPluggyAccount(a, entry.institution));
    const mappedTxs = entry.txs.map((t) => {
      const accId = String(t._vitoAccId || t.accountId || mappedAccounts[0]?.pluggy_account_id || '');
      const accType: 'CREDIT' | 'BANK' = t._vitoAccType === 'CREDIT' ? 'CREDIT' : 'BANK';
      const occurredAt = String(t.date || t.occurredAt || new Date().toISOString());
      return mapPluggyTransaction(t, accId, accType, occurredAt);
    });
    if (mappedAccounts.length === 0) continue;
    payloads.push({
      pluggy_item_id: itemId,
      connector_id: 200,
      institution_name: entry.institution,
      status: 'UPDATED',
      pluggy_execution_status: 'MCP_OAUTH',
      accounts: mappedAccounts,
      transactions: mappedTxs,
    });
  }
  return payloads;
}

/**
 * Conecta no servidor MCP do Pluggy Passport, descobre todas as tools disponíveis
 * e faz uma captura de diagnóstico (contas, transações e investimentos).
 */
export async function probePassportMcp(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PassportMcpProbeReport> {
  const session: McpSession = { accessToken, nextId: 1, fetchImpl };

  const initRes = await mcpRequest(session, 'initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'vito-mobile', version: '0.2.10' },
  });
  const serverInfo = (initRes.result?.serverInfo || {}) as { name?: string; version?: string };

  await mcpRequest(session, 'notifications/initialized', undefined, true).catch(() => {});

  const listRes = await mcpRequest(session, 'tools/list');
  const rawTools = Array.isArray(listRes.result?.tools)
    ? (listRes.result?.tools as Array<Record<string, unknown>>)
    : [];
  const tools: McpToolInfo[] = rawTools
    .filter((t) => typeof t?.name === 'string')
    .map((t) => ({
      name: String(t.name),
      description: typeof t.description === 'string' ? t.description : undefined,
      inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? (t.inputSchema as Record<string, unknown>) : undefined,
    }));

  const toolCallLogs: McpToolCallLog[] = [];
  let accounts: RawRecord[] = [];
  const transactions: RawRecord[] = [];
  let investments: RawRecord[] = [];

  const accountsTool = tools.find((t) => /account/i.test(t.name) && !/transaction/i.test(t.name));
  if (accountsTool) {
    try {
      const res = await mcpRequest(session, 'tools/call', { name: accountsTool.name, arguments: {} });
      const extracted = extractRecordsFromToolResult(res.result);
      accounts = extracted.records;
      toolCallLogs.push({
        tool: accountsTool.name,
        ok: true,
        itemCount: accounts.length,
        preview: extracted.preview,
      });
    } catch (err) {
      toolCallLogs.push({
        tool: accountsTool.name,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const txTool = tools.find((t) => /transaction/i.test(t.name));
  if (txTool) {
    const accountIds = accounts
      .map((a) => String(a.id || a.accountId || '').trim())
      .filter(Boolean)
      .slice(0, 6);
    const argKey = resolveAccountIdArgKey(txTool);
    const targets = accountIds.length > 0 ? accountIds : [''];

    for (const accId of targets) {
      const args = accId && argKey ? { [argKey]: accId } : {};
      try {
        const res = await mcpRequest(session, 'tools/call', { name: txTool.name, arguments: args });
        const extracted = extractRecordsFromToolResult(res.result);
        for (const rec of extracted.records) {
          transactions.push(accId && !rec.accountId ? { ...rec, accountId: accId } : rec);
        }
        toolCallLogs.push({
          tool: accId ? `${txTool.name}(${accId.slice(0, 8)})` : txTool.name,
          ok: true,
          itemCount: extracted.records.length,
          preview: extracted.preview,
        });
      } catch (err) {
        toolCallLogs.push({
          tool: accId ? `${txTool.name}(${accId.slice(0, 8)})` : txTool.name,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  const invTool = tools.find((t) => /invest/i.test(t.name));
  if (invTool) {
    try {
      const res = await mcpRequest(session, 'tools/call', { name: invTool.name, arguments: {} });
      const extracted = extractRecordsFromToolResult(res.result);
      investments = extracted.records;
      toolCallLogs.push({
        tool: invTool.name,
        ok: true,
        itemCount: investments.length,
        preview: extracted.preview,
      });
    } catch (err) {
      toolCallLogs.push({
        tool: invTool.name,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const syncPayloads = buildSyncPayloadsFromMcp(accounts, transactions);

  return {
    serverName: serverInfo.name || 'pluggy-passport-mcp',
    serverVersion: serverInfo.version,
    tools,
    accounts,
    transactions,
    investments,
    syncPayloads,
    toolCallLogs,
  };
}
