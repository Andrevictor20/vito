export type OnboardingSlideId =
  | 'conversa'
  | 'planos'
  | 'rotinas'
  | 'financas'
  | 'colaboracao'

export interface OnboardingSlide {
  id: OnboardingSlideId
  title: string
  description: string
  bubble: string
  mascotState: 'gentleman' | 'happy' | 'idle' | 'blink'
}

export const ONBOARDING_SLIDES: readonly OnboardingSlide[] = [
  {
    id: 'conversa',
    title: 'Oi, eu sou o Vito.',
    description:
      'Você fala do seu jeito, escrevendo ou por voz. Eu transformo a conversa em plano, lembrete e ação de verdade.',
    bubble: 'Oi! Eu sou o Vito',
    mascotState: 'gentleman',
  },
  {
    id: 'planos',
    title: 'Seu dia se organiza sozinho.',
    description:
      'Agenda, tarefas e decisões num lugar só. Você aprova o que importa; o resto eu deixo pronto.',
    bubble: 'Deixa comigo',
    mascotState: 'happy',
  },
  {
    id: 'rotinas',
    title: 'Eu acompanho por você.',
    description:
      'Resumo da manhã, preço que caiu, fatura chegando: rotinas que vigiam e só chamam quando muda algo.',
    bubble: 'Eu vigio pra você',
    mascotState: 'blink',
  },
  {
    id: 'financas',
    title: 'Seu dinheiro, sem susto.',
    description:
      'Saldo livre, gastos da semana e o mês em categorias — direto ao ponto, do jeito que você já conhece.',
    bubble: 'Sem susto',
    mascotState: 'idle',
  },
  {
    id: 'colaboracao',
    title: 'Planos que andam em grupo.',
    description:
      'Votação, lista e artefatos compartilhados — e quem ainda não tem Vito participa pelo link.',
    bubble: 'Chama a galera',
    mascotState: 'happy',
  },
] as const
