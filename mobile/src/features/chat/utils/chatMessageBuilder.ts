import type { AssistantChatResponse, ChatMessage } from '../../../types';
import type { ChatHistoryItem } from '../../../services/api/types';
import { formatModelDisplayName } from '../../../services/ai/aiProviderCatalog';
import {
  toChatMeeting,
  toChatBooking,
  toChatWhatsAppMessage,
  toChatGmailMessage,
} from './chatCards';

export function formatHistoryForStream(historySource: ChatMessage[]): ChatHistoryItem[] {
  return historySource.slice(-12).map((m) => ({
    role: m.sender === 'user' ? 'user' : 'assistant',
    content: m.text,
  }));
}

export function formatToolCallStepLabel(tc: {
  tool?: string;
  operation?: string;
  status?: string;
}): string {
  if (tc.status === 'AWAITING_USER_CONFIRMATION') {
    return 'Aguardando sua confirmação';
  }
  const opMap: Record<string, string> = {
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
    create_booking_link: 'Criando link de agendamento',
    booking_create_link: 'Criando link de agendamento',
    list_booking_types: 'Consultando links de agendamento',
    booking_list_types: 'Consultando links de agendamento',
    create_bot: 'Criando bot',
    bot_create_bot: 'Criando bot',
    create_trigger: 'Criando bot',
    list_bots: 'Consultando bots',
    bot_list_bots: 'Consultando bots',
    delete_bot: 'Removendo bot',
    bot_delete_bot: 'Removendo bot',
    send_message: 'Preparando mensagem de WhatsApp',
    whatsapp_send_message: 'Preparando mensagem de WhatsApp',
    send_email: 'Preparando e-mail',
    gmail_send_email: 'Preparando e-mail',
    create_draft: 'Criando rascunho de e-mail',
    gmail_create_draft: 'Criando rascunho de e-mail',
    search_messages: 'Pesquisando conversas',
    whatsapp_search_messages: 'Pesquisando conversas',
    recent_chats: 'Consultando conversas recentes',
    whatsapp_recent_chats: 'Consultando conversas recentes',
    search_emails: 'Pesquisando e-mails',
    gmail_search_emails: 'Pesquisando e-mails',
    search: 'Pesquisando na web',
    web_search: 'Pesquisando na web',
    read_page: 'Lendo página da web',
    web_read_page: 'Lendo página da web',
    search_memories: 'Consultando memórias',
    memory_search: 'Consultando memórias',
    get_profile: 'Consultando perfil',
    memory_get_profile: 'Consultando perfil',
    update_profile: 'Atualizando preferências',
    memory_update_profile: 'Atualizando preferências',
    get_summary: 'Analisando finanças',
    finance_get_summary: 'Analisando finanças',
    list_transactions: 'Consultando transações',
    finance_list_transactions: 'Consultando transações',
    get_budgets: 'Consultando orçamentos',
    finance_get_budgets: 'Consultando orçamentos',
    get_cards: 'Consultando cartões',
    finance_get_cards: 'Consultando cartões',
    get_spending_by_category: 'Analisando gastos por categoria',
    finance_get_spending_by_category: 'Analisando gastos por categoria',
    detect_subscriptions_and_recurring: 'Verificando assinaturas',
    finance_detect_subscriptions: 'Verificando assinaturas',
    simulate_savings_plan: 'Simulando plano de economia',
    finance_simulate_savings_plan: 'Simulando plano de economia',
    get_spending_limits_status: 'Verificando limites de gastos',
    finance_get_limits_status: 'Verificando limites de gastos',
    upsert_spending_limit: 'Configurando limite de gastos',
    finance_upsert_spending_limit: 'Configurando limite de gastos',
    finance_get_accounts: 'Consultando contas',
    get_accounts: 'Consultando contas',
    finance_record_manual_transaction: 'Registrando lançamento',
    record_manual_transaction: 'Registrando lançamento',
    finance_evaluate_purchase_impact: 'Analisando impacto da compra',
    evaluate_purchase_impact: 'Analisando impacto da compra',
    finance_get_net_worth_and_investments: 'Consultando patrimônio',
    get_net_worth_and_investments: 'Consultando patrimônio',
    finance_link_reimbursement: 'Vinculando reembolso',
    link_reimbursement: 'Vinculando reembolso',
    finance_manage_tags: 'Organizando tags financeiras',
    manage_finance_tags: 'Organizando tags financeiras',
    gworkspace_search_drive: 'Pesquisando no Google Drive',
    search_drive: 'Pesquisando no Google Drive',
    gworkspace_read_doc: 'Lendo documento no Google Docs',
    read_doc: 'Lendo documento no Google Docs',
    gworkspace_create_doc: 'Criando documento no Google Docs',
    create_doc: 'Criando documento no Google Docs',
    gworkspace_update_doc: 'Atualizando documento no Google Docs',
    update_doc: 'Atualizando documento no Google Docs',
    gworkspace_read_sheet: 'Lendo planilha no Google Sheets',
    read_sheet: 'Lendo planilha no Google Sheets',
    gworkspace_update_sheet: 'Atualizando planilha no Google Sheets',
    update_sheet: 'Atualizando planilha no Google Sheets',
    util_calculate: 'Calculando',
    util_weather: 'Consultando previsão do tempo',
    util_convert: 'Convertendo unidades',
    util_exchange_rate: 'Consultando câmbio',
    util_quick_reminder: 'Criando lembrete rápido',
    web_deep_research: 'Realizando pesquisa aprofundada',
    browser_open_page: 'Navegando na página',
    maps_check_route: 'Calculando rota e trânsito',
    check_route: 'Calculando rota e trânsito',
    compute_route: 'Calculando rota e trânsito',
    maps_leave_alert: 'Calculando horário de saída',
    leave_alert: 'Calculando horário de saída',
    departure_time: 'Calculando horário de saída',
    app_set_theme: 'Alterando tema do app',
    set_theme: 'Alterando tema do app',
    app_open_screen: 'Abrindo tela do app',
    open_screen: 'Abrindo tela do app',
    app_set_whatsapp_alias: 'Atualizando @alias do WhatsApp',
    set_whatsapp_alias: 'Atualizando @alias do WhatsApp',
    app_set_ai_settings: 'Atualizando preferências de IA',
    set_ai_settings: 'Atualizando preferências de IA',
    app_set_notification_pref: 'Ajustando notificações',
    set_notification_pref: 'Ajustando notificações',
    app_set_privacy_setting: 'Atualizando privacidade',
    set_privacy_setting: 'Atualizando privacidade',
    app_connect_integration: 'Preparando conexão',
    connect_integration: 'Preparando conexão',
    app_disconnect_integration: 'Preparando desconexão',
    disconnect_integration: 'Preparando desconexão',
    app_export_data: 'Preparando exportação LGPD',
    export_data: 'Preparando exportação LGPD',
  };
  if (tc.operation && opMap[tc.operation]) {
    return opMap[tc.operation];
  }
  if (tc.tool && opMap[tc.tool]) {
    return opMap[tc.tool];
  }
  const raw = (tc.operation || tc.tool || '').trim();
  if (!raw) return '';
  if (raw.includes('_') || /^[a-z0-9-]+$/.test(raw)) {
    return 'Executando ação';
  }
  return raw;
}

