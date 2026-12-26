import { api } from './api';

export type MemorySource = 'routing' | 'finance' | 'feed' | 'person';

export interface MemoryOverviewItem {
  id: string;
  source: MemorySource;
  label: string;
  value: string;
  subtitle?: string;
  muted?: boolean;
  confidence?: string;
  vip_score?: number;
  can_reactivate?: boolean;
  updated_at?: string;
}

export interface MemoryOverviewResponse {
  routing: MemoryOverviewItem[];
  finance: MemoryOverviewItem[];
  feed: MemoryOverviewItem[];
  people: MemoryOverviewItem[];
  total_count: number;
  generated_at: string;
}

export interface MemoryOverviewPatch {
  value?: string;
  category_pt?: string;
  muted?: boolean;
  tone_profile?: string;
  vip_score?: number;
  relationship?: string;
}

export interface AutonomousActionItem {
  id: string;
  user_id: string;
  action_type: string;
  title: string;
  summary: string;
  source_toolkit?: string;
  source_routine_id?: string;
  undo_supported: boolean;
  undo_payload?: Record<string, unknown>;
  undo_expires_at?: string;
  undone_at?: string;
  created_at: string;
}

export interface AutonomousActionListResponse {
  items: AutonomousActionItem[];
  count: number;
}

export interface UndoActionResult {
  action_id: string;
  action_type: string;
  undone: boolean;
  already_undone: boolean;
  message: string;
  undone_at: string;
}

export interface BootstrapCardResumo {
  id: string;
  kind: string;
  topic: string;
  title: string;
  body: string;
  action_label: string;
}

export interface BootstrapScanResult {
  scanned_days: number;
  sources_connected: string[];
  events_analyzed: number;
  open_todos_analyzed: number;
  cards_delivered: BootstrapCardResumo[];
  home_pulse: string;
  duration_ms: number;
}

export const plano05Api = {
  getMemoryOverview(): Promise<MemoryOverviewResponse> {
    return api.get<MemoryOverviewResponse>('/api/v1/memory/overview');
  },

  updateMemoryItem(
    source: MemorySource,
    id: string,
    patch: MemoryOverviewPatch,
  ): Promise<{ ok: boolean; source: string; id: string }> {
    return api.patch(`/api/v1/memory/item/${encodeURIComponent(source)}/${encodeURIComponent(id)}`, patch);
  },

  deleteMemoryItem(
    source: MemorySource,
    id: string,
  ): Promise<{ ok: boolean; deleted: boolean; source: string; id: string }> {
    return api.delete(`/api/v1/memory/item/${encodeURIComponent(source)}/${encodeURIComponent(id)}`);
  },

  listAutonomousActions(limit = 50): Promise<AutonomousActionListResponse> {
    return api.get<AutonomousActionListResponse>(`/api/v1/actions/autonomous?limit=${limit}`);
  },

  undoAction(actionId: string): Promise<UndoActionResult> {
    return api.post<UndoActionResult>(`/api/v1/actions/${encodeURIComponent(actionId)}/undo`, {});
  },

  undoLatestAction(): Promise<UndoActionResult> {
    return api.post<UndoActionResult>('/api/v1/actions/latest/undo', {});
  },

  runOnboardingBootstrapScan(sources: string[] = ['google_calendar', 'gmail']): Promise<BootstrapScanResult> {
    return api.post<BootstrapScanResult>('/api/v1/onboarding/bootstrap-scan', { sources });
  },
};
