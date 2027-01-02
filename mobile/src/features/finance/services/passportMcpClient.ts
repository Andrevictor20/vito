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
  connections?: RawRecord[];
  accounts: RawRecord[];
  creditCards?: RawRecord[];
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
  nextCursor: string | null;
} {
  if (!result) return { records: [], preview: '', nextCursor: null };

  const unwrap = (val: unknown): RawRecord[] => {
    if (Array.isArray(val)) {
      return val.filter((x): x is RawRecord => Boolean(x && typeof x === 'object'));
    }
    if (val && typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      for (const key of [
        'connections',
        'accounts',
        'balances',
        'creditCards',
        'cards',
        'transactions',
        'investments',
        'results',
        'items',
        'data',
        'bills',
      ]) {
        if (Array.isArray(obj[key])) {
          return (obj[key] as unknown[]).filter((x): x is RawRecord => Boolean(x && typeof x === 'object'));
        }
      }
      return [obj];
    }
    return [];
  };

  const readNextCursor = (val: unknown): string | null => {
    if (!val || typeof val !== 'object') return null;
    const nc = (val as Record<string, unknown>).nextCursor;
    return typeof nc === 'string' && nc.length > 0 ? nc : null;
  };

  if (result.structuredContent !== undefined) {
    const recs = unwrap(result.structuredContent);
    return {
      records: recs,
      preview: JSON.stringify(result.structuredContent).slice(0, 220),
      nextCursor: readNextCursor(result.structuredContent),
    };
  }

  const content = Array.isArray(result.content) ? (result.content as Array<Record<string, unknown>>) : [];
  const texts = content
    .map((c) => (typeof c?.text === 'string' ? c.text : ''))
    .filter(Boolean);
  const combined = texts.join('\n').trim();
  if (!combined) return { records: [], preview: '', nextCursor: null };

  try {
    const parsed = JSON.parse(combined);
    return {
      records: unwrap(parsed),
      preview: combined.slice(0, 220),
      nextCursor: readNextCursor(parsed),
    };
  } catch {
    return { records: [], preview: combined.slice(0, 220), nextCursor: null };
  }
}

function resolveAccountIdArgKey(tool: McpToolInfo): string | null {
  const props = (tool.inputSchema?.properties || {}) as Record<string, unknown>;
  for (const key of ['accountId', 'account_id', 'id']) {
    if (key in props) return key;
  }
  return 'accountId';
}

