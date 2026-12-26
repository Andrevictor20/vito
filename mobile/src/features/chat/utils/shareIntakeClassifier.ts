export type ShareIntakeKind = 'price_watch' | 'bill_due' | 'collaboration' | 'note';

export interface ShareIntakePayload {
  text?: string;
  url?: string;
  mimeType?: string;
  fileName?: string;
}

export interface ShareIntakeSuggestion {
  kind: ShareIntakeKind;
  label: string;
  prompt: string;
  confidence: 'high' | 'medium';
}

const SHOPPING_HOST_RE = /(kabum\.com\.br|mercadolivre\.com\.br|amazon\.com\.br|magazineluiza\.com\.br|shopee\.com\.br)/i;
const BILL_RE = /(boleto|fatura|vencimento|pix|código de barras|codigo de barras|nota fiscal|danfe)/i;
const COLLAB_RE = /(roteiro|viagem|lista|jantar|presente|grupo|planejar|colabora)/i;

/**
 * Classifica itens recebidos via Share Sheet nativo em <1ms de forma determinística.
 * Mantém a lista ordenada pela ação mais provável em 1 toque.
 */
export function classifyShareIntake(payload: ShareIntakePayload): ShareIntakeSuggestion[] {
  const combined = [payload.url, payload.fileName, payload.text].filter(Boolean).join(' ').trim();
  const isPdf = (payload.mimeType || '').toLowerCase().includes('pdf') || /\.pdf$/i.test(payload.fileName || '');

  const primary: ShareIntakeSuggestion[] = [];

  if (payload.url && SHOPPING_HOST_RE.test(payload.url)) {
    primary.push({
      kind: 'price_watch',
      label: 'Monitorar preço',
      prompt: `Monitore o preço deste produto e me avise se baixar: ${payload.url}`,
      confidence: 'high',
    });
  }

  if (isPdf || BILL_RE.test(combined)) {
    primary.push({
      kind: 'bill_due',
      label: 'Agendar vencimento',
      prompt: `Analise este boleto/conta e agende o vencimento para mim: ${combined}`,
      confidence: 'high',
    });
  }

  if (COLLAB_RE.test(combined)) {
    primary.push({
      kind: 'collaboration',
      label: 'Criar Colaboração',
      prompt: `Crie uma Colaboração com base nisto: ${combined}`,
      confidence: 'medium',
    });
  }

  const defaults: ShareIntakeSuggestion[] = [
    {
      kind: 'note',
      label: 'Salvar nota',
      prompt: `Salve e organize esta informação na minha memória: ${combined}`,
      confidence: 'medium',
    },
    {
      kind: 'collaboration',
      label: 'Criar Colaboração',
      prompt: `Crie uma Colaboração com base nisto: ${combined}`,
      confidence: 'medium',
    },
    {
      kind: 'price_watch',
      label: 'Monitorar preço',
      prompt: `Acompanhe o preço e novidades sobre: ${combined}`,
      confidence: 'medium',
    },
  ];

  const seen = new Set<ShareIntakeKind>();
  const out: ShareIntakeSuggestion[] = [];
  for (const item of [...primary, ...defaults]) {
    if (seen.has(item.kind)) continue;
    seen.add(item.kind);
    out.push(item);
  }
  return out.slice(0, 4);
}
