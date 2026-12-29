const MEMORY_CATEGORY_MAP: Record<string, string> = {
  FINANCE: 'Finanças',
  FINANCAS: 'Finanças',
  APP_FEATURES: 'Recursos do app',
  USER_ROUTINE: 'Rotina',
  ROUTINE: 'Rotina',
  TECHNOLOGY: 'Tecnologia',
  TECH: 'Tecnologia',
  WORK: 'Trabalho',
  PERSONAL: 'Pessoal',
  HEALTH: 'Saúde',
  PREFERENCE: 'Preferências',
  PREFERENCES: 'Preferências',
  CONTACT: 'Contatos',
  CONTACTS: 'Contatos',
  TRAVEL: 'Viagens',
  STUDY: 'Estudos',
  SHOPPING: 'Compras',
  FAMILY: 'Família',
  GOALS: 'Metas',
  GENERAL: 'Geral',
  PRODUCTIVITY: 'Produtividade',
  CALENDAR: 'Agenda',
  TASKS: 'Tarefas',
  TASK: 'Tarefa',
  SCHEDULE: 'Agenda',
  REQUEST: 'Pedido',
  SCHEDULE_REQUEST: 'Pedido de agenda',
  MEETING_SCHEDULING: 'Agendamento de reunião',
  INTEGRATION_STATUS: 'Status da integração',
};

const MEMORY_CHANNEL_MAP: Record<string, string> = {
  app: 'Aplicativo',
  app_mobile: 'Aplicativo',
  mobile: 'Aplicativo',
  whatsapp: 'WhatsApp',
  voice: 'Voz',
  web: 'Web',
  telegram: 'Telegram',
  bot: 'Rotina',
};

const MEMORY_TITLE_MAP: Record<string, string> = {
  'meeting scheduling': 'Agendamento de reunião',
  'integration status': 'Status da integração',
  task: 'Tarefa',
  schedule: 'Agenda',
  request: 'Pedido',
  'schedule request': 'Pedido de agenda',
};

export function formatMemoryCategory(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return 'Geral';
  const upper = clean.toUpperCase().replace(/[\s-]+/g, '_');
  if (MEMORY_CATEGORY_MAP[upper]) return MEMORY_CATEGORY_MAP[upper];
  const spaced = clean.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

export function formatMemoryTitle(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return 'Memória';
  const mapped = MEMORY_TITLE_MAP[clean.toLowerCase()];
  if (mapped) return mapped;
  if (clean.includes('_')) return formatMemoryCategory(clean);
  return clean;
}

export function formatMemoryChannel(raw?: string): string {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return 'Conversa';
  if (MEMORY_CHANNEL_MAP[clean]) return MEMORY_CHANNEL_MAP[clean];
  return formatMemoryCategory(raw);
}
