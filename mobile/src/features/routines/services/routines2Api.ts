import { ApiClient } from '../../../services/api/client';

export interface Routine2 {
  id: string;
  user_id: string;
  skill_id?: string;
  title: string;
  category: string;
  enabled: boolean;
  goal_text: string;
  schedule_label: string;
  delivery_channel: 'app' | 'whatsapp' | 'telegram' | 'feed';
  critical_alarm: boolean;
  only_on_change: boolean;
  max_runs_per_day: number;
  token_budget: number;
  stale_after_hours: number;
  stale_policy: 'warn_and_retry' | 'silent_retry';
  active_hours_start?: string;
  active_hours_end?: string;
  active_days: string;
  calendar_conflict_policy: 'defer_until_free' | 'skip_if_busy' | 'deliver_normally';
  snoozed_until?: string;
  compiled_spec: Record<string, unknown>;
  rules: string[];
  last_snapshot: Record<string, unknown>;
  next_run_at?: string;
  updated_at: string;
}

export interface RoutineRun {
  id: string;
  routine_id: string;
  outcome:
    | 'no_change'
    | 'alert_sent'
    | 'approval_requested'
    | 'baseline_created'
    | 'stale_data'
    | 'budget_capped'
    | 'deferred_busy'
    | 'skipped_window'
    | 'failed';
  summary: string;
  duration_ms?: number;
  ran_at: string;
}

export interface RoutineOverviewResponse {
  routine: Routine2;
  pending_proposals: unknown[];
  snapshot: Record<string, unknown>;
  budget_summary_pt: string;
  runs: RoutineRun[];
  composer_chips: string[];
}

export interface RoutineChatResponse {
  reply: string;
  mutations: string[];
  invalidate_queries: string[];
  routine: Routine2;
}

export interface RoutineContractBlock {
  block_type: 'routine_contract';
  title: string;
  flow_label: string;
  schedule_label: string;
  only_on_change: boolean;
  dry_run_summary: string;
  clarification_ask?: string;
  compiled_spec: Record<string, unknown>;
  baseline_snapshot: Record<string, unknown>;
}

export class Routines2Api {
  constructor(private readonly client: ApiClient) {}

  async fetchOverview(routineId: string): Promise<RoutineOverviewResponse> {
    return this.client.get<RoutineOverviewResponse>(
      `/api/v1/routines/${encodeURIComponent(routineId)}/overview`,
    );
  }

  async sendAdjustment(routineId: string, message: string): Promise<RoutineChatResponse> {
    return this.client.post<RoutineChatResponse>(
      `/api/v1/routines/${encodeURIComponent(routineId)}/adjust`,
      { message },
    );
  }

  async compileDryRun(payload: {
    title: string;
    goal_text: string;
    bound_toolkits: string[];
    schedule_label?: string;
    confirm_persist?: boolean;
  }): Promise<{ stage: number; contract: RoutineContractBlock; persisted_routine?: Routine2 }> {
    return this.client.post('/api/v1/routines/compile', payload);
  }
}
