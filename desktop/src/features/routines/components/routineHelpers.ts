import { ActionPolicy, Bot, BotAppStatus, RoutineArchetype, isAlwaysAskAction } from '../types/routine';

export const ROUTINES_DEFAULT_SUBTITLE = 'O que o Vito acompanha e faz por você';

export function getBotArchetype(bot: Bot): RoutineArchetype {
  if (bot.archetype) return bot.archetype;
  const hay = `${bot.category || ''} ${bot.title || ''}`.toLowerCase();
  if (/h[áa]bito|água|agua|treino|leitura|medita|sono|di[áa]rio pessoal/.test(hay)) {
    return 'habit';
  }
  if (/monitor|vigil|pre[çc]o|voo|passag|promo|edital|not[íi]cia|tr[âa]nsito/.test(hay)) {
    return 'monitor';
  }
  return 'agent_routine';
}

export function getHonestStatusBadge(
  bot: Bot,
  globalApps?: BotAppStatus[]
): { label: string; tone: 'green' | 'blue' | 'orange' | 'red' | 'muted' } {
  if (bot.status === 'paused') {
    return { label: 'Pausada', tone: 'muted' };
  }
  if (bot.status === 'failed' || (bot.consecutive_failures ?? 0) >= 2) {
    return { label: 'Falhou na fonte', tone: 'red' };
  }
  const apps = getBotAppsFooter(bot, globalApps);
  const missing = apps.find((a) => !a.connected);
  if (missing) {
    return { label: `Precisa conectar ${getAppMeta(missing.app_key).label}`, tone: 'orange' };
  }
  const archetype = getBotArchetype(bot);
  if (archetype === 'monitor') {
    return { label: 'Monitorando', tone: 'blue' };
  }
  return { label: 'Ativa', tone: 'green' };
}

export function getOutcomeLabel(outcome?: string | null): string {
  switch ((outcome || '').toLowerCase()) {
    case 'ok_silent':
    case 'no_change':
    case 'sem_novidades':
      return 'Sem novidades';
    case 'deferred_meeting':
    case 'meeting_deferred':
      return 'Adiada (reunião)';
    case 'stale_source':
    case 'source_stale':
      return 'Fonte desatualizada';
    case 'needs_connect':
    case 'auth_required':
      return 'Precisa conectar';
    case 'waiting':
      return 'Aguardando aprovação';
    case 'error':
      return 'Erro na execução';
    case 'ok':
      return 'Concluída';
    default:
      return outcome ? humanizeSlug(outcome) : 'Concluída';
  }
}

export function getConflictPolicyLabel(policy?: string | null): string {
  switch ((policy || '').toLowerCase()) {
    case 'defer':
    case 'postpone':
      return 'Adiar se estiver em reunião';
    case 'skip':
      return 'Pular nesta reunião';
    case 'run':
    case 'ignore':
      return 'Executar mesmo em reunião';
    default:
      return policy ? humanizeSlug(policy) : 'Adiar se estiver em reunião';
  }
}

export function getDeliveryChannelLabel(channel?: string | null): string {
  switch ((channel || '').toLowerCase()) {
    case 'push':
      return 'Notificação push';
    case 'chat':
      return 'Chat do Vito';
    case 'digest':
      return 'Resumo diário';
    case 'silent':
      return 'Silencioso (só histórico)';
    default:
      return channel ? humanizeSlug(channel) : 'Chat do Vito';
  }
}

/**
 * Gera o subtítulo dinâmico da tela Rotinas (AC-14 / ROT-08).
 */
export function getBotsHeaderSubtitle(bots: Bot[]): string {
  const totalPending = bots.reduce((sum, b) => sum + (b.pending?.length || 0), 0);
  if (totalPending > 0) {
    return totalPending === 1
      ? '1 ação aguarda sua aprovação'
      : `${totalPending} ações aguardam sua aprovação`;
  }
  return ROUTINES_DEFAULT_SUBTITLE;
}

/**
 * Opções de política permitidas para uma ação (AC-03: ALWAYS nunca permite 'auto').
 */
export function getAllowedPolicyOptions(
  actionKey: string,
  alwaysAsk?: boolean
): Array<{ value: ActionPolicy; label: string }> {
  if (isAlwaysAskAction(actionKey, alwaysAsk)) {
    return [
      { value: 'ask', label: 'Aprovar antes' },
      { value: 'off', label: 'Desligada' },
    ];
  }
  return [
    { value: 'auto', label: 'Automática' },
    { value: 'ask', label: 'Aprovar antes' },
    { value: 'off', label: 'Desligada' },
  ];
}

const APP_META: Record<string, { label: string; short: string; color: string }> = {
  vito: { label: 'Vito', short: 'V', color: '#0b9a5f' },
  web: { label: 'Web', short: 'W', color: '#2b7fd4' },
  fin: { label: 'Finanças', short: 'F', color: '#0e8f9b' },
  gcal: { label: 'Google Agenda', short: 'A', color: '#2b7fd4' },
  gmail: { label: 'Gmail', short: 'G', color: '#d6355a' },
  mailr: { label: 'E-mail', short: 'EM', color: '#d6355a' },
  wa: { label: 'WhatsApp', short: 'WA', color: '#0b9a5f' },
  waread: { label: 'WhatsApp (leitura)', short: 'WL', color: '#0b9a5f' },
  wasend: { label: 'WhatsApp (envio)', short: 'WE', color: '#0b9a5f' },
  outlook: { label: 'Outlook', short: 'O', color: '#2b7fd4' },
  maps: { label: 'Google Maps', short: 'M', color: '#d9681a' },
  trello: { label: 'Trello', short: 'T', color: '#2b7fd4' },
  notion: { label: 'Notion', short: 'N', color: '#454a47' },
  slack: { label: 'Slack', short: 'SL', color: '#7b4fc9' },
  github: { label: 'GitHub', short: 'GH', color: '#454a47' },
  pluggy: { label: 'Open Finance', short: 'OF', color: '#0e8f9b' },
  searxng: { label: 'Busca Web', short: 'BW', color: '#2b7fd4' },
};

