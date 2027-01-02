import type {
  Bot,
  BotAgendaItem,
  BotCommuteResult,
  BotFinanceMetric,
  BotNewsItem,
  BotPriceOffer,
  BotPricePoint,
  BotRunReport,
  BotStructuredResult,
  BotStructuredResultKind,
} from '../types/routines';

export interface ResolvedRoutineResult {
  kind: BotStructuredResultKind;
  ranAt?: string;
  summary: string;
  verified: string[];
  actionsDone: string[];
  structured: BotStructuredResult;
}

const KNOWN_STORES = [
  'Amazon',
  'Mercado Livre',
  'Magazine Luiza',
  'Magalu',
  'Buscapé',
  'Zoom',
  'Casas Bahia',
  'KaBuM',
  'Shopee',
  'Fast Shop',
];

function parseBRLNumber(raw: string): number {
  const cleaned = raw.replace(/R\$\s*/i, '').replace(/\./g, '').replace(',', '.').trim();
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function formatBRL(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '';
  return `R$ ${val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function inferRoutineKind(bot: Pick<Bot, 'category' | 'title' | 'goal' | 'actions'>): BotStructuredResultKind {
  const hasAction = (key: string) => bot.actions?.some((a) => a.action_key === key);
  if (hasAction('route') || hasAction('leave')) return 'commute';
  if (hasAction('spend')) return 'finance';

  const haystack = `${bot.category || ''} ${bot.title || ''} ${bot.goal || ''}`.toLowerCase();
  if (/(preço|preco|price|oferta|shopping|promo|smartphone|celular|notebook|voo|passagem)/.test(haystack)) {
    return 'price';
  }
  if (/(trânsito|transito|commute|rota|route|hora de sair|aeroporto|deslocamento|tráfego)/.test(haystack)) {
    return 'commute';
  }
  if (/(notícia|noticia|news|manchete|resumo diário|newsletter)/.test(haystack)) {
    return 'news';
  }
  if (/(finança|financa|finance|gasto|fatura|orçamento|orcamento|saldo|despesa)/.test(haystack)) {
    return 'finance';
  }
  if (/(agenda|reunião|reuniao|calendar|compromisso|e-mail|email)/.test(haystack)) {
    return 'agenda';
  }
  return 'general';
}

function collectLines(report?: BotRunReport, lastLine?: string): string[] {
  const lines: string[] = [];
  const pushSplit = (text?: string) => {
    if (!text) return;
    for (const part of text.split('\n')) {
      const p = part.trim();
      if (p) lines.push(p);
    }
  };
  report?.verified?.forEach(pushSplit);
  if (lines.length === 0) pushSplit(report?.summary || lastLine);
  return lines;
}

const GENERIC_HOMEPAGE_PATHS = new Set([
  '',
  'home',
  'index',
  'index.html',
  'ofertas',
  'promocoes',
  'pt',
  'br',
  'pt-br',
]);

const PRODUCT_QUERY_KEYS = ['q', 'k', 'search', 'p', 'item', 'id'];

export function isDirectOfferUrl(rawUrl?: string): boolean {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (!parsed.hostname) return false;
    const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (!GENERIC_HOMEPAGE_PATHS.has(cleanPath)) return true;
    for (const key of PRODUCT_QUERY_KEYS) {
      if (parsed.searchParams.get(key)?.trim()) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function extractOffersFromLines(lines: string[]): BotPriceOffer[] {
  const offers: BotPriceOffer[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const m = line.match(/R\$\s*([\d.]+(?:,\d{1,2})?)/);
    if (!m) continue;
    const price = parseBRLNumber(m[1]);
    if (price <= 0) continue;
    const lower = line.toLowerCase();
    const store = KNOWN_STORES.find((s) => lower.includes(s.toLowerCase())) || (offers.length === 0 ? 'Menor oferta' : '');
    if (!store || seen.has(store)) continue;
    seen.add(store);
    const urlMatch = line.match(/https?:\/\/[^\s)\]]+/);
    const rawUrl = urlMatch?.[0];
    const instMatch = line.match(/\d{1,2}x\s*(?:de\s*R\$\s*[\d.,]+|sem juros)/i);
    offers.push({
      store,
      price,
      display: `R$ ${m[1]}`,
      installment: instMatch?.[0],
      url: isDirectOfferUrl(rawUrl) ? rawUrl : undefined,
    });
  }
  return offers;
}

function buildHistoryFromRuns(runs: BotRunReport[] | undefined, currentBest?: number): BotPricePoint[] {
  const pts: BotPricePoint[] = [];
  if (runs && runs.length > 0) {
    for (let i = runs.length - 1; i >= 0; i--) {
      const r = runs[i];
      const existing = r.structured?.price?.best_price;
      const fallbackMatch = `${r.summary} ${(r.verified || []).join(' ')}`.match(/R\$\s*([\d.]+(?:,\d{1,2})?)/);
      const val = existing && existing > 0 ? existing : fallbackMatch ? parseBRLNumber(fallbackMatch[1]) : 0;
      if (val <= 0) continue;
      const d = r.ran_at ? new Date(r.ran_at) : null;
      const label =
        d && !Number.isNaN(d.getTime())
          ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
          : 'Ant.';
      pts.push({ label, value: val, at: r.ran_at });
    }
  }
  if (pts.length === 0 && currentBest && currentBest > 0) {
    pts.push({ label: 'Agora', value: currentBest });
  }
  return pts;
}

function extractNews(lines: string[]): BotNewsItem[] {
  return lines
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter((line) => line.length > 0 && !line.toLowerCase().includes('nada novo'))
    .slice(0, 6)
    .map((line) => {
      const urlMatch = line.match(/https?:\/\/[^\s)\]]+/);
      const clean = urlMatch ? line.replace(urlMatch[0], '').trim() : line;
      const colonIdx = clean.indexOf(': ');
      const title = colonIdx > 8 && colonIdx < 90 ? clean.slice(0, colonIdx).trim() : clean;
      const summary = colonIdx > 8 && colonIdx < 90 ? clean.slice(colonIdx + 2).trim() : undefined;
      const srcMatch = title.match(/\(([^)]{2,26})\)\s*$/);
      return {
        title,
        source: srcMatch?.[1],
        summary,
        url: urlMatch?.[0],
      };
    });
}

function extractCommute(bot: Bot, lines: string[], summary: string): BotCommuteResult {
  const joined = [summary, ...lines].join(' · ');
  const durMatch = joined.match(/(\d{1,3})\s*min/i);
  const distMatch = joined.match(/(\d+(?:[.,]\d+)?)\s*km/i);
  const timeMatch = joined.match(/\b([01]?\d|2[0-3]:[0-5]\d)\b/);
  const routeMatch = `${bot.goal} ${summary}`.match(/([A-Za-zÀ-ÿ0-9 ,.-]{3,36})\s*(?:->|→|até|para)\s*([A-Za-zÀ-ÿ0-9 ,.-]{3,36})/i);
  return {
    origin: routeMatch?.[1]?.trim(),
    destination: routeMatch?.[2]?.trim(),
    duration_sec: durMatch ? Number.parseInt(durMatch[1], 10) * 60 : undefined,
    distance_meters: distMatch ? Math.round(Number.parseFloat(distMatch[1].replace(',', '.')) * 1000) : undefined,
    leave_at: timeMatch?.[1],
    summary,
  };
}

function extractFinanceItems(lines: string[]): BotFinanceMetric[] {
  return lines
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((line) => {
      const m = line.match(/R\$\s*([\d.]+(?:,\d{1,2})?)/);
      const value = m ? `R$ ${m[1]}` : '—';
      const label = m ? line.replace(m[0], '').replace(/[:\- ]+$/, '').trim() || 'Resumo' : line;
      return { label, value, tone: 'neutral' as const };
    });
}

function extractAgendaItems(lines: string[]): BotAgendaItem[] {
  return lines
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((line) => {
      const m = line.match(/\b([01]?\d|2[0-3]:[0-5]\d)\b/);
      const title = m ? line.replace(m[0], '').replace(/^[\s\-às]+/, '').trim() || line : line;
      return { time: m?.[1], title };
    });
}

/**
 * Resolve o último resultado estruturado da rotina, aproveitando o payload do backend
 * ou extraindo metadados visuais do histórico/texto quando necessário.
 */
export function resolveRoutineLastResult(bot: Bot): ResolvedRoutineResult | null {
  const latestRun = bot.runs?.[0];
  const summary = (latestRun?.summary || bot.last_line || '').trim();
  const structuredSource = latestRun?.structured ?? bot.last_structured;
  if (!summary && !structuredSource && (!latestRun?.verified || latestRun.verified.length === 0)) {
    return null;
  }

  const kind = structuredSource?.kind || inferRoutineKind(bot);
  const lines = collectLines(latestRun, summary);
  const structured: BotStructuredResult = {
    ...(structuredSource || { kind }),
    kind,
  };

  if (kind === 'price') {
    const basePrice = { ...(structured.price || {}) };
    if (!basePrice.offers || basePrice.offers.length === 0) {
      basePrice.offers = extractOffersFromLines(lines);
    } else {
      basePrice.offers = basePrice.offers.map((offer) => ({
        ...offer,
        url: isDirectOfferUrl(offer.url) ? offer.url : undefined,
      }));
    }
    if (!basePrice.best_price && basePrice.offers.length > 0) {
      const best = [...basePrice.offers].sort((a, b) => (a.price || 0) - (b.price || 0))[0];
      basePrice.best_price = best.price;
      basePrice.best_display = best.display;
      basePrice.best_store = best.store;
    }
    if (!basePrice.history || basePrice.history.length === 0) {
      basePrice.history = buildHistoryFromRuns(bot.runs, basePrice.best_price);
    }
    structured.price = basePrice;
  } else if (kind === 'news' && (!structured.news || structured.news.length === 0)) {
    structured.news = extractNews(lines);
  } else if (kind === 'commute' && !structured.commute) {
    structured.commute = extractCommute(bot, lines, summary);
  } else if (kind === 'finance' && !structured.finance) {
    const firstPrice = summary.match(/R\$\s*([\d.]+(?:,\d{1,2})?)/);
    structured.finance = {
      headline_label: firstPrice ? 'Valor monitorado' : undefined,
      headline_value: firstPrice ? `R$ ${firstPrice[1]}` : undefined,
      items: extractFinanceItems(lines),
    };
  } else if (kind === 'agenda' && (!structured.agenda || structured.agenda.length === 0)) {
    structured.agenda = extractAgendaItems(lines);
  }

  return {
    kind,
    ranAt: latestRun?.ran_at || bot.last_run_at,
    summary,
    verified: latestRun?.verified || [],
    actionsDone: latestRun?.actions_done || [],
    structured,
  };
}
