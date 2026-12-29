import { ChatGmailMessage, ChatMessage, ChatWhatsAppMessage } from '../types';

export interface AssistantChatResponse {
  reply?: string;
  message?: string;
  whatsapp_message?: ChatWhatsAppMessage;
  gmail_message?: ChatGmailMessage;
  [key: string]: any;
}

/**
 * Extrator e sintetizador resiliente de mensagens Gmail para cards in-chat.
 * Alinhado 1:1 ao mobile (mobile/src/utils/chatCards.ts).
 */
export const toChatGmailMessage = (
  res: AssistantChatResponse,
  userPrompt?: string
): ChatGmailMessage | undefined => {
  // 1. Resposta já estruturada do backend Go
  if (res.gmail_message) {
    const gm = res.gmail_message;
    return {
      ...gm,
      status: gm.status || 'ready',
    };
  }

  const replyText = (res.reply || res.message || '').trim();

  // 2. Fallback heurístico resiliente de textos de rascunho / envio
  const match = replyText.match(
    /(?:E-mail enviado com sucesso para|Preparei o rascunho do e-mail para|Criei o rascunho no seu Gmail para|Ajustei o e-mail para)\s+([^\s(]+)(?:\s*\(Assunto:\s*"([^"]+)"\))?[:\n\s]*([\s\S]*)/i
  );
  if (match) {
    const email = match[1].trim();
    const subject = match[2] ? match[2].trim() : 'Sem assunto';
    let body = (match[3] || '').trim();
    body = body.replace(/[\n\s]*Posso enviar\?[\s\S]*$/i, '').trim();
    const isSent = replyText.toLowerCase().includes('e-mail enviado com sucesso');
    return {
      recipient_email: email,
      subject,
      body: body || replyText,
      status: isSent ? 'sent' : 'ready',
      sent_at: isSent ? new Date().toISOString() : undefined,
    };
  }

  // 3. Fallback de confirmação quando o bot pede autorização do destinatário
  // Ex: "O endereço **andrevictor8@gmail.com** não está associado aos seus contatos... Confirma se esse é o endereço correto para enviar o e-mail?"
  const confirmMatch = replyText.match(
    /(?:O endereço|o e-mail|o destinatário)\s+\*\*?([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\*\*?[\s\S]*(?:Confirma|deseja enviar|posso enviar)/i
  );
  if (confirmMatch) {
    const extractedEmail = confirmMatch[1].trim();

    // Extrai mensagem ou assunto da instrução do usuário (ex: "Envie um email para andrevictor8@gmail.com: Testando o vito!")
    let subject = 'Mensagem enviada via Vito';
    let body = 'Mensagem de teste do assistente Vito.';

    if (userPrompt) {
      const promptMatch = userPrompt.match(/(?:email|e-mail)\s+(?:para\s+)?(?:\S+@\S+)?[:\s-]+\s*([\s\S]+)/i);
      if (promptMatch && promptMatch[1]) {
        body = promptMatch[1].trim();
        subject = body.length > 50 ? `${body.slice(0, 47)}…` : body;
      }
    }

    return {
      recipient_email: extractedEmail,
      recipient_name: extractedEmail.split('@')[0],
      subject,
      body,
      status: 'ready',
    };
  }

  // 4. Fallback direto da intenção de envio do prompt do usuário
  if (userPrompt) {
    const userEmailMatch = userPrompt.match(
      /(?:Envie|Mande|Enviar|Mandar)\s+(?:um\s+)?(?:email|e-mail)\s+para\s+([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})[:\s-]+\s*([\s\S]+)/i
    );
    if (userEmailMatch) {
      const email = userEmailMatch[1].trim();
      const body = userEmailMatch[2].trim();
      return {
        recipient_email: email,
        recipient_name: email.split('@')[0],
        subject: body.length > 50 ? `${body.slice(0, 47)}…` : body,
        body,
        status: 'ready',
      };
    }
  }

  return undefined;
};

/**
 * Extrator e sintetizador resiliente de mensagens WhatsApp para cards in-chat.
 * Alinhado 1:1 ao mobile (mobile/src/utils/chatCards.ts).
 */
export const toChatWhatsAppMessage = (
  res: AssistantChatResponse,
  userPrompt?: string
): ChatWhatsAppMessage | undefined => {
  // 1. Resposta já estruturada do backend
  if (res.whatsapp_message) {
    const wm = res.whatsapp_message;
    return {
      ...wm,
      status: wm.status || 'ready',
    };
  }

  const replyText = (res.reply || res.message || '').trim();

  // 2. Fallback de texto do backend
  const match = replyText.match(
    /(?:Enviei para|Preparei a mensagem para|Preparei o rascunho para|Rascunho para)\s+([^:\n]+)[:\n]+([\s\S]+)/i
  );
  if (match) {
    const rawRecipient = match[1].trim();
    let body = match[2].trim();
    body = body.replace(/[\n\s]*Posso enviar\?[\s\S]*$/i, '').trim();
    const isSent = replyText.toLowerCase().includes('enviei para');
    return {
      recipient_name: rawRecipient,
      message: body,
      status: isSent ? 'sent' : 'ready',
      sent_at: isSent ? new Date().toISOString() : undefined,
    };
  }

  // 3. Fallback de intenção do prompt do usuário
  if (userPrompt) {
    const userWaMatch = userPrompt.match(
      /(?:Envie|Mande|Enviar|Mandar)\s+(?:uma\s+mensagem\s+(?:no|de|via|pelo)\s+)?whatsapp\s+para\s+([^:\n]+)[:\n]+\s*([\s\S]+)/i
    );
    if (userWaMatch) {
      const recipient = userWaMatch[1].trim();
      const body = userWaMatch[2].trim();
      return {
        recipient_name: recipient,
        message: body,
        status: 'ready',
      };
    }
  }

  return undefined;
};

export const formatDesktopModelLabel = (raw?: string): string | undefined => {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const normalized = trimmed.toLowerCase();
  if (!trimmed) return undefined;
  if (
    normalized === 'senso-v5-fastpath' ||
    normalized === 'senso-v5-semantic-cache' ||
    normalized.startsWith('senso-')
  ) {
    return 'Vito Senso';
  }
  return trimmed;
};

const DESKTOP_TOOL_LABELS: Record<string, string> = {
  transfer_to_agent: 'Acionando especialista',
  create_todo: 'Criando tarefa',
  todo_create_todo: 'Criando tarefa',
  list_todos: 'Consultando tarefas',
  todo_list_todos: 'Consultando tarefas',
  complete_todo: 'Concluindo tarefa',
  todo_complete_todo: 'Concluindo tarefa',
  delete_todo: 'Excluindo tarefa',
  todo_delete_todo: 'Excluindo tarefa',
  create_event: 'Agendando compromisso',
  calendar_create_event: 'Agendando compromisso',
  list_events: 'Consultando agenda',
  calendar_list_events: 'Consultando agenda',
  delete_event: 'Removendo compromisso',
  calendar_delete_event: 'Removendo compromisso',
  send_message: 'Preparando mensagem de WhatsApp',
  whatsapp_send_message: 'Preparando mensagem de WhatsApp',
  send_email: 'Preparando e-mail',
  gmail_send_email: 'Preparando e-mail',
  create_draft: 'Criando rascunho de e-mail',
  gmail_create_draft: 'Criando rascunho de e-mail',
  web_search: 'Pesquisando na web',
  web_read_page: 'Lendo página da web',
  web_deep_research: 'Realizando pesquisa aprofundada',
  finance_get_summary: 'Analisando finanças',
  get_summary: 'Analisando finanças',
  finance_get_accounts: 'Consultando contas',
  get_accounts: 'Consultando contas',
  finance_list_transactions: 'Consultando transações',
  list_transactions: 'Consultando transações',
  finance_get_cards: 'Consultando cartões',
  get_cards: 'Consultando cartões',
  finance_get_limits_status: 'Verificando limites de gastos',
  get_spending_limits_status: 'Verificando limites de gastos',
  finance_get_spending_by_category: 'Analisando gastos por categoria',
  finance_detect_subscriptions: 'Verificando assinaturas',
  finance_simulate_savings_plan: 'Simulando plano de economia',
  gworkspace_search_drive: 'Pesquisando no Google Drive',
  gworkspace_read_doc: 'Lendo documento no Google Docs',
  gworkspace_create_doc: 'Criando documento no Google Docs',
  gworkspace_update_doc: 'Atualizando documento no Google Docs',
  gworkspace_read_sheet: 'Lendo planilha no Google Sheets',
  gworkspace_update_sheet: 'Atualizando planilha no Google Sheets',
  util_calculate: 'Calculando',
  util_weather: 'Consultando previsão do tempo',
  util_convert: 'Convertendo unidades',
  util_exchange_rate: 'Consultando câmbio',
};

export const formatDesktopToolStepLabel = (rawName?: string): string => {
  const key = (rawName || '').trim();
  if (!key) return '';
  if (DESKTOP_TOOL_LABELS[key]) {
    return DESKTOP_TOOL_LABELS[key];
  }
  if (key.includes('_') || /^[a-z0-9-]+$/.test(key)) {
    return 'Executando ação';
  }
  return key;
};

export const sanitizeChatDisplayText = (text: string): string => {
  if (!text) return text;
  const cleaned = text
    .replace(/\s*\[ID:\s*[^\]]+\]/gi, '')
    .replace(/\s*\(\s*id=[0-9a-f]{8,}[0-9a-f-]*\s*\)/gi, '')
    .replace(/\s*,\s*id=[0-9a-f]{8,}[0-9a-f-]*/gi, '')
    .replace(/,\s*(?:BANK|CREDIT|INVESTMENT|CASH)\s*\)/g, ')');
  return cleaned
    .split('\n')
    .map((line) => line.replace(/\s+([:),])/g, '$1').replace(/ {2,}/g, ' ').trimEnd())
    .join('\n')
    .trim();
};