const FREQUENCY_LABELS: Record<string, string> = {
  daily_morning: 'Diário (manhã)',
  daily_evening: 'Diário (noite)',
  daily_afternoon: 'Diário (tarde)',
  daily: 'Diário',
  weekly_monday: 'Semanal (segunda)',
  weekly_tuesday: 'Semanal (terça)',
  weekly_wednesday: 'Semanal (quarta)',
  weekly_thursday: 'Semanal (quinta)',
  weekly_friday: 'Semanal (sexta)',
  weekly: 'Semanal',
  hourly: 'A cada hora',
  realtime: 'Tempo real',
  manual: 'Manual',
  on_event: 'Por evento',
  on_demand: 'Sob demanda',
};

const ACTION_OR_SKILL_LABELS: Record<string, string> = {
  mailr: 'E-mail',
  gmail: 'Gmail',
  waread: 'WhatsApp (leitura)',
  wasend: 'WhatsApp (envio)',
  gcal: 'Google Agenda',
  evt: 'Criar evento',
  notion: 'Notion',
  slack: 'Slack',
  github: 'GitHub',
  pluggy: 'Open Finance',
  searxng: 'Busca Web',
  search: 'Buscar na web',
  notify: 'Notificar',
  task: 'Criar tarefa',
  summary: 'Gerar resumo',
  maps: 'Google Maps',
  trello: 'Trello',
  outlook: 'Outlook',
  fin: 'Finanças',
  vito: 'Vito',
  web: 'Web',
  wa: 'WhatsApp',
};

function humanizeSlug(raw: string): string {
  const cleaned = raw.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Traduz slugs de frequência / gatilho para rótulo PT-BR legível.
 */
export function formatFrequencyLabel(raw?: string | null): string {
  if (!raw) return 'Sob demanda';
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (FREQUENCY_LABELS[lower]) return FREQUENCY_LABELS[lower];
  if (/^[a-z0-9_]+$/.test(lower) && lower.includes('_')) {
    return humanizeSlug(lower);
  }
  return humanizeSlug(trimmed);
}

/**
 * Traduz slugs de apps, skills ou ações para rótulo PT-BR legível.
 */
export function formatSkillOrActionLabel(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (ACTION_OR_SKILL_LABELS[lower]) return ACTION_OR_SKILL_LABELS[lower];
  if (APP_META[lower]) return APP_META[lower].label;
  return humanizeSlug(trimmed);
}

export function getAppMeta(appKey: string) {
  const lower = appKey.trim().toLowerCase();
  return (
    APP_META[lower] || {
      label: formatSkillOrActionLabel(appKey),
      short: appKey.slice(0, 2).toUpperCase(),
      color: '#69706d',
    }
  );
}

/**
 * Extrai a hora (0–23.99) de um bot agendado para plotar na timeline 24h.
 */
export function getBotScheduledHour(bot: Bot): number | null {
  const text = `${bot.triggers?.[0]?.label ?? ''} ${bot.frequency ?? ''}`.toLowerCase();
  const timeMatch = text.match(/\b(\d{1,2})[:h](\d{2})?\b/);
  if (timeMatch) {
    const h = Number(timeMatch[1]);
    const m = timeMatch[2] ? Number(timeMatch[2]) : 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return h + m / 60;
  }
  if (text.includes('daily_morning') || text.includes('manhã')) return 7.5;
  if (text.includes('daily_afternoon') || text.includes('tarde')) return 14;
  if (text.includes('daily_evening') || text.includes('noite')) return 19;
  if (text.includes('weekly_monday') || text.includes('segunda')) return 8;
  return null;
}

export function getBotAppsFooter(bot: Bot, globalApps?: BotAppStatus[]): BotAppStatus[] {
  if (bot.apps && bot.apps.length > 0) {
    return bot.apps;
  }
  const keys = Array.from(new Set((bot.actions || []).map((a) => a.app_key)));
  return keys.map((k) => {
    const found = globalApps?.find((g) => g.app_key === k);
    return found || { app_key: k, name: getAppMeta(k).label, connected: k === 'vito' || k === 'web' };
  });
}

export const VITO_CHIP_PROMPTS: Array<{ label: string; prompt: string }> = [
  { label: 'Resumo da manhã', prompt: 'Vito, cria uma rotina para me dar um resumo da manhã todo dia às 7h30.' },
  { label: 'Hora de sair', prompt: 'Vito, cria uma rotina para me avisar a hora de sair para meus compromissos.' },
  { label: 'Editais', prompt: 'Vito, cria uma rotina para garimpar novos editais e preparar prazos.' },
  { label: 'Fatura', prompt: 'Vito, cria uma rotina para ler faturas no meu e-mail e criar tarefas antes do vencimento.' },
];