export function sanitizeChatDisplayText(text: string): string {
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
}

export const buildAssistantMessage = (
  idPrefix: string,
  res: AssistantChatResponse,
  defaultReply: string
): ChatMessage => {
  const rawModel = res.model_used || res.telemetry?.model_used || '';
  const modelUsed = rawModel ? formatModelDisplayName(rawModel) : undefined;
  const fallbackReason = res.telemetry?.fallback_reason || '';
  const byokWarning =
    res.byok_warning ||
    res.fallback_notice ||
    (fallbackReason.startsWith('byok_401') || fallbackReason.startsWith('byok_403')
      ? 'Sua chave própria foi recusada. Usei o servidor nesta resposta.'
      : undefined);

  return {
    id: `${idPrefix}-${Date.now()}`,
    sender: 'vito',
    text: res.reply || res.message || defaultReply,
    timestamp: new Date().toISOString(),
    action_performed: res.action_performed,
    event: res.event,
    todo: res.todo,
    trigger: res.trigger,
    pending: res.pending,
    booking: toChatBooking(res),
    meeting: toChatMeeting(res),
    whatsapp_message: toChatWhatsAppMessage(res),
    gmail_message: toChatGmailMessage(res),
    conflict: res.conflict,
    requires_confirmation: res.requires_confirmation,
    pending_confirmation_id: res.pending_confirmation_id,
    cards: res.cards,
    confirmationStatus: res.requires_confirmation ? 'pending' : undefined,
    pending_confirmation: res.pending_confirmation,
    modelUsed,
    byokWarning,
  };
};

const hasNewResultEntity = (msg: ChatMessage): boolean =>
  Boolean(msg.event || msg.todo || msg.trigger || msg.pending || msg.booking || msg.meeting);

/**
 * Atualiza o card de confirmação in-place (sem duplicar bolha/card no chat).
 * Só anexa uma nova mensagem quando a confirmação não é de WhatsApp/Gmail
 * e o backend retorna uma nova entidade de resultado (evento, tarefa, etc.).
 */
export const applyConfirmationResolution = (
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
  if (matched && !hasNewResultEntity(candidate)) {
    return updated;
  }
  return [...updated, candidate];
};