function toRfc3339(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T12:00:00.000Z`;
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return undefined;
  return new Date(ms).toISOString();
}

function toFiniteNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function formatDateDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function readNamedField(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    for (const k of ['name', 'displayName', 'institutionName', 'title', 'label']) {
      if (typeof obj[k] === 'string' && String(obj[k]).trim()) {
        return String(obj[k]).trim();
      }
    }
  }
  return '';
}

function extractInstitutionName(rec?: RawRecord): string {
  if (!rec) return '';
  for (const field of [
    rec.institutionName,
    rec.connectorName,
    rec.bankName,
    rec.providerName,
    rec.institution,
    rec.connector,
    rec.bank,
    rec.issuer,
  ]) {
    const candidate = readNamedField(field);
    if (candidate && !/^pluggy\s*passport$/i.test(candidate)) {
      return candidate;
    }
  }
  return '';
}

function buildSyncPayloadsFromMcp(
  rawAccounts: RawRecord[],
  rawTransactions: RawRecord[],
  connections: RawRecord[] = [],
  creditCards: RawRecord[] = [],
  rawInvestments: RawRecord[] = [],
): FinanceSyncPayload[] {
  const connByItem = new Map<string, { name: string; connectorId: number; lastUpdatedAt?: string }>();
  const itemByInstLower = new Map<string, string>();
  for (const c of connections) {
    const itemId = String(c.itemId || c.id || c.connectionId || '').trim();
    if (!itemId) continue;
    const connectorObj = c.connector && typeof c.connector === 'object' ? (c.connector as Record<string, unknown>) : {};
    const instName = extractInstitutionName(c) || readNamedField(c.name) || 'Pluggy Passport';
    connByItem.set(itemId, {
      name: instName,
      connectorId:
        typeof connectorObj.id === 'number'
          ? connectorObj.id
          : typeof c.connectorId === 'number'
            ? c.connectorId
            : 200,
      lastUpdatedAt: toRfc3339(c.lastUpdatedAt),
    });
    if (instName && instName !== 'Pluggy Passport') {
      itemByInstLower.set(instName.toLowerCase(), itemId);
    }
  }

  const cardByAccId = new Map<string, RawRecord>();
  for (const card of creditCards) {
    const cid = String(card.accountId || card.id || '').trim();
    if (cid) cardByAccId.set(cid, card);
  }

  const combinedAccounts: RawRecord[] = [...rawAccounts];
  for (const card of creditCards) {
    const cid = String(card.accountId || card.id || '').trim();
    if (cid && !rawAccounts.some((a) => String(a.id || a.accountId || '').trim() === cid)) {
      combinedAccounts.push({ ...card, id: cid, type: 'CREDIT' });
    }
  }

  const byItem = new Map<
    string,
    {
      institution: string;
      connectorId: number;
      lastUpdatedAt?: string;
      accounts: Array<{ acc: RawRecord; latestBill?: RawRecord }>;
      txs: RawRecord[];
      investments: RawRecord[];
    }
  >();

  for (const acc of combinedAccounts) {
    const accId = String(acc.id || acc.accountId || '').trim();
    if (!accId) continue;
    const cardMatch = cardByAccId.get(accId);
    const accInst = extractInstitutionName(acc) || extractInstitutionName(cardMatch);
    const matchedConnIdByInst = accInst ? itemByInstLower.get(accInst.toLowerCase()) : undefined;
    const itemId = String(
      acc.itemId ||
        acc.item_id ||
        acc.connectionId ||
        cardMatch?.itemId ||
        cardMatch?.connectionId ||
        matchedConnIdByInst ||
        (accInst ? `passport-${accInst.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : '') ||
        Array.from(connByItem.keys())[0] ||
        'passport-mcp',
    ).trim();
    const conn = connByItem.get(itemId);
    const institution =
      (conn?.name && conn.name !== 'Pluggy Passport' ? conn.name : '') ||
      accInst ||
      conn?.name ||
      'Pluggy Passport';
    const entry = byItem.get(itemId) || {
      institution,
      connectorId: conn?.connectorId ?? 200,
      lastUpdatedAt: conn?.lastUpdatedAt,
      accounts: [],
      txs: [],
      investments: [],
    };
    const isCredit = String(acc.type || '').toUpperCase().includes('CREDIT') || Boolean(cardMatch);
    const mergedAcc: RawRecord = {
      ...acc,
      id: accId,
      type: isCredit ? 'CREDIT' : 'BANK',
      balance: toFiniteNumber(acc.balance ?? cardMatch?.balance ?? cardMatch?.currentBalance) ?? 0,
      ...(isCredit
        ? {
            creditData: {
              ...((acc.creditData || {}) as Record<string, unknown>),
              creditLimit: toFiniteNumber(
                cardMatch?.limit ?? cardMatch?.creditLimit ?? (acc.creditData as RawRecord | undefined)?.creditLimit,
              ),
              availableCreditLimit: toFiniteNumber(
                cardMatch?.availableLimit ??
                  cardMatch?.availableCreditLimit ??
                  (acc.creditData as RawRecord | undefined)?.availableCreditLimit,
              ),
              balanceCloseDate: cardMatch?.balanceCloseDate ?? (acc.creditData as RawRecord | undefined)?.balanceCloseDate,
              balanceDueDate: cardMatch?.balanceDueDate ?? (acc.creditData as RawRecord | undefined)?.balanceDueDate,
            },
          }
        : {}),
    };
    const bills = Array.isArray(cardMatch?.bills) ? (cardMatch?.bills as RawRecord[]) : [];
    entry.accounts.push({ acc: mergedAcc, latestBill: bills[0] });
    byItem.set(itemId, entry);
  }

  const accToItem = new Map<string, { itemId: string; accountType: 'CREDIT' | 'BANK' }>();
  for (const [itemId, entry] of byItem.entries()) {
    for (const { acc } of entry.accounts) {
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
      _vitoAccId: accId || String(byItem.get(owner.itemId)?.accounts[0]?.acc.id || ''),
      _vitoAccType: owner.accountType,
    });
  }

  for (const inv of rawInvestments) {
    const invId = String(inv.id || inv.investmentId || '').trim();
    if (!invId) continue;
    const itemId = String(inv.itemId || inv.connectionId || Array.from(byItem.keys())[0] || 'passport-mcp').trim();
    byItem.get(itemId)?.investments.push({ ...inv, id: invId });
  }

  const payloads: FinanceSyncPayload[] = [];
  for (const [itemId, entry] of byItem.entries()) {
    const mappedAccounts = entry.accounts.map(({ acc, latestBill }) => mapPluggyAccount(acc, entry.institution, latestBill));
    const mappedTxs = entry.txs.map((t) => {
      const accId = String(t._vitoAccId || t.accountId || mappedAccounts[0]?.pluggy_account_id || '');
      const accType: 'CREDIT' | 'BANK' = t._vitoAccType === 'CREDIT' ? 'CREDIT' : 'BANK';
      const occurredAt = toRfc3339(t.date || t.occurredAt) || new Date().toISOString();
      const normalizedTx: RawRecord = {
        ...t,
        amount: toFiniteNumber(t.amount) ?? 0,
      };
      return mapPluggyTransaction(normalizedTx, accId, accType, occurredAt);
    });
    const mappedInvestments: NonNullable<FinanceSyncPayload['investments']> = entry.investments.map((inv) => ({
      pluggy_investment_id: String(inv.id),
      institution_name: String((inv.institution as { name?: string } | undefined)?.name || entry.institution),
      name: String(inv.name || 'Investimento'),
      asset_type: String(inv.type || 'FIXED_INCOME'),
      subtype: typeof inv.subtype === 'string' ? inv.subtype : undefined,
      balance: Number(inv.balance || 0),
    }));
    if (mappedAccounts.length === 0) continue;
    payloads.push({
      pluggy_item_id: itemId,
      connector_id: entry.connectorId,
      institution_name: entry.institution,
      status: 'UPDATED',
      pluggy_execution_status: 'MCP_OAUTH',
      pluggy_last_updated_at: entry.lastUpdatedAt,
      accounts: mappedAccounts,
      transactions: mappedTxs,
      ...(mappedInvestments.length > 0 ? { investments: mappedInvestments } : {}),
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

  const findTool = (exact: string, fallback: RegExp) =>
    tools.find((t) => t.name === exact) || tools.find((t) => fallback.test(t.name));

  const toolCallLogs: McpToolCallLog[] = [];
  let connections: RawRecord[] = [];
  let accounts: RawRecord[] = [];
  let creditCards: RawRecord[] = [];
  const transactions: RawRecord[] = [];
  let investments: RawRecord[] = [];

  const connectionsTool = findTool('list_connections', /connection/i);
  if (connectionsTool) {
    try {
      const res = await mcpRequest(session, 'tools/call', { name: connectionsTool.name, arguments: {} });
      const extracted = extractRecordsFromToolResult(res.result);
      connections = extracted.records;
      toolCallLogs.push({ tool: connectionsTool.name, ok: true, itemCount: connections.length, preview: extracted.preview });
    } catch (err) {
      toolCallLogs.push({ tool: connectionsTool.name, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  const accountsTool = findTool('get_balances', /^(get_balances|list_accounts)$/i);
  if (accountsTool) {
    try {
      const res = await mcpRequest(session, 'tools/call', { name: accountsTool.name, arguments: {} });
      const extracted = extractRecordsFromToolResult(res.result);
      accounts = extracted.records;
      toolCallLogs.push({ tool: accountsTool.name, ok: true, itemCount: accounts.length, preview: extracted.preview });
    } catch (err) {
      toolCallLogs.push({ tool: accountsTool.name, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  const cardsTool = findTool('get_credit_cards', /credit_card/i);
  if (cardsTool) {
    try {
      const res = await mcpRequest(session, 'tools/call', { name: cardsTool.name, arguments: {} });
      const extracted = extractRecordsFromToolResult(res.result);
      creditCards = extracted.records;
      toolCallLogs.push({ tool: cardsTool.name, ok: true, itemCount: creditCards.length, preview: extracted.preview });
    } catch (err) {
      toolCallLogs.push({ tool: cardsTool.name, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  const txTool = findTool('search_transactions', /transaction/i);
  if (txTool) {
    if (txTool.name === 'search_transactions') {
      const schemaProps = (txTool.inputSchema?.properties || {}) as Record<string, { maximum?: number }>;
      const maxPageSize =
        typeof schemaProps.pageSize?.maximum === 'number' && schemaProps.pageSize.maximum > 0
          ? Math.min(schemaProps.pageSize.maximum, 50)
          : 50;
      const fromDate = formatDateDaysAgo(360);
      const toDate = formatDateDaysAgo(0);
      let cursor: string | null = null;
      for (let page = 0; page < 40; page += 1) {
        const args: Record<string, unknown> = { from: fromDate, to: toDate, pageSize: maxPageSize };
        if (cursor) args.cursor = cursor;
        try {
          const res = await mcpRequest(session, 'tools/call', { name: txTool.name, arguments: args });
          if (res.result?.isError) {
            const errPreview = extractRecordsFromToolResult(res.result).preview;
            toolCallLogs.push({
              tool: page === 0 ? txTool.name : `${txTool.name} (p.${page + 1})`,
              ok: false,
              error: errPreview || 'Erro retornado pela tool search_transactions',
            });
            break;
          }
          const extracted = extractRecordsFromToolResult(res.result);
          transactions.push(...extracted.records);
          toolCallLogs.push({
            tool: page === 0 ? txTool.name : `${txTool.name} (p.${page + 1})`,
            ok: true,
            itemCount: extracted.records.length,
            preview: page === 0 ? extracted.preview : undefined,
          });
          if (!extracted.nextCursor) break;
          cursor = extracted.nextCursor;
        } catch (err) {
          toolCallLogs.push({
            tool: page === 0 ? txTool.name : `${txTool.name} (p.${page + 1})`,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
          break;
        }
      }
    } else {
      const accountIds = accounts.map((a) => String(a.id || a.accountId || '').trim()).filter(Boolean).slice(0, 6);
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
  }

  const invTool = findTool('get_investments', /invest/i);
  if (invTool) {
    try {
      const res = await mcpRequest(session, 'tools/call', { name: invTool.name, arguments: {} });
      const extracted = extractRecordsFromToolResult(res.result);
      investments = extracted.records;
      toolCallLogs.push({ tool: invTool.name, ok: true, itemCount: investments.length, preview: extracted.preview });
    } catch (err) {
      toolCallLogs.push({ tool: invTool.name, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  const syncPayloads = buildSyncPayloadsFromMcp(accounts, transactions, connections, creditCards, investments);

  return {
    serverName: serverInfo.name || 'pluggy-passport-mcp',
    serverVersion: serverInfo.version,
    tools,
    connections,
    accounts,
    creditCards,
    transactions,
    investments,
    syncPayloads,
    toolCallLogs,
  };
}
