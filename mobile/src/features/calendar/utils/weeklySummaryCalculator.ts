import { Event, Todo } from '../../../types';
import {
  DAY_LABELS,
  formatWeekPeriod,
  generateNarrative,
  generateTips,
  getEndOfWeek,
  getEventDurationHours,
  getStartOfWeek,
  normalizeCategory,
  plural,
} from './weeklySummaryHelpers';

export { plural };

export interface DailyActivityItem {
  dayLabel: string;
  dayShort: string;
  dateStr: string;
  hours: number;
  eventsCount: number;
  isPeak: boolean;
  isToday: boolean;
}

export interface CategoryBreakdownItem {
  name: string;
  hours: number;
  percentage: number;
  color: string;
}

export interface WeeklySummaryItem {
  id: string;
  period: string;
  weekStart: Date;
  weekEnd: Date;
  isCurrentWeek: boolean;
  title: string;
  narrative: string;
  hours: number;
  eventsCount: number;
  completedTodosCount: number;
  totalTodosCount: number;
  dailyActivity: DailyActivityItem[];
  categories: CategoryBreakdownItem[];
  topEvents: Array<{ id: string; title: string; category?: string; time: string }>;
  tips: Array<{ category: string; text: string }>;
}

/**
 * Motor Principal: Converte eventos e tarefas reais em semanas ricas estruturadas
 */
export function calculateWeeklySummaries(
  events: Event[],
  todos: Todo[],
  weeksCount: number = 4
): WeeklySummaryItem[] {
  const today = new Date();
  const currentWeekStart = getStartOfWeek(today);

  const summaries: WeeklySummaryItem[] = [];

  for (let w = 0; w < weeksCount; w++) {
    const weekStart = new Date(currentWeekStart);
    weekStart.setDate(weekStart.getDate() - w * 7);
    const weekEnd = getEndOfWeek(weekStart);

    const isCurrentWeek = w === 0;
    const periodLabel = formatWeekPeriod(weekStart, weekEnd);

    // 1. Filtrar eventos da semana
    const weekEvents = events.filter((ev) => {
      try {
        const evStart = new Date(ev.start_at);
        return evStart >= weekStart && evStart <= weekEnd;
      } catch {
        return false;
      }
    });

    // 2. Filtrar tarefas da semana
    const weekTodos = todos.filter((td) => {
      try {
        const d = td.due_date ? new Date(td.due_date) : new Date(td.created_at);
        return d >= weekStart && d <= weekEnd;
      } catch {
        return false;
      }
    });

    const completedTodos = weekTodos.filter((t) => t.status === 'completed');

    // 3. Distribuição Diária de 7 Dias (Seg a Dom)
    const dailyActivity: DailyActivityItem[] = [];
    const dayHoursMap: number[] = [0, 0, 0, 0, 0, 0, 0];
    const dayEventsCountMap: number[] = [0, 0, 0, 0, 0, 0, 0];

    weekEvents.forEach((ev) => {
      const evDate = new Date(ev.start_at);
      const jsDay = evDate.getDay(); // 0 = Dom, 1 = Seg...
      const idx = jsDay === 0 ? 6 : jsDay - 1; // 0=Seg ... 6=Dom
      const dur = getEventDurationHours(ev);
      dayHoursMap[idx] += dur;
      dayEventsCountMap[idx] += 1;
    });

    const maxDayHours = Math.max(...dayHoursMap);

    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      const isToday =
        d.getDate() === today.getDate() &&
        d.getMonth() === today.getMonth() &&
        d.getFullYear() === today.getFullYear();

      dailyActivity.push({
        dayLabel: DAY_LABELS[i],
        dayShort: DAY_LABELS[i].charAt(0),
        dateStr: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
        hours: Math.round(dayHoursMap[i] * 10) / 10,
        eventsCount: dayEventsCountMap[i],
        isPeak: maxDayHours > 0 && dayHoursMap[i] === maxDayHours,
        isToday,
      });
    }

    // 4. Categorias e Horas Totais
    const categoryTotals: Record<string, { hours: number; color: string }> = {};
    let totalHours = 0;

    weekEvents.forEach((ev) => {
      const { name, color } = normalizeCategory(ev.category, ev.title);
      const dur = getEventDurationHours(ev);
      totalHours += dur;
      if (!categoryTotals[name]) {
        categoryTotals[name] = { hours: 0, color };
      }
      categoryTotals[name].hours += dur;
    });

    totalHours = Math.round(totalHours * 10) / 10;

    const categories: CategoryBreakdownItem[] = Object.entries(categoryTotals)
      .map(([name, data]) => ({
        name,
        hours: Math.round(data.hours * 10) / 10,
        percentage: totalHours > 0 ? Math.round((data.hours / totalHours) * 100) : 0,
        color: data.color,
      }))
      .sort((a, b) => b.hours - a.hours);

    const topCategory = categories.length > 0 ? categories[0].name : null;

    // 5. Principais eventos para exibição
    const topEvents = weekEvents.slice(0, 3).map((ev) => {
      const d = new Date(ev.start_at);
      const timeStr = !isNaN(d.getTime())
        ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : '';
      return {
        id: ev.id,
        title: ev.title,
        category: ev.category,
        time: timeStr,
      };
    });

    const topEventTitles = weekEvents.map((e) => e.title);
    const { title, narrative } = generateNarrative(
      totalHours,
      weekEvents.length,
      completedTodos.length,
      topCategory,
      isCurrentWeek,
      topEventTitles
    );

    const tips = generateTips(totalHours, weekEvents.length, topCategory, completedTodos.length);

    summaries.push({
      id: `week-${weekStart.toISOString().split('T')[0]}`,
      period: periodLabel,
      weekStart,
      weekEnd,
      isCurrentWeek,
      title,
      narrative,
      hours: totalHours,
      eventsCount: weekEvents.length,
      completedTodosCount: completedTodos.length,
      totalTodosCount: weekTodos.length,
      dailyActivity,
      categories,
      topEvents,
      tips,
    });
  }

  return summaries;
}
