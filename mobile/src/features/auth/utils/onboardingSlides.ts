export interface OnboardingSlide {
  id: string
  title: string
  description: string
}

export const ONBOARDING_SLIDES: readonly OnboardingSlide[] = [
  {
    id: 'intro',
    title: 'Conheça o Vito',
    description:
      'Conecte 1 ou 2 fontes essenciais em segundos e deixe o resto para quando você precisar no chat.',
  },
  {
    id: 'agenda-tarefas',
    title: 'Agenda & Gmail em 20s',
    description:
      'Ao entrar, fazemos uma leitura rápida e somente leitura dos últimos 7 dias — ou pule e explore livremente.',
  },
  {
    id: 'financas',
    title: '2 ações reais no seu Feed',
    description:
      'Antes do seu primeiro comando, o Vito já entrega cards úteis e acionáveis com base na sua semana.',
  },
  {
    id: 'bots',
    title: 'Transparência e controle total',
    description:
      'Veja tudo o que o Vito aprendeu na Memória e desfaça ações automáticas com 1 toque ou por voz.',
  },
] as const
