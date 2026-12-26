import { api } from './api';

export interface PlansWeekDay {
  date: string;
  event_count: number;
  task_count: number;
  has_holiday: boolean;
}

export interface PlansItem {
  id: string;
  kind: 'event' | 'task' | 'holiday' | 'reminder';
  title: string;
  subtitle?: string;
  start_at?: string;
  end_at?: string;
  due_date?: string;
  remind_at?: string;
  remind_repeat?: string;
  priority?: string;
  status?: string;
  all_day?: boolean;
  is_overdue?: boolean;
  age_days?: number;
}

export interface PlansOverviewResponse {
  date: string;
  today_count: number;
  availability_hint: string;
  week_strip: PlansWeekDay[];
  today: PlansItem[];
  up_next: PlansItem[];
  stale_tasks: PlansItem[];
  backlog_and_done: PlansItem[];
}

export async function fetchPlansOverview(dateISO: string): Promise<PlansOverviewResponse> {
  return api.get<PlansOverviewResponse>(`/api/v1/plans/overview?date=${encodeURIComponent(dateISO)}`);
}
