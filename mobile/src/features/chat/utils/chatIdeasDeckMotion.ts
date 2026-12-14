export interface IdeaCard {
  id: string;
  tag: string;
  title: string;
  subtitle: string;
  prompt: string;
  layout: 'agenda' | 'gmail' | 'whatsapp' | 'radar' | 'task';
}

export interface ChatDeckContext {
  dayEventsCount?: number;
  nextEventTitle?: string;
  nextEventTime?: string;
  pendingTodosCount?: number;
  overdueTodosCount?: number;
  pendingActionsCount?: number;
}

export const IDEA_CARDS: IdeaCard[] = [
  {
    id: 'agenda',
    tag: 'Agenda · Hoje',
    title: 'Organizar o meu dia',
    subtitle: 'Revisa compromissos, horários livres e blocos de foco',
    prompt: 'Organiza a minha agenda de hoje e sugere blocos de foco',
    layout: 'agenda',
  },
  {
    id: 'tasks',
    tag: 'Tarefas',
    title: 'Priorizar pendências',
    subtitle: 'Ordena o que vence hoje e o que exige atenção imediata',
    prompt: 'Quais são minhas tarefas prioritárias para hoje?',
    layout: 'task',
  },
  {
    id: 'finance',
    tag: 'Finanças',
    title: 'Saldo e gastos do mês',
    subtitle: 'Analisa quanto pode gastar hoje, faturas e assinaturas',
    prompt: 'Como estão minhas finanças hoje e quanto posso gastar no dia?',
    layout: 'radar',
  },
  {
    id: 'routines',
    tag: 'Rotinas',
    title: 'Acompanhar automações',
    subtitle: 'Cria ou revisa rotinas que monitoram prazos por você',
    prompt: 'Mostra minhas rotinas ativas e sugestões do que automatizar',
    layout: 'radar',
  },
  {
    id: 'emails',
    tag: 'Gmail',
    title: 'Triagem de e-mails',
    subtitle: 'Destaca mensagens importantes e cobranças recentes',
    prompt: 'Resume os meus e-mails mais importantes de hoje',
    layout: 'gmail',
  },
  {
    id: 'whatsapp',
    tag: 'WhatsApp',
    title: 'Mensagens e lembretes',
    subtitle: 'Prepara respostas ou agenda envios para mais tarde',
    prompt: 'Me ajude a responder ou agendar mensagens no WhatsApp',
    layout: 'whatsapp',
  },
  {
    id: 'briefing',
    tag: 'Resumo executivo',
    title: 'Panorama do seu dia',
    subtitle: 'Cruza agenda, tarefas e finanças em segundos',
    prompt: 'Me dá um resumo executivo completo do meu dia hoje',
    layout: 'radar',
  },
];

/**
 * Constrói os 7 cards do baralho do Chat refletindo o estado real do app
 * (eventos de hoje, tarefas pendentes/atrasadas e aprovações de rotinas).
 */
