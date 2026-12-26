import { ApiClient } from '../../../services/api/client';
import {
  FeedDiscussResponse,
  FeedFeedbackState,
  FeedFilterKey,
  FeedItem,
  FeedPreference,
} from '../types/feed';

export class FeedApi {
  constructor(private readonly client: ApiClient) {}

  async fetchItems(filter: FeedFilterKey, limit = 30): Promise<FeedItem[]> {
    const res = await this.client.get<{ items: FeedItem[] }>(
      `/api/v1/feed?filter=${encodeURIComponent(filter)}&limit=${limit}`,
    );
    return res?.items ?? [];
  }

  async fetchSnoozed(limit = 20): Promise<FeedItem[]> {
    const res = await this.client.get<{ items: FeedItem[] }>(
      `/api/v1/feed/snoozed?limit=${limit}`,
    );
    return res?.items ?? [];
  }

  async calibrate(instruction: string): Promise<{ preference: FeedPreference; message: string }> {
    return this.client.post<{ preference: FeedPreference; message: string }>('/api/v1/feed/calibrate', {
      instruction,
    });
  }

  async sendFeedback(
    id: string,
    state: FeedFeedbackState,
  ): Promise<{ item: FeedItem; preference: FeedPreference }> {
    return this.client.post<{ item: FeedItem; preference: FeedPreference }>(
      `/api/v1/feed/${encodeURIComponent(id)}/feedback`,
      { state },
    );
  }

  async dismiss(id: string): Promise<{ id: string; dismissed: boolean }> {
    return this.client.post<{ id: string; dismissed: boolean }>(
      `/api/v1/feed/${encodeURIComponent(id)}/dismiss`,
      {},
    );
  }

  async markRead(id: string): Promise<{ id: string; read: boolean }> {
    return this.client.post<{ id: string; read: boolean }>(
      `/api/v1/feed/${encodeURIComponent(id)}/read`,
      {},
    );
  }

  async markAllRead(): Promise<{ marked_read: number }> {
    return this.client.post<{ marked_read: number }>('/api/v1/feed/read-all', {});
  }

  async snooze(
    id: string,
    duration: '24h' | 'until_monday',
  ): Promise<{ id: string; snoozed_until: string }> {
    return this.client.post<{ id: string; snoozed_until: string }>(
      `/api/v1/feed/${encodeURIComponent(id)}/snooze`,
      { duration },
    );
  }

  async unsnooze(id: string): Promise<{ id: string; unsnoozed: boolean }> {
    return this.client.post<{ id: string; unsnoozed: boolean }>(
      `/api/v1/feed/${encodeURIComponent(id)}/unsnooze`,
      {},
    );
  }

  async discuss(id: string): Promise<FeedDiscussResponse> {
    return this.client.post<FeedDiscussResponse>(`/api/v1/feed/${encodeURIComponent(id)}/discuss`, {});
  }

  async promoteToRoutine(id: string): Promise<{ routine_id: string }> {
    return this.client.post<{ routine_id: string }>(`/api/v1/feed/${encodeURIComponent(id)}/promote`, {});
  }

  async executeBlockAction(blockId: string, actionId = 'confirm'): Promise<unknown> {
    return this.client.post(`/api/v1/blocks/${encodeURIComponent(blockId)}/action`, {
      action_id: actionId,
    });
  }

  async fetchPreferences(): Promise<FeedPreference[]> {
    const res = await this.client.get<{ preferences: FeedPreference[] }>('/api/v1/feed/preferences');
    return res?.preferences ?? [];
  }

  async updatePreference(topic: string, delta: number, muted: boolean): Promise<FeedPreference> {
    const res = await this.client.put<{ preference: FeedPreference }>('/api/v1/feed/preferences', {
      topic,
      delta,
      muted,
    });
    return res.preference;
  }
}
