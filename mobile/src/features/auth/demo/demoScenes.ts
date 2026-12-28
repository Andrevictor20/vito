import type { LoginPalette } from '../utils/loginPalette'

export type DemoTone = 'blue' | 'fin' | 'orange' | 'acc' | 'red' | 'purple'

export type DemoCardKind =
  | 'agenda'
  | 'finance'
  | 'radar'
  | 'whatsapp'
  | 'email'
  | 'boleto'
  | 'tarefa'

export interface DemoSceneCardChip {
  kind: DemoCardKind
  title: string
  subtitle?: string
  trailing?: 'check' | 'value' | 'status' | 'tag' | 'pills'
  trailingValue?: string
  tagLabel?: string
  tagTone?: 'red' | 'purple' | 'green'
  bubbleTitle?: string
  bubbleText?: string
  bubbleTone?: 'green' | 'red'
  isCol?: boolean
}

export interface DemoScene {
  id: string
  headline: string
  tone: DemoTone
  userText: string
  vitoText: string
  card: DemoSceneCardChip
  photo?: boolean
}

export const DEMO_HEADLINES = [
  'cuidar das finanças',
  'ler seus e-mails',
  'automatizar rotinas',
  'organizar a agenda',
] as const

export function headlineColor(tone: DemoTone, palette: LoginPalette): string {
  switch (tone) {
    case 'blue':
      return palette.blue
    case 'fin':
      return palette.fin
    case 'orange':
      return palette.orange
    case 'red':
      return palette.red
    case 'purple':
      return palette.purple
    case 'acc':
    default:
      return palette.acc
  }
}

/**
 * Quatro cenas canônicas da demonstração animada da tela de login v6.
 */
export const DEMO_SCENES: readonly DemoScene[] = [
  {
    id: 'financas-uber',
    headline: 'cuidar das finanças',
    tone: 'fin',
    userText: 'Quanto gastei com Uber esse mês?',
    vitoText: 'R$ 212,40 em 14 corridas (+18% vs média).',
    card: {
      kind: 'finance',
      title: 'Uber · Outubro',
      subtitle: '14 corridas · Nubank',
      trailing: 'value',
      trailingValue: 'R$ 212',
    },
  },
  {
    id: 'emails',
    headline: 'ler seus e-mails',
    tone: 'red',
    userText: 'Tem algum e-mail urgente hoje?',
    vitoText: 'Sim — Ana Souza pediu retorno na proposta.',
    card: {
      kind: 'email',
      title: 'Ana Souza · Proposta',
      subtitle: 'Responder hoje · Gmail',
      trailing: 'tag',
      tagLabel: 'Urgente',
      tagTone: 'red',
    },
  },
  {
    id: 'rotina-manha',
    headline: 'automatizar rotinas',
    tone: 'orange',
    userText: 'Todo dia às 7h30, me manda um resumo do meu dia',
    vitoText: 'Bot ativado. Seu resumo chega às 7h30 no WhatsApp.',
    card: {
      kind: 'radar',
      title: 'Resumo da manhã',
      subtitle: 'Todo dia · 07:30 · WhatsApp',
      trailing: 'status',
      tagLabel: 'Ativo',
      tagTone: 'green',
    },
  },
  {
    id: 'dentista',
    headline: 'organizar a agenda',
    tone: 'blue',
    userText: 'Dentista terça às 15h',
    vitoText: 'Marcado. Sem conflitos na sua agenda.',
    card: {
      kind: 'agenda',
      title: 'Dentista',
      subtitle: 'Terça, 15:00 · Google Agenda',
      trailing: 'check',
    },
  },
] as const

export const DEMO_SCENE_COUNT = DEMO_SCENES.length

export function demoSceneById(id: string): DemoScene | undefined {
  return DEMO_SCENES.find((s) => s.id === id)
}

export function nextSceneIndex(current: number): number {
  return (current + 1) % DEMO_SCENE_COUNT
}