export const buildDesktopAssistantMessage = (
  res: AssistantChatResponse,
  defaultReply: string,
  userPrompt?: string
): ChatMessage => {
  const booking = res.booking
    ? {
        ...res.booking,
        public_url: res.booking.public_url || res.booking_url || undefined,
        short_url: res.booking.short_url || res.booking_short_url || undefined,
      }
    : undefined;
  const meeting = res.meeting
    ? {
        ...res.meeting,
        public_url: res.meeting.public_url || res.meeting_url || undefined,
        short_url: res.meeting.short_url || res.meeting_short_url || undefined,
      }
    : undefined;

  return {
    id: `vito-${Date.now()}`,
    sender: 'vito',
    text: res.reply || res.message || defaultReply,
    timestamp: new Date().toISOString(),
    model_used: formatDesktopModelLabel(res.model_used),
    fallback_notice: res.fallback_notice,
    action_performed: res.action_performed,
    todo: res.todo,
    event: res.event,
    conflict: res.conflict,
    pending: res.pending,
    trigger: res.trigger,
    booking,
    meeting,
    requires_confirmation: res.requires_confirmation,
    pending_confirmation_id: res.pending_confirmation_id,
    cards: res.cards,
    confirmationStatus: res.requires_confirmation ? 'pending' : undefined,
    whatsapp_message: toChatWhatsAppMessage(res, userPrompt),
    gmail_message: toChatGmailMessage(res, userPrompt),
  };
};

