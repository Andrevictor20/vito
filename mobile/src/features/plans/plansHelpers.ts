import type { PlansItem } from '../../services/plansApi';

export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatHourRange(startAt?: string, endAt?: string): string {
  if (!startAt) return '';
  const st = new Date(startAt);
  if (Number.isNaN(st.getTime())) return '';
  const hh = String(st.getHours()).padStart(2, '0');
  const mm = String(st.getMinutes()).padStart(2, '0');
  if (!endAt) return `${hh}:${mm}`;
  const en = new Date(endAt);
  if (Number.isNaN(en.getTime())) return `${hh}:${mm}`;
  return `${hh}:${mm}\n${String(en.getHours()).padStart(2, '0')}:${String(en.getMinutes()).padStart(2, '0')}`;
}

export function formatDayBadge(iso?: string): { day: string; mon: string } {
  if (!iso) return { day: '--', mon: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: '--', mon: '' };
  const mons = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  return { day: String(d.getDate()).padStart(2, '0'), mon: mons[d.getMonth()] || '' };
}

export interface PlanVisualPalette {
  acc: string;
  blue: string;
  orange: string;
  purple: string;
  red: string;
  teal: string;
  fin: string;
  muted: string;
}

export function getPlanItemVisual(it: PlansItem, colors: PlanVisualPalette): { accent: string; tag: string } {
  if (it.kind === 'holiday') {
    return { accent: colors.orange, tag: 'Feriado' };
  }
  if (it.kind === 'reminder') {
    return { accent: colors.muted, tag: 'Lembrete' };
  }
  if (it.kind === 'task') {
    return it.is_overdue
      ? { accent: colors.red, tag: 'Atrasada' }
      : { accent: colors.acc, tag: 'Tarefa' };
  }
  const tl = it.title.toLowerCase();
  if (/\b(boleto|fatura|conta|pagar|pagamento)\b/.test(tl)) {
    return { accent: colors.fin, tag: 'Boleto' };
  }
  if (tl.includes('aula') || tl.includes('estudo') || tl.includes('inglês') || tl.includes('ingles') || tl.includes('curso')) {
    return { accent: colors.purple, tag: 'Estudo' };
  }
  if (tl.includes('reunião') || tl.includes('reuniao') || tl.includes('call') || tl.includes('alinhamento')) {
    return { accent: colors.blue, tag: 'Reunião' };
  }
  if (tl.includes('foco') || tl.includes('trabalho')) {
    return { accent: colors.blue, tag: 'Foco' };
  }
  if (tl.includes('feriado') || tl.includes('ano novo') || tl.includes('natal')) {
    return { accent: colors.orange, tag: 'Feriado' };
  }
  return { accent: colors.blue, tag: 'Evento' };
}
