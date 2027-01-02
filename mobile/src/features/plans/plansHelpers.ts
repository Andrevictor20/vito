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
  blueBg?: string;
  orangeBg?: string;
  purpleBg?: string;
  redBg?: string;
  tealBg?: string;
  greenBg?: string;
  finBg?: string;
  surfaceContainerHigh?: string;
}

export function isFinancePlanItem(it: PlansItem & { category?: string; source?: string }): boolean {
  const cat = (it.category || '').toLowerCase();
  if (it.source === 'vito_finance' || cat.includes('finan')) return true;
  const text = `${it.title || ''} ${it.subtitle || ''}`.toLowerCase();
  return /\b(assinatura|boleto|fatura|conta fixa|conta|vencimento|fechamento|mensalidade|aluguel|pagar|pagamento|parcela|valor previsto|cart[aã]o|pix)\b|r\$\s*\d/.test(
    text
  );
}

export function getPlanItemVisual(
  it: PlansItem,
  colors: PlanVisualPalette
): { accent: string; tileBg: string; tag: string } {
  const fallbackBg = colors.surfaceContainerHigh ?? 'rgba(128,128,136,0.14)';
  if (it.kind === 'holiday') {
    return { accent: colors.orange, tileBg: colors.orangeBg ?? fallbackBg, tag: 'Feriado' };
  }
  if (it.kind === 'reminder') {
    return { accent: colors.teal, tileBg: colors.tealBg ?? fallbackBg, tag: 'Lembrete' };
  }
  if (it.kind === 'task') {
    return it.is_overdue
      ? { accent: colors.red, tileBg: colors.redBg ?? fallbackBg, tag: 'Atrasada' }
      : { accent: colors.acc, tileBg: colors.greenBg ?? fallbackBg, tag: 'Tarefa' };
  }
  if (isFinancePlanItem(it)) {
    return { accent: colors.fin, tileBg: colors.finBg ?? fallbackBg, tag: 'Finanças' };
  }
  const tl = it.title.toLowerCase();
  if (tl.includes('aula') || tl.includes('estudo') || tl.includes('inglês') || tl.includes('ingles') || tl.includes('curso')) {
    return { accent: colors.purple, tileBg: colors.purpleBg ?? fallbackBg, tag: 'Estudo' };
  }
  if (tl.includes('reunião') || tl.includes('reuniao') || tl.includes('call') || tl.includes('alinhamento')) {
    return { accent: colors.blue, tileBg: colors.blueBg ?? fallbackBg, tag: 'Reunião' };
  }
  if (tl.includes('foco') || tl.includes('trabalho')) {
    return { accent: colors.blue, tileBg: colors.blueBg ?? fallbackBg, tag: 'Foco' };
  }
  if (tl.includes('feriado') || tl.includes('ano novo') || tl.includes('natal')) {
    return { accent: colors.orange, tileBg: colors.orangeBg ?? fallbackBg, tag: 'Feriado' };
  }
  return { accent: colors.blue, tileBg: colors.blueBg ?? fallbackBg, tag: 'Evento' };
}

export function extractMeetingInfo(rawSubtitle?: string): {
  displaySubtitle: string;
  meetingUrl?: string;
} {
  const raw = (rawSubtitle || '').trim();
  if (!raw) return { displaySubtitle: '' };
  const match = raw.match(/https?:\/\/[^\s]+/i);
  if (!match) return { displaySubtitle: raw };

  const url = match[0];
  const lower = url.toLowerCase();
  let label = 'Link da reunião';
  if (lower.includes('meet.google.com')) label = 'Google Meet';
  else if (lower.includes('zoom.us')) label = 'Zoom';
  else if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) label = 'Microsoft Teams';
  else if (lower.includes('whereby.com')) label = 'Whereby';

  const rest = raw.replace(url, '').replace(/\s*[·\-–|]\s*$/, '').trim();
  const displaySubtitle = rest ? `${rest} · ${label}` : label;
  return { displaySubtitle, meetingUrl: url };
}

export function formatFullDateSubtitle(d: Date): string {
  const formatted = d.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export interface GroupedPlansDay {
  holidays: PlansItem[];
  events: PlansItem[];
  tasks: PlansItem[];
  reminders: PlansItem[];
}

export function groupTodayItems(items: PlansItem[]): GroupedPlansDay {
  const holidays: PlansItem[] = [];
  const events: PlansItem[] = [];
  const tasks: PlansItem[] = [];
  const reminders: PlansItem[] = [];
  for (const it of items) {
    if (it.kind === 'holiday') holidays.push(it);
    else if (it.kind === 'event') events.push(it);
    else if (it.kind === 'reminder') reminders.push(it);
    else tasks.push(it);
  }
  return { holidays, events, tasks, reminders };
}
