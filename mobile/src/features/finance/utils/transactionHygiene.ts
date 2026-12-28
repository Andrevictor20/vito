export interface HygieneTransactionLike {
  description?: string | null;
  category?: string | null;
  transaction_type?: string | null;
  ignored_in_totals?: boolean | null;
  is_internal_transfer?: boolean | null;
}

export interface HygieneAccountLike {
  name?: string | null;
  institution_name?: string | null;
  account_type?: string | null;
}

const MERCHANT_CLEAN_RULES: Array<[RegExp, string]> = [
  [/^compra\s+no\s+(?:d[eé]bito|cr[eé]dito)\s*\|\s*/i, ''],
  [/^transfer[eê]ncia\s+recebida\s*\|\s*/i, 'Pix recebido · '],
  [/^transfer[eê]ncia\s+enviada(?:\s+pelo\s+pix)?\s*\|\s*/i, 'Pix · '],
  [/^(?:di|dl|pag|mp|ec|sq|eebanx)\s*\*\s*/i, ''],
  [/\binfpay\s*\*\s*/i, ''],
  [/^uber\b.*$/i, 'Uber'],
  [/^uberrides.*$/i, 'Uber'],
  [/^ifood\b.*$/i, 'iFood'],
  [/^ifd\s*\*\s*/i, 'iFood '],
  [/^pag\s*\*\s*/i, ''],
  [/^nu\s+pagamentos(?:\s+s\.?a\.?)?.*$/i, 'Nubank'],
  [/^banco\s+inter(?:\s+s\.?a\.?)?.*$/i, 'Inter'],
  [/^amazon\s*(?:prime|br|mktplc).*$/i, 'Amazon Prime'],
  [/^google\s*(?:\*\s*)?(?:one|storage|google one).*$/i, 'Google One'],
  [/^spotify\b.*$/i, 'Spotify'],
  [/^netflix\b.*$/i, 'Netflix'],
  [/^claro\s*(?:residencial|internet|movel|tv)?\b.*$/i, 'Claro'],
  [/^drogaria\s+s(?:a|ã)o\s+paulo.*$/i, 'Drogaria São Paulo'],
];

const CATEGORY_PT_BR: Record<string, string> = {
  groceries: 'Mercado',
  supermarket: 'Mercado',
  'taxi and ride-hailing': 'Transporte',
  transportation: 'Transporte',
  transport: 'Transporte',
  ride: 'Transporte',
  telecommunications: 'Internet e Celular',
  internet: 'Internet e Celular',
  telecom: 'Internet e Celular',
  school: 'Educação',
  education: 'Educação',
  'credit card payment': 'Pagamento de fatura',
  'same person transfer': 'Transferência interna',
  'internal transfer': 'Transferência interna',
  transfer: 'Transferências',
  transfers: 'Transferências',
  restaurants: 'Restaurantes',
  food: 'Alimentação',
  dining: 'Restaurantes',
  pharmacy: 'Saúde',
  health: 'Saúde',
  healthcare: 'Saúde',
  entertainment: 'Lazer',
  subscriptions: 'Assinaturas',
  digital: 'Assinaturas',
  streaming: 'Assinaturas',
  'video streaming': 'Streaming de vídeo',
  'music streaming': 'Streaming de música',
  'digital services': 'Serviços digitais',
  'transfer - pix': 'Pix',
  'transfer - internal': 'Transferência interna',
  shopping: 'Compras',
  housing: 'Moradia',
  rent: 'Aluguel',
  electricity: 'Energia elétrica',
  power: 'Energia elétrica',
  water: 'Água',
  gas: 'Gás',
  utilities: 'Contas de casa',
  income: 'Entradas',
  salary: 'Salário',
};

/**
 * Remove prefixos bancários ruidosos (ex.: "DI *Uberrides", "IFD*", "PAG*", "Nu Pagamentos S.A.")
 * e devolve um nome limpo e legível para exibição no extrato.
 */
