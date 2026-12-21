import type {
  ChatBooking,
  ChatCardPayload,
  ChatMeeting,
  ChatMessage,
  AssistantChatResponse,
  ChatWhatsAppMessage,
  ChatGmailMessage,
} from '../../../types';

// Helpers puros de formatação para os cards inline do chat (testáveis).

// Duração entre dois ISO datetimes: "45 min", "1h", "1h30", "2h05".
export const formatEventDuration = (startAt: string, endAt: string): string => {
  const start = new Date(startAt).getTime();
  const end = new Date(endAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return '';
  const mins = Math.round((end - start) / 60000);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
};

// "Vence 20/10 14:00" ou "Sem prazo".
export const formatTodoDue = (dueDate?: string): string => {
  if (!dueDate) return 'Sem prazo';
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return 'Sem prazo';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `Vence ${day}/${month} ${hh}:${mm}`;
};

// "20/10" ou "Sem data" (para scheduled_date YYYY-MM-DD ou ISO).
export const formatScheduledDate = (scheduledDate?: string): string => {
  if (!scheduledDate) return 'Sem data';
  const m = scheduledDate.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}`;
  const d = new Date(scheduledDate);
  if (Number.isNaN(d.getTime())) return 'Sem data';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// "[1,2,3,4,5,6,7]" -> "todos os dias" | "dias úteis" | "fim de semana".
export const formatBookingDays = (daysOfWeek?: string): string => {
  if (!daysOfWeek) return 'todos os dias';
  const nums = daysOfWeek.match(/\d/g)?.map(Number) ?? [];
  if (nums.length === 0) return 'todos os dias';
  const set = new Set(nums);
  const all = [1, 2, 3, 4, 5, 6, 7].every((d) => set.has(d));
  if (all) return 'todos os dias';
  const weekdays = [1, 2, 3, 4, 5].every((d) => set.has(d)) && !set.has(6) && !set.has(7);
  if (weekdays) return 'dias úteis';
  const weekend = set.has(6) && set.has(7) && ![1, 2, 3, 4, 5].some((d) => set.has(d));
  if (weekend) return 'fim de semana';
  const names = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
  return [...set].sort().map((d) => names[d] ?? d).join(' · ');
};

// "30 min · 09:00–18:00 · todos os dias".
export const formatBookingWindow = (booking: ChatBooking): string => {
  const parts: string[] = [];
  if (booking.duration_minutes) parts.push(`${booking.duration_minutes} min`);
  if (booking.start_hour && booking.end_hour) {
    parts.push(`${booking.start_hour}–${booking.end_hour}`);
  }
  parts.push(formatBookingDays(booking.days_of_week));
  return parts.join(' · ');
};

// Link preferencial para exibir/copiar: short primeiro.
export const bookingDisplayLink = (booking: ChatBooking): string =>
  booking.short_url || booking.public_url || '';

// Frequência do radar em PT-BR: "Diário de manhã · 08:30".
export const formatTriggerSchedule = (frequency?: string, scheduledTime?: string): string => {
  const freqMap: Record<string, string> = {
    daily_morning: 'Diário de manhã',
    daily_evening: 'Diário à noite',
    hourly: 'De hora em hora',
    immediate: 'Imediato',
  };
  const freq = (frequency && freqMap[frequency]) || 'Diário de manhã';
  if (scheduledTime) return `${freq} · ${scheduledTime}`;
  return freq;
};
export const formatRecurrenceLabel = (recurrence?: string): string | null => {
  switch ((recurrence || '').toUpperCase()) {
    case 'DAILY':
      return 'Repete diariamente';
    case 'WEEKLY':
      return 'Repete semanalmente';
    case 'MONTHLY':
      return 'Repete mensalmente';
    default:
      return null;
  }
};

export const formatMeetingMode = (mode?: string): string => {
  if (mode === 'group_consensus') return 'Enquete em Grupo (Consenso)';
  if (mode === 'one_on_one') return 'Reunião 1-on-1';
  return 'Reunião';
};

export const meetingDisplayLink = (meeting: ChatMeeting): string =>
  meeting.short_url || meeting.public_url || '';

export const toChatMeeting = (res: AssistantChatResponse): ChatMeeting | undefined => {
  if (!res.meeting) return undefined;
  const m = res.meeting;
  const slotsCount = 'slots' in m && Array.isArray(m.slots) ? m.slots.length : undefined;
  const shortUrl = 'short_url' in m ? m.short_url : undefined;
  const publicUrl = 'public_url' in m ? m.public_url : undefined;

  return {
    id: m.id,
    title: m.title,
    description: m.description,
    duration_minutes: m.duration_minutes,
    mode: m.mode,
    status: m.status,
    short_url: shortUrl || res.meeting_short_url || undefined,
    public_url: publicUrl || res.meeting_url || undefined,
    whatsapp_url: res.meeting_whatsapp_url || undefined,
    slots_count: slotsCount,
  };
};

// Normaliza o booking da resposta do chat para o card: mescla o objeto
// booking com as URLs top-level (booking_url / booking_short_url).
export const toChatBooking = (res: AssistantChatResponse): ChatBooking | undefined => {
  if (!res.booking) return undefined;
  return {
    ...res.booking,
    public_url: res.booking.public_url || res.booking_url || undefined,
    short_url: res.booking.short_url || res.booking_short_url || undefined,
  };
};

export const isConnectionAbortError = (err: unknown): boolean => {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('software caused connection abort') ||
    lower.includes('connection abort') ||
    lower.includes('econnaborted') ||
    lower.includes('stream was reset') ||
    lower.includes('internal_error') ||
    lower.includes('stream sse encerrado sem resposta final') ||
    lower.includes('network request failed') ||
    lower.includes('broken pipe') ||
    lower.includes('connection reset')
  );
};

export const sanitizeErrorMessage = (err: unknown): string => {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('tempo limite') || lower.includes('timeout')) {
    return 'O servidor demorou a responder. Se você pediu alguma alteração, confira se ela já foi concluída antes de tentar novamente.';
  }
  if (
    isConnectionAbortError(err) ||
    lower.includes('fetch failed') ||
    lower.includes('unknownhost') ||
    lower.includes('network error') ||
    lower.includes('econnrefused') ||
    lower.includes('failed to connect') ||
    lower.includes('enotfound')
  ) {
    return 'Oscilação temporária de conexão com o servidor. Se você pediu alguma alteração, confira se ela já foi concluída antes de tentar novamente.';
  }
  if (
    lower.includes('invalid_argument') ||
    lower.includes('status 400') ||
    lower.includes('status 500') ||
    lower.includes('provedor de ia') ||
    lower.includes('api gemini retornou') ||
    lower.includes('resource exhausted') ||
    lower.includes('bad request') ||
    lower.includes('internal server error') ||
    msg.includes('{"error"')
  ) {
    return 'Tive uma instabilidade rápida na conexão com a inteligência. Pode tentar mandar de novo em alguns segundos?';
  }
  if (msg && msg !== 'USER_CANCELLED' && !msg.startsWith('Error:') && !msg.includes('java.net')) {
    return msg;
  }
  return 'Não consegui processar agora por instabilidade temporária. Nada foi criado ou apagado. Tente de novo em instantes.';
};

export const getContactInitials = (name?: string): string => {
  if (!name || !name.trim()) return '?';
  const clean = name.trim();
  const stopWords = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
  const parts = clean.split(/\s+/).filter((p) => !stopWords.has(p.toLowerCase()));
  if (parts.length === 0) return clean.slice(0, 1).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

export const formatRecipientPreview = (name?: string, destination?: string): string => {
  const n = (name || '').trim();
  const d = (destination || '').trim();
  if (n && d) return `${n} · ${d}`;
  if (n) return n;
  if (d) return d;
  return 'Destinatário';
};

export const formatMessageSnippet = (text?: string, maxLength = 80): string => {
  const t = (text || '').trim();
  if (!t) return '';
  if (t.length <= maxLength) return t;
  return `${t.slice(0, maxLength).trimEnd()}…`;
};

export const toChatWhatsAppMessage = (res: AssistantChatResponse): ChatWhatsAppMessage | undefined => {
  if (res.whatsapp_message) {
    const wm = res.whatsapp_message;
    return {
      ...wm,
      status: wm.status || 'ready',
    };
  }

  // Extrai de cards estruturados se disponíveis
  if (res.cards && Array.isArray(res.cards)) {
    const waCard = res.cards.find((c) => c.type === 'whatsapp');
    if (waCard) {
      const isSent = waCard.action_label === 'Enviado' || !waCard.confirm;
      const recName = waCard.title ? waCard.title.replace(/^WhatsApp para\s+/i, '') : 'Contato';
      const cardData = (waCard as { data?: Record<string, unknown> }).data;
      const recPhone = typeof cardData?.recipient_phone === 'string' ? cardData.recipient_phone : undefined;
      const recPhoto = typeof cardData?.recipient_photo === 'string' ? cardData.recipient_photo : undefined;
      return {
        id: waCard.id,
        recipient_name: recName,
        recipient_phone: recPhone,
        recipient_photo: recPhoto,
        message: waCard.subtitle || '',
        status: isSent ? 'sent' : 'ready',
        sent_at: isSent ? new Date().toISOString() : undefined,
      };
    }
  }

  // Fallback heurístico resiliente para textos planos do backend
  const text = (res.reply || res.message || '').trim();
  const match = text.match(/(?:Enviei para|Preparei a mensagem para|Preparei o rascunho para|Rascunho para)\s+([^:\n]+)[:\n]+([\s\S]+)/i);
  if (match) {
    const rawRecipient = match[1].trim();
    let body = match[2].trim();
    // Remove "Posso enviar?" do corpo da mensagem se presente no final
    body = body.replace(/[\n\s]*Posso enviar\?[\s\S]*$/i, '').trim();
    body = body.replace(/^["“”']|["“”']$/g, '').trim();
    const isSent = text.toLowerCase().includes('enviei para') || text.toLowerCase().includes('enviada com sucesso');
    return {
      recipient_name: rawRecipient,
      message: body,
      status: isSent ? 'sent' : 'ready',
      sent_at: isSent ? new Date().toISOString() : undefined,
    };
  }

  return undefined;
};

export const toChatGmailMessage = (res: AssistantChatResponse): ChatGmailMessage | undefined => {
  if (res.gmail_message) {
    const gm = res.gmail_message;
    return {
      ...gm,
      status: gm.status || 'ready',
    };
  }

  // Extrai de cards estruturados se disponíveis
  if (res.cards && Array.isArray(res.cards)) {
    const gmCard = res.cards.find((c) => c.type === 'gmail');
    if (gmCard) {
      const cardData = (gmCard as { data?: Record<string, unknown> }).data;
      const isDraft =
        cardData?.is_draft === true || (gmCard.action_label || '').toLowerCase() === 'rascunho';
      const isSent = !isDraft && (gmCard.action_label === 'Enviado' || !gmCard.confirm);
      const rawTo =
        (typeof cardData?.recipient_email === 'string' && cardData.recipient_email.trim()) ||
        (gmCard.subtitle ? gmCard.subtitle.replace(/^Para:\s+/i, '').trim() : '');
      const rawBody = typeof cardData?.body === 'string' ? cardData.body.trim() : '';
      return {
        id: gmCard.id,
        recipient_email: rawTo,
        subject:
          (typeof cardData?.subject === 'string' && cardData.subject.trim()) ||
          gmCard.title ||
          'Sem assunto',
        body: rawBody,
        status: isDraft ? 'draft' : isSent ? 'sent' : 'ready',
        sent_at: isSent ? new Date().toISOString() : undefined,
      };
    }
  }

  // Fallback heurístico resiliente para e-mails em texto plano
  const text = (res.reply || res.message || '').trim();
  const match = text.match(/(?:E-mail enviado com sucesso para|Preparei o rascunho do e-mail para|Criei o rascunho no seu Gmail para|Ajustei o e-mail para|Preparei o e-mail para)\s+([^\s(]+)(?:\s*\(Assunto:\s*"([^"]+)"\))?[:\n\s]*([\s\S]*)/i);
  if (match) {
    const email = match[1].trim();
    const subject = match[2] ? match[2].trim() : 'Sem assunto';
    let body = (match[3] || '').trim();
    body = body.replace(/[\n\s]*Posso enviar\?[\s\S]*$/i, '').trim();
    body = body.replace(/^["“”']|["“”']$/g, '').trim();
    const isSent = text.toLowerCase().includes('e-mail enviado com sucesso') || text.toLowerCase().includes('enviado com sucesso');
    return {
      recipient_email: email,
      subject,
      body: body || text,
      status: isSent ? 'sent' : 'ready',
      sent_at: isSent ? new Date().toISOString() : undefined,
    };
  }

  return undefined;
};

export type ActionFeedbackCardType = 'finance' | 'bot' | 'trigger' | 'todo' | 'event';

export function isActionFeedbackCardType(type?: string): type is ActionFeedbackCardType {
  return type === 'finance' || type === 'bot' || type === 'trigger' || type === 'todo' || type === 'event';
}

/**
 * Filtra cards extras do turno evitando duplicar entidades já renderizadas nos campos tipados da mensagem.
 */
export function selectExtraFeedbackCards(message: ChatMessage): ChatCardPayload[] {
  const renderedIds = new Set<string>(
    [
      message.event?.id,
      message.todo?.id,
      message.trigger?.id,
      message.booking?.id,
      message.meeting?.id,
      message.pending?.id,
    ].filter((id): id is string => Boolean(id))
  );

  const seenCardKeys = new Set<string>();
  return (message.cards || []).filter((card) => {
    const type = card.type || '';
    if (!isActionFeedbackCardType(type) && type !== 'integration') {
      return false;
    }
    if (card.id && renderedIds.has(card.id)) {
      return false;
    }
    if (type === 'event' && message.event && !card.id) return false;
    if (type === 'todo' && message.todo && !card.id) return false;
    if ((type === 'bot' || type === 'trigger') && message.trigger && !card.id) return false;

    const dedupKey = card.id ? `${type}:${card.id}` : `${type}:${card.title || ''}:${card.subtitle || ''}`;
    if (seenCardKeys.has(dedupKey)) return false;
    seenCardKeys.add(dedupKey);
    return true;
  });
}

