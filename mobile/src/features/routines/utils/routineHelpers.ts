import { parseMascotSkin } from '../../../components/mascot/mascotPalettes';
import {
  ALWAYS_ASK_ACTIONS,
  ActionPolicy,
  Bot,
  BotAnimState,
  BotAppInfo,
  BotSkin,
  SkillPackage,
} from '../types/routines';

export const BOTS_DEFAULT_SUBTITLE = 'O que o Vito acompanha e faz por você';

/**
 * AC-14: Subtítulo dinâmico do cabeçalho de Bots.
 * - Com pendências: "N ação aguarda sua aprovação" / "N ações aguardam sua aprovação"
 * - Sem pendências: "Mini assistentes, cada um com uma função só"
 */
export function getBotsHeaderSubtitle(bots: Pick<Bot, 'pending'>[]): string {
  const pendingCount = bots.reduce((acc, b) => acc + (b.pending?.length ?? 0), 0);
  if (pendingCount <= 0) {
    return BOTS_DEFAULT_SUBTITLE;
  }
  if (pendingCount === 1) {
    return '1 ação aguarda sua aprovação';
  }
  return `${pendingCount} ações aguardam sua aprovação`;
}

/**
 * AC-03: Ações que alteram algo para terceiros (ex: wasend, share, publish, delete, pay)
 * nunca podem virar 'auto' nem exibir "Sempre permitir".
 */
export function isAlwaysAskAction(actionKey: string, alwaysAskFlag?: boolean): boolean {
  if (alwaysAskFlag) return true;
  return ALWAYS_ASK_ACTIONS.has(actionKey.toLowerCase().trim());
}

/**
 * AC-03: Políticas disponíveis no seletor de ações.
 * Ações ALWAYS só permitem 'ask' ("Aprovar antes") e 'off' ("Desligada").
 */
export function getAvailablePoliciesForAction(
  actionKey: string,
  alwaysAskFlag?: boolean
): ActionPolicy[] {
  if (isAlwaysAskAction(actionKey, alwaysAskFlag)) {
    return ['ask', 'off'];
  }
  return ['auto', 'ask', 'off'];
}

export function getPolicyLabel(policy: ActionPolicy): string {
  switch (policy) {
    case 'auto':
      return 'Automática';
    case 'ask':
      return 'Aprovar antes';
    case 'off':
      return 'Desligada';
  }
}

export function parseBotSkin(skinJson?: string | null, fallbackSkin?: BotSkin): BotSkin {
  return parseMascotSkin(skinJson, fallbackSkin);
}

export function resolveBotAnimState(bot: Pick<Bot, 'status' | 'anim_state' | 'pending' | 'last_run_at'>): BotAnimState {
  if (bot.anim_state) return bot.anim_state;
  if (bot.status === 'paused') return 'sleeping';
  if ((bot.pending?.length ?? 0) > 0) return 'surprised';
  if (bot.status === 'error') return 'thinking';
  return 'idle';
}

export function formatTimeAgoPt(isoDate?: string): string {
  if (!isoDate) return 'Nunca executado';
  const ms = new Date(isoDate).getTime();
  if (Number.isNaN(ms)) return isoDate;
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (diffMin < 1) return 'Agora mesmo';
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Há ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  return `Há ${diffD} d`;
}

const ROUTINE_CATEGORY_PT: Record<string, string> = {
  shopping: 'Compras',
  compras: 'Compras',
  news: 'Notícias',
  noticias: 'Notícias',
  notícias: 'Notícias',
  commute: 'Trânsito',
  transito: 'Trânsito',
  trânsito: 'Trânsito',
  finance: 'Finanças',
  financas: 'Finanças',
  finanças: 'Finanças',
  productivity: 'Produtividade',
  produtividade: 'Produtividade',
  health: 'Saúde',
  saude: 'Saúde',
  saúde: 'Saúde',
  general: 'Geral',
  geral: 'Geral',
  email: 'E-mail',
  calendar: 'Agenda',
  agenda: 'Agenda',
  social: 'Mensagens',
  home: 'Casa',
  travel: 'Viagens',
};

/**
 * Converte categorias em inglês ou com underscores para rótulos limpos em português.
 */
export function formatRoutineCategoryPt(category?: string): string {
  const raw = (category || '').trim();
  if (!raw) return 'Geral';
  const normalized = raw.toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (ROUTINE_CATEGORY_PT[normalized]) {
    return ROUTINE_CATEGORY_PT[normalized];
  }
  const clean = normalized.replace(/\s+/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * AC-13: Validador puro para garantir zero ocorrências de "radar" ou "radares"
 * em strings visíveis da UI.
 */
export function findRadarCopyViolations(texts: string[]): string[] {
  const regex = /\bradar(?:es)?\b/i;
  return texts.filter((t) => regex.test(t));
}

const DEFAULT_SKILL_LABELS: Record<string, string> = {
  cmp: 'Comparar preços',
  inv: 'Organizar faturas',
  prep: 'Preparar prazos',
  leave: 'Hora de sair',
  brief: 'Resumo objetivo',
  card: 'Cartões e tarefas',
  draft: 'Rascunho de resposta',
  spend: 'Monitorar gastos',
  tri: 'Triagem de mensagens',
};

const DEFAULT_ACTION_LABELS: Record<string, string> = {
  search: 'Pesquisa web',
  notify: 'Notificação',
  spend: 'Finanças',
  free: 'Horários livres',
  evt: 'Agenda',
  mailr: 'Ler e-mails',
  mails: 'Enviar e-mail',
  task: 'Tarefas',
  wasend: 'WhatsApp',
  waread: 'Ler WhatsApp',
  route: 'Rota e trânsito',
  card: 'Trello',
  share: 'Compartilhar',
  publish: 'Publicar',
  delete: 'Excluir',
  pay: 'Pagamento',
};

/**
 * Resolve o nome amigável de uma habilidade pelo catálogo carregado ou mapa local.
 */
export function getSkillDisplayName(
  skillKey: string,
  skills?: Pick<SkillPackage, 'key' | 'name'>[],
): string {
  const key = (skillKey || '').trim();
  if (!key) return '';
  const match = skills?.find((s) => s.key === key);
  if (match?.name) return match.name;
  return DEFAULT_SKILL_LABELS[key] || key;
}

/**
 * Resolve o nome amigável de uma ação pelos apps carregados ou mapa local.
 */
export function getActionDisplayName(
  actionKey: string,
  apps?: Pick<BotAppInfo, 'actions'>[],
): string {
  const key = (actionKey || '').trim();
  if (!key) return '';
  if (apps) {
    for (const app of apps) {
      const found = app.actions?.find((a) => a.action_key === key);
      if (found?.label) return found.label;
    }
  }
  return DEFAULT_ACTION_LABELS[key] || key;
}

/**
 * Enriquece o objetivo do template com respostas preenchidas nas perguntas de configuração.
 */
export function buildGoalWithSetupAnswers(
  baseGoal: string,
  questions: string[] | undefined,
  answers: Record<number, string>,
): string {
  const cleanBase = (baseGoal || '').trim();
  if (!questions || questions.length === 0) return cleanBase;
  const details = questions
    .map((q, idx) => {
      const ans = (answers[idx] || '').trim();
      return ans ? `${q} ${ans}` : '';
    })
    .filter(Boolean);
  if (details.length === 0) return cleanBase;
  return `${cleanBase}\nPreferências: ${details.join(' · ')}`;
}