const hasDesktopResultEntity = (msg: ChatMessage): boolean =>
  Boolean(msg.event || msg.todo || msg.trigger || msg.pending || msg.booking || msg.meeting);

/**
 * Atualiza o card de confirmação in-place no desktop (sem duplicar bolha/card no chat).
 */
export const applyDesktopConfirmationResolution = (
  prev: ChatMessage[],
  messageId: string,
  reject: boolean,
  res: AssistantChatResponse,
  buildFallback: () => ChatMessage
): ChatMessage[] => {
  const now = new Date().toISOString();
  let matched: ChatMessage | undefined;

  const updated = prev.map((m) => {
    if (m.id !== messageId) return m;
    matched = m;
    const nextStatus = (reject ? 'cancelled' : 'confirmed') as 'cancelled' | 'confirmed';
    const nextMsgStatus = (reject ? 'cancelled' : 'sent') as 'cancelled' | 'sent';
    return {
      ...m,
      confirmationStatus: nextStatus,
      whatsapp_message: m.whatsapp_message
        ? {
            ...m.whatsapp_message,
            status: nextMsgStatus,
            sent_at: reject ? m.whatsapp_message.sent_at : (res.whatsapp_message?.sent_at || now),
          }
        : undefined,
      gmail_message: m.gmail_message
        ? {
            ...m.gmail_message,
            status: nextMsgStatus,
            sent_at: reject ? m.gmail_message.sent_at : (res.gmail_message?.sent_at || now),
          }
        : undefined,
    };
  });

  if (reject) return updated;
  if (matched?.whatsapp_message || matched?.gmail_message) return updated;

  const candidate = buildFallback();
  if (matched && !hasDesktopResultEntity(candidate)) {
    return updated;
  }
  return [...updated, candidate];
};

const desktopCacheKey = (userId: string | undefined, sessionId: string) =>
  `@vito_desktop_chat_cards_${userId || 'anon'}_${sessionId}`;

export const saveDesktopSessionMessages = (
  userId: string | undefined,
  sessionId: string,
  messages: ChatMessage[]
): void => {
  if (typeof localStorage === 'undefined' || !sessionId) return;
  try {
    localStorage.setItem(desktopCacheKey(userId, sessionId), JSON.stringify(messages.slice(-100)));
  } catch {}
};

export const mergeDesktopSessionMessages = (
  userId: string | undefined,
  sessionId: string,
  remoteMessages: ChatMessage[]
): ChatMessage[] => {
  if (typeof localStorage === 'undefined' || !sessionId) return remoteMessages;
  try {
    const raw = localStorage.getItem(desktopCacheKey(userId, sessionId));
    if (!raw) return remoteMessages;
    const cached = JSON.parse(raw) as ChatMessage[];
    if (!Array.isArray(cached) || cached.length === 0) return remoteMessages;
    if (remoteMessages.length === 0) return cached;
    const byId = new Map(cached.map((m) => [m.id, m]));
    return remoteMessages.map((rm) => {
      const local = byId.get(rm.id);
      return local ? { ...local, ...rm } : rm;
    });
  } catch {
    return remoteMessages;
  }
};
