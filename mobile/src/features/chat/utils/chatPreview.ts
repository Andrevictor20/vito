// Higienização de títulos e prévias do drawer (§10: nunca vazar erro técnico).

const TECH_PATTERNS = [
  /fetch failed/i,
  /unknownhost/i,
  /java\.net\./i,
  /HTTP \d{3}/,
  /exception/i,
  /stack ?trace/i,
  /TypeError|ReferenceError|SyntaxError/,
  /https?:\/\/\S+/,
  /max number of llm calls exceeded/i,
];

const CONNECTOR_MENTION_RE = /\[Usar integração:\s*([^\]]+)\]\s*/gi;

function stripConnectorMentions(raw: string): string {
  const input = raw || '';
  if (!/\[Usar integração:/i.test(input)) return input;
  const labels: string[] = [];
  const withoutTags = input
    .replace(CONNECTOR_MENTION_RE, (_match, group: string) => {
      for (const part of group.split(',')) {
        const cleanName = part.replace(/\([^)]*\)/g, '').trim();
        if (cleanName) labels.push(`@${cleanName}`);
      }
      return '';
    })
    .trim();
  if (withoutTags) return withoutTags;
  return labels.join(' ');
}

/** Remove marcações cruas de Markdown e termos técnicos em prévias da lista de conversas. */
export function stripPreviewMarkup(raw: string): string {
  return stripConnectorMentions(raw || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`#>~]+/g, '')
    .replace(/safe-to-spend/gi, 'Disponível para gastar')
    .replace(/\(\s*geração interrompida\s*\)/gi, 'Resposta interrompida')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Remove quebras de linha, colapsa espaços e corta no limite sem quebrar palavra. */
export function cleanSnippet(raw: string, maxLen = 32): string {
  const flat = stripPreviewMarkup(raw);
  if (flat.length <= maxLen) return flat;
  const cut = flat.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLen / 2 ? cut.slice(0, lastSpace) : cut).trim() + '...';
}

/** Título semântico a partir da primeira mensagem do usuário. */
export function semanticTitle(firstUserText: string | undefined, fallback = 'Conversa Atual'): string {
  if (!firstUserText || !firstUserText.trim()) return fallback;
  const cleaned = stripConnectorMentions(firstUserText.trim());
  if (!cleaned) return fallback;
  // Corta na primeira pontuação forte para virar "título", não frase.
  const head = cleaned.split(/[.!?\n]/)[0];
  return cleanSnippet(head, 34) || fallback;
}

/** Prévia segura: limpa markdown e troca texto com cara de erro técnico por mensagem amigável. */
export function humanizePreview(raw: string | undefined): string {
  const text = (raw || '').trim();
  if (!text) return 'Sem mensagens';
  if (/max number of llm calls exceeded/i.test(text)) {
    return 'A resposta precisou ser interrompida';
  }
  if (TECH_PATTERNS.some((re) => re.test(text))) {
    return 'Falha de conexão — toque para resgatar a conversa';
  }
  const cleaned = stripPreviewMarkup(text);
  if (!cleaned) return 'Sem mensagens';
  return cleaned.length > 60 ? cleanSnippet(cleaned, 60) : cleaned;
}