export function buildContextualIdeaCards(ctx: ChatDeckContext = {}): IdeaCard[] {
  const dayEvents = Math.max(0, ctx.dayEventsCount ?? 0);
  const pendingTodos = Math.max(0, ctx.pendingTodosCount ?? 0);
  const overdueTodos = Math.max(0, ctx.overdueTodosCount ?? 0);
  const pendingActions = Math.max(0, ctx.pendingActionsCount ?? 0);

  const agendaCard: IdeaCard = dayEvents > 0
    ? {
        id: 'agenda',
        tag: `Agenda · ${dayEvents} ${dayEvents === 1 ? 'evento' : 'eventos'}`,
        title: ctx.nextEventTitle ? `Próximo: ${ctx.nextEventTitle}` : 'Revisar agenda de hoje',
        subtitle: ctx.nextEventTime
          ? `Hoje às ${ctx.nextEventTime} · Encaixar tarefas nos intervalos`
          : `${dayEvents} ${dayEvents === 1 ? 'compromisso marcado' : 'compromissos marcados'} para hoje`,
        prompt: 'Revisa meus compromissos de hoje e sugere onde encaixar foco',
        layout: 'agenda',
      }
    : IDEA_CARDS[0];

  const tasksCard: IdeaCard = pendingTodos > 0
    ? {
        id: 'tasks',
        tag: overdueTodos > 0 ? `Tarefas · ${overdueTodos} atrasadas` : `Tarefas · ${pendingTodos} ativas`,
        title: overdueTodos > 0 ? 'Resolver pendências urgentes' : 'Focar nas tarefas de hoje',
        subtitle:
          overdueTodos > 0
            ? `${overdueTodos} ${overdueTodos === 1 ? 'atrasada' : 'atrasadas'} e ${pendingTodos} em aberto no total`
            : `${pendingTodos} ${pendingTodos === 1 ? 'tarefa em aberto' : 'tarefas em aberto'} aguardando execução`,
        prompt:
          overdueTodos > 0
            ? 'Me ajude a resolver e reagendar minhas tarefas atrasadas primeiro'
            : 'Organiza minhas tarefas pendentes em ordem de prioridade',
        layout: 'task',
      }
    : IDEA_CARDS[1];

  const routinesCard: IdeaCard = pendingActions > 0
    ? {
        id: 'routines',
        tag: `Rotinas · ${pendingActions} pendente${pendingActions === 1 ? '' : 's'}`,
        title: 'Revisar aprovações',
        subtitle: `${pendingActions} ${pendingActions === 1 ? 'ação sugerida' : 'ações sugeridas'} aguardando sua decisão`,
        prompt: 'Mostra as ações pendentes das minhas rotinas para eu aprovar',
        layout: 'radar',
      }
    : IDEA_CARDS[3];

  const briefingParts: string[] = [];
  if (dayEvents > 0) briefingParts.push(`${dayEvents} ${dayEvents === 1 ? 'evento' : 'eventos'}`);
  if (pendingTodos > 0) briefingParts.push(`${pendingTodos} ${pendingTodos === 1 ? 'tarefa' : 'tarefas'}`);
  if (pendingActions > 0) briefingParts.push(`${pendingActions} ${pendingActions === 1 ? 'aprovação' : 'aprovações'}`);

  const briefingCard: IdeaCard =
    briefingParts.length > 0
      ? {
          id: 'briefing',
          tag: 'Resumo do dia',
          title: 'Resumo executivo',
          subtitle: `Hoje: ${briefingParts.join(' · ')}`,
          prompt: 'Faz um resumo executivo do meu dia com eventos, tarefas e finanças',
          layout: 'radar',
        }
      : IDEA_CARDS[6];

  return [
    agendaCard,
    tasksCard,
    IDEA_CARDS[2],
    routinesCard,
    IDEA_CARDS[4],
    IDEA_CARDS[5],
    briefingCard,
  ];
}

export const CAROUSEL_TIMING = {
  durationMs: 380,
  bezier: [0.2, 0.8, 0.2, 1] as const,
  swipeThresholdPx: 26,
  dragScalePx: 155,
  spring: {
    damping: 22,
    stiffness: 240,
    mass: 0.8,
  },
};

export function getCardOffset(index: number, cur: number, total: number): number {
  let d = (index - cur + total) % total;
  if (d > total / 2) {
    d = d - total;
  }
  return d;
}

export function getCardVisualSpec(effDistance: number) {
  if (effDistance === 0) {
    return { tx: 0, rot: '0deg', scale: 1.0, op: 1.0 };
  } else if (effDistance === 1) {
    return { tx: 58, rot: '5deg', scale: 0.93, op: 1.0 };
  } else if (effDistance === -1) {
    return { tx: -58, rot: '-5deg', scale: 0.93, op: 1.0 };
  } else if (effDistance >= 2) {
    return { tx: 86, rot: '8deg', scale: 0.86, op: 0.0 };
  } else {
    return { tx: -86, rot: '-8deg', scale: 0.86, op: 0.0 };
  }
}