export function cleanMerchantName(raw?: string | null): string {
  const original = (raw ?? '').trim();
  if (!original) return 'Movimentação';

  let cleaned = original.replace(/\s+/g, ' ');
  for (const [pattern, replacement] of MERCHANT_CLEAN_RULES) {
    if (pattern.test(cleaned)) {
      cleaned = cleaned.replace(pattern, replacement).trim();
    }
  }

  cleaned = cleaned.replace(/\s*\|\s*/g, ' · ').replace(/\s*[-•*]+\s*$/, '').trim();
  if (!cleaned) return original;

  // Normaliza apenas palavras completamente em caixa alta sem alterar siglas curtas.
  if (cleaned === cleaned.toUpperCase() && cleaned.length > 4) {
    cleaned = cleaned
      .toLowerCase()
      .replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
  }
  return cleaned;
}

/**
 * Traduz categorias técnicas em inglês (Pluggy) para uma taxonomia PT-BR amigável.
 */
export function translateCategoryPtBr(raw?: string | null): string {
  const key = (raw ?? '').trim().toLowerCase();
  if (!key) return 'Outros';
  if (CATEGORY_PT_BR[key]) return CATEGORY_PT_BR[key];

  for (const [en, pt] of Object.entries(CATEGORY_PT_BR)) {
    if (key.includes(en)) return pt;
  }
  return (raw ?? '').trim() || 'Outros';
}

/**
 * Identifica movimentações neutras (transferência interna, pagamento de fatura ou ignoradas)
 * que nunca devem ser somadas em Gastos do Mês ou Maiores Despesas.
 */
export function isNeutralMovement(tx: HygieneTransactionLike): boolean {
  if (tx.ignored_in_totals || tx.is_internal_transfer) return true;
  const cat = (tx.category ?? '').toLowerCase();
  const desc = (tx.description ?? '').toLowerCase();

  if (
    cat.includes('same person transfer') ||
    cat.includes('internal transfer') ||
    cat.includes('transferência interna') ||
    cat.includes('credit card payment') ||
    cat.includes('pagamento de fatura')
  ) {
    return true;
  }
  if (
    desc.includes('transferência interna') ||
    desc.includes('transferencia interna') ||
    desc.includes('pagamento de fatura') ||
    desc.includes('pagto fatura') ||
    desc.includes('mesma titularidade')
  ) {
    return true;
  }
  return false;
}

function normalizeIssuerLabel(raw?: string | null): string {
  const s = (raw ?? '').trim();
  if (!s || /^meu\s*pluggy$/i.test(s) || /^pluggy$/i.test(s)) return '';
  if (/nu\s+pagamentos|nubank/i.test(s)) return 'Nubank';
  if (/banco\s+inter|\binter\b/i.test(s)) return 'Inter';
  return cleanMerchantName(s);
}

/**
 * Diferencia cartões homônimos pelo emissor (ex.: "Gold" no Nubank -> "Nubank Gold"),
 * removendo razões sociais longas e evitando prefixar "MeuPluggy" ou duplicar o banco.
 */
export function formatCardDisplayName(acc: HygieneAccountLike): string {
  const rawName = (acc.name ?? '').trim();
  const inst = normalizeIssuerLabel(acc.institution_name);

  // Limpa razão social longa eventualmente já concatenada no próprio nome
  let name = rawName
    .replace(/nu\s+pagamentos(?:\s+s\.?a\.?)?(?:\s*-\s*institui[cç][aã]o\s+de\s+pagamento)?(?:\s*\([^)]*\))?/gi, '')
    .replace(/banco\s+inter(?:\s+s\.?a\.?)?/gi, '')
    .replace(/^meu\s*pluggy\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) name = rawName;

  if (!name) return inst || 'Cartão';
  if (!inst || inst === 'Movimentação') return name;

  const lowerName = name.toLowerCase();
  const lowerInst = inst.toLowerCase();
  if (lowerName.includes(lowerInst)) return name;
  return `${inst} ${name}`;
}
