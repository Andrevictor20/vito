import { ApiClient } from '../../../services/api/client';
import { FeedDiscussResponse, FeedFilterKey, FeedItem, FeedPreference } from '../types/feed';

export class FeedApi {
  constructor(private readonly client: ApiClient) {}

  async fetchItems(filter: FeedFilterKey, limit = 30): Promise<FeedItem[]> {
    const res = await this.client.get<{ items: FeedItem[] }>(
      `/api/v1/feed?filter=${encodeURIComponent(filter)}&limit=${limit}`,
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
    state: 'liked' | 'muted' | 'none',
  ): Promise<{ item: FeedItem; preference: FeedPreference }> {
    return this.client.post<{ item: FeedItem; preference: FeedPreference }>(
      `/api/v1/feed/${encodeURIComponent(id)}/feedback`,
      { state },
    );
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

  async discuss(id: string): Promise<FeedDiscussResponse> {
    return this.client.post<FeedDiscussResponse>(`/api/v1/feed/${encodeURIComponent(id)}/discuss`, {});
  }

  async promoteToRoutine(id: string): Promise<{ routine_id: string }> {
    return this.client.post<{ routine_id: string }>(`/api/v1/feed/${encodeURIComponent(id)}/promote`, {});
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
