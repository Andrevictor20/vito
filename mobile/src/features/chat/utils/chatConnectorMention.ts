export interface ConnectorMentionItem {
  id: string;
  slug: string;
  name: string;
  connected: boolean;
  logo?: string;
  icon?: string;
  color?: string;
  description?: string;
}

export interface ConnectorTriggerMatch {
  trigger: '@' | '/';
  query: string;
  startIndex: number;
}

/**
 * Detecta se o texto termina com um gatilho de conector (`@query` ou `/query`)
 * no início da linha ou após espaço/quebra de linha.
 */
export function detectConnectorTrigger(text: string): ConnectorTriggerMatch | null {
  if (!text) return null;
  const match = text.match(/(?:^|[\s\n])([@/])([^\s@/]*)$/);
  if (!match) return null;
  const trigger = match[1] as '@' | '/';
  const query = match[2] || '';
  const triggerOffset = match[0].lastIndexOf(trigger);
  const startIndex = (match.index ?? 0) + triggerOffset;
  return { trigger, query, startIndex };
}

/**
 * Filtra conectores por nome, slug ou descrição, priorizando os conectados.
 */
export function filterConnectors(
  connectors: ConnectorMentionItem[],
  query: string
): ConnectorMentionItem[] {
  const q = query.trim().toLowerCase();
  const list = connectors.filter((c) => {
    if (!q) return c.connected;
    return (
      c.name.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      (c.description || '').toLowerCase().includes(q)
    );
  });
  return list.sort((a, b) => Number(b.connected) - Number(a.connected)).slice(0, 8);
}

/**
 * Remove o fragmento `@query` ou `/query` do texto após selecionar um conector como chip.
 */
export function applyConnectorMention(
  text: string,
  triggerMatch: ConnectorTriggerMatch
): string {
  const before = text.slice(0, triggerMatch.startIndex).trimEnd();
  return before ? `${before} ` : '';
}

/**
 * Prefixa o prompt com instruções explícitas das integrações selecionadas pelo usuário.
 */
export function buildPromptWithConnectors(
  text: string,
  activeConnectors: Array<{ slug: string; name: string }>
): string {
  const trimmed = text.trim();
  if (!activeConnectors || activeConnectors.length === 0) return trimmed;
  const tags = activeConnectors.map((c) => `${c.name} (${c.slug})`).join(', ');
  return `[Usar integração: ${tags}]\n${trimmed}`;
}

export interface ParsedConnectorMention {
  name: string;
  slug: string;
}

/**
 * Extrai menções de integração do prefixo `[Usar integração: Nome (slug), ...]` gerado no envio.
 */
export function parseConnectorMentionsFromMessage(text: string): {
  connectors: ParsedConnectorMention[];
  body: string;
} {
  if (!text) return { connectors: [], body: '' };
  const match = text.match(/^\[Usar integração:\s*([^\]]+)\]\n?([\s\S]*)$/);
  if (!match) return { connectors: [], body: text };

  const rawTags = match[1] || '';
  const body = (match[2] || '').trim();
  const connectors: ParsedConnectorMention[] = [];

  for (const part of rawTags.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const itemMatch = trimmed.match(/^(.+?)\s*\(([^)]+)\)$/);
    if (itemMatch) {
      const name = itemMatch[1].trim();
      const slug = itemMatch[2].trim();
      if (name && slug) connectors.push({ name, slug });
    } else {
      connectors.push({ name: trimmed, slug: trimmed.toLowerCase().replace(/\s+/g, '_') });
    }
  }

  if (connectors.length === 0) return { connectors: [], body: text };
  return { connectors, body };
}
