/**
 * Sanitiza labels de ferramentas e blocos de reasoning exibidos no
 * ThinkingProcessAccordion para evitar vazamento de inglês ou nomes
 * técnicos internos na UI em PT-BR.
 */

const TOOL_LABEL_MAP: Record<string, string> = {
  'hub describe action': 'Consultando detalhes da integração',
  'hub_describe_action': 'Consultando detalhes da integração',
  'hub execute action': 'Executando ação na integração',
  'hub_execute_action': 'Executando ação na integração',
  'hub search tools': 'Buscando ferramentas da integração',
  'hub_search_tools': 'Buscando ferramentas da integração',
  'hub list tools': 'Listando ferramentas da integração',
  'hub_list_tools': 'Listando ferramentas da integração',
};

const ENGLISH_PREFIX_RE =
  /^(analyzing|i am now|i'm now|i will|i'll|let me|looking at|checking|scanning|reviewing|filtering|searching|reading|fetching|calling|updating|preparing|processing|evaluating|considering|examining|inspecting|parsing|summarizing|identifying|retrieving|listing|finding|getting|running|executing|thinking|deciding|planning|now i|next i|first,? i)\b/i;

const ENGLISH_STOPWORDS = new Set([
  'the',
  'and',
  'to',
  'from',
  'with',
  'this',
  'that',
  'for',
  'are',
  'is',
  'in',
  'of',
  'not',
  'now',
  'latest',
  'incoming',
  'previews',
  'alerts',
  'allowing',
  'quickly',
  'over',
  'will',
  'would',
  'should',
  'could',
  'have',
  'has',
  'been',
  'into',
  'about',
  'before',
  'after',
  'their',
  'them',
  'they',
  'these',
  'those',
  'which',
  'when',
  'where',
  'while',
  'need',
  'needs',
  'filter',
  'scan',
  'scanning',
  'message',
  'messages',
  'notification',
  'notifications',
  'recent',
  'tool',
  'tools',
  'action',
  'actions',
]);

const PT_BR_STOPWORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'para',
  'com',
  'que',
  'não',
  'nao',
  'em',
  'uma',
  'um',
  'por',
  'os',
  'as',
  'estou',
  'vou',
  'analisando',
  'verificando',
  'buscando',
  'consultando',
  'executando',
  'agora',
  'aqui',
  'mais',
  'como',
  'sobre',
  'entre',
  'também',
  'tambem',
  'seu',
  'sua',
  'seus',
  'suas',
  'meu',
  'minha',
  'pelo',
  'pela',
  'nos',
  'nas',
  'isso',
  'essa',
  'esse',
  'este',
  'esta',
  'ainda',
  'já',
  'ja',
]);

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s*[·•-]\s*(conclu[ií]do|em andamento|executando|ok|done|completed)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractStatusSuffix(raw: string): string {
  const match = raw.match(/\s*([·•-]\s*(conclu[ií]do|em andamento|executando))$/i);
  return match ? ` ${match[1].trim()}` : '';
}

function humanizeFallbackLabel(raw: string): string {
  const withoutPrefix = raw
    .trim()
    .replace(/^hub[\s_]+/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!withoutPrefix) {
    return 'Executando etapa';
  }
  return withoutPrefix.charAt(0).toUpperCase() + withoutPrefix.slice(1);
}

/**
 * Traduz labels técnicos de ferramentas (ex.: `hub describe action`)
 * para descrições limpas em PT-BR.
 */
export function translateToolLabelToPtBr(raw: string): string {
  if (!raw || !raw.trim()) return 'Executando etapa';

  const statusSuffix = extractStatusSuffix(raw);
  const key = normalizeKey(raw);
  const underscoreKey = key.replace(/\s+/g, '_');

  const mapped = TOOL_LABEL_MAP[key] || TOOL_LABEL_MAP[underscoreKey];
  if (mapped) {
    return `${mapped}${statusSuffix}`;
  }

  // Trata casos parciais como "hub describe ..." ou "hub execute ..."
  if (/^hub[\s_]+describe/i.test(key)) {
    return `Consultando detalhes da integração${statusSuffix}`;
  }
  if (/^hub[\s_]+execute/i.test(key)) {
    return `Executando ação na integração${statusSuffix}`;
  }
  if (/^hub[\s_]+search/i.test(key)) {
    return `Buscando ferramentas da integração${statusSuffix}`;
  }

  const base = raw.slice(0, statusSuffix ? raw.length - statusSuffix.length : raw.length);
  if (/^hub[\s_]+/i.test(base.trim()) || base.includes('_')) {
    return `${humanizeFallbackLabel(base)}${statusSuffix}`;
  }

  return raw.trim();
}

/**
 * Detecta de forma conservadora se um texto de reasoning está em inglês.
 */
export function isLikelyEnglishReasoning(text: string): boolean {
  const cleaned = text.replace(/\*\*/g, '').replace(/[`*_>#~]/g, ' ').trim();
  if (!cleaned) return false;

  if (ENGLISH_PREFIX_RE.test(cleaned)) {
    return true;
  }

  const tokens = cleaned
    .toLowerCase()
    .split(/[^a-zà-öø-ÿ']+/)
    .filter((t) => t.length > 1);

  if (tokens.length === 0) return false;

  let enCount = 0;
  let ptCount = 0;

  for (const token of tokens) {
    if (ENGLISH_STOPWORDS.has(token)) enCount += 1;
    if (PT_BR_STOPWORDS.has(token)) ptCount += 1;
  }

  if (enCount >= 2 && enCount > ptCount) {
    return true;
  }

  if (tokens.length <= 6 && enCount >= 1 && ptCount === 0) {
    return true;
  }

  return false;
}

/**
 * Remove parágrafos ou blocos inteiros de reasoning em inglês,
 * preservando apenas conteúdo legitimamente em PT-BR.
 */
export function sanitizeReasoningText(text: string | undefined | null): string | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const lines = trimmed
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const safeLines = lines.filter((line) => !isLikelyEnglishReasoning(line));
  if (safeLines.length === 0) {
    return null;
  }

  return safeLines.join('\n');
}
