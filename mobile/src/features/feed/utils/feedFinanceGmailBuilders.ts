import { api } from '../../../services/api';
import type { FinanceAccount, FinancePayableBill } from '../../finance/types/finance';
import type { ScannedBill, UrgentEmail } from '../../profile/services/gmailApi';
import type { FeedItem } from '../types/feed';

const BRL = (v: number): string =>
  `R$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function formatShortDate(iso?: string): string {
  if (!iso) return 'Em breve';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

let cachedGmailAt = 0;
let cachedGmailBills: ScannedBill[] = [];
let cachedGmailUrgent: UrgentEmail[] = [];

export async function loadCachedGmailHighlights(): Promise<{ bills: ScannedBill[]; urgent: UrgentEmail[] }> {
  const now = Date.now();
  if (now - cachedGmailAt < 180_000 && (cachedGmailBills.length > 0 || cachedGmailUrgent.length > 0)) {
    return { bills: cachedGmailBills, urgent: cachedGmailUrgent };
  }
  const status = await api.getGmailStatus().catch(() => null);
  if (!status?.connected) return { bills: [], urgent: [] };
  const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2600));
  const scanPromise = api.scanGmail({ days: 5, limit: 6 }).catch(() => null);
  const res = await Promise.race([scanPromise, timeoutPromise]);
  if (res) {
    cachedGmailAt = now;
    cachedGmailBills = res.bills ?? [];
    cachedGmailUrgent = res.urgent_emails ?? [];
  }
  return { bills: cachedGmailBills, urgent: cachedGmailUrgent };
}

export function buildGmailUrgentItems(emails: UrgentEmail[], nowIso: string): FeedItem[] {
  return emails.slice(0, 3).map((em) => {
    const senderRaw = (em.sender || 'Contato').trim();
    const senderName = senderRaw.replace(/<[^>]+>/g, '').trim() || senderRaw;
    const firstName = senderName.split(/\s+/)[0] || senderName;
    const addrMatch = senderRaw.match(/<([^>]+)>/);
    const toEmail = addrMatch ? addrMatch[1] : senderRaw;
    const subj = em.subject?.startsWith('Re:') ? em.subject : `Re: ${em.subject || 'Seu e-mail'}`;
    const snippetHint = (em.snippet || em.urgency_reason || '').replace(/\s+/g, ' ').trim();
    const replyBody = snippetHint
      ? `Oi, ${firstName}. Vi seu e-mail sobre "${em.subject}" (${snippetHint.slice(0, 110)}${snippetHint.length > 110 ? '...' : ''}). Já estou acompanhando e te retorno em breve.`
      : `Oi, ${firstName}. Recebi sua mensagem sobre "${em.subject}" e retorno com a confirmação em seguida.`;
    return {
      id: `agg-gmail-${em.id || em.email_id}`,
      user_id: '',
      kind: 'cross_app_action',
      icon_key: 'email_reply',
      topic: 'email',
      title: em.subject ? `Responder: ${em.subject}` : `Responder e-mail de ${senderName}`,
      body_markdown: replyBody,
      source_links: [],
      action_label: 'Enviar',
      provenance: {
        source: 'Gmail',
        _brandApp: 'gmail',
        _decisionSub: 'Rascunho pronto · nada sai sem seu ok',
        _entityKind: 'gmail_reply',
        _emailTo: toEmail,
        _emailSubject: subj,
        _editMode: 'email',
        _draftRows: [
          { label: 'Para', value: senderName },
          { label: 'Assunto', value: subj },
        ],
      },
      score: 97,
      feedback_state: 'none',
      group_key: `gmail:${em.email_id || em.id}`,
      created_at: em.received_at || nowIso,
    };
  });
}

export function buildBillFeedItems(
  bills: FinancePayableBill[],
  scannedBills: ScannedBill[],
  nowIso: string,
): FeedItem[] {
  const out: FeedItem[] = [];
  const seenKeys = new Set<string>();
  for (const b of bills.slice(0, 3)) {
    const key = `${(b.issuer_name || b.title).toLowerCase()}:${b.amount}`;
    seenKeys.add(key);
    const dueText = formatShortDate(b.due_date);
    const code = b.barcode_line || b.pix_copy_paste || '';
    out.push({
      id: `agg-bill-${b.id || b.title}`,
      user_id: '',
      kind: 'cross_app_action',
      icon_key: 'scissors_receipt',
      topic: 'financas',
      title: `Pagar ${b.title}`,
      body_markdown: code ? 'Código pronto para copiar ou marcar como pago.' : 'Nada é pago sem seu ok.',
      source_links: [],
      action_label: 'Pagar',
      provenance: {
        source: b.issuer_name || 'Finanças',
        _brandApp: 'bank',
        _decisionSub: `Vence ${dueText} · nada é pago sem seu ok`,
        _entityKind: 'payable_bill',
        _billId: b.id || '',
        _barcodeLine: code,
        _billAmount: BRL(b.amount),
        _billDue: dueText,
        _editMode: 'payment',
        _draftRows: [
          { label: 'Favorecido', value: `${b.issuer_name || b.title}${code ? ' · código pronto' : ' · débito manual'}` },
          { label: 'Valor', value: BRL(b.amount) },
          { label: 'Vencimento', value: dueText },
        ],
      },
      score: 96,
      feedback_state: 'none',
      group_key: `bill:${b.id || key}`,
      created_at: b.due_date || nowIso,
    });
  }
  for (const sb of scannedBills.slice(0, 2)) {
    const sender = (sb.sender || sb.subject || 'Boleto no Gmail').replace(/<[^>]+>/g, '').trim();
    const key = `${sender.toLowerCase()}:${sb.amount}`;
    if (seenKeys.has(key)) continue;
    const dueText = formatShortDate(sb.due_date);
    out.push({
      id: `agg-scanbill-${sb.id || sb.email_id}`,
      user_id: '',
      kind: 'cross_app_action',
      icon_key: 'scissors_receipt',
      topic: 'financas',
      title: `Pagar ${sb.subject || sender}`,
      body_markdown: sb.linha_digitavel ? 'Boleto detectado no Gmail · linha digitável pronta.' : 'Nada é pago sem seu ok.',
      source_links: [],
      action_label: 'Pagar',
      provenance: {
        source: 'Gmail · Boletos',
        _brandApp: 'bank',
        _decisionSub: `Vence ${dueText} · nada é pago sem seu ok`,
        _entityKind: 'payable_bill',
        _barcodeLine: sb.linha_digitavel || '',
        _billAmount: BRL(sb.amount),
        _billDue: dueText,
        _editMode: 'payment',
        _draftRows: [
          { label: 'Favorecido', value: sender },
          { label: 'Valor', value: BRL(sb.amount) },
          { label: 'Vencimento', value: dueText },
        ],
      },
      score: 95,
      feedback_state: 'none',
      group_key: `scanbill:${sb.email_id || sb.id}`,
      created_at: sb.received_at || nowIso,
    });
  }
  return out;
}

export function buildFinanceCardAlerts(accounts: FinanceAccount[], nowIso: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const acc of accounts) {
    if (acc.account_type !== 'CREDIT' || acc.balance <= 0) continue;
    const limitPct = acc.credit_limit && acc.credit_limit > 0
      ? Math.round((acc.balance / acc.credit_limit) * 100)
      : null;
    const cardLabel = acc.institution_name || acc.name || 'Cartão';
    const dayHint = acc.closing_day ? `fecha dia ${acc.closing_day}` : acc.due_day ? `vence dia ${acc.due_day}` : 'em aberto';
    out.push({
      id: `agg-card-${acc.id}`,
      user_id: '',
      kind: 'loop_hygiene',
      icon_key: 'card_due',
      topic: 'financas',
      title: `Fatura ${cardLabel} ${dayHint}`,
      body_markdown: `Novo · ${BRL(acc.balance)}${limitPct !== null ? ` · limite usado em ${limitPct}%` : ''}`,
      source_links: [],
      provenance: {
        source: 'Cartões',
        _entityKind: 'finance_card',
        _compactDecision: true,
      },
      score: 84,
      feedback_state: 'none',
      group_key: `card:${acc.id}`,
      created_at: acc.updated_at || nowIso,
    });
  }
  return out.slice(0, 2);
}
