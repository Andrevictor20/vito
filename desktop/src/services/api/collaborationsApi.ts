import { ApiClient } from './client';
import type {
  CollabSummary,
  ConnectionTier,
  ConnectionView,
  Negotiation,
  NetworkProfile,
  PublicProfile,
  Space,
  SpaceMember,
  SpaceMemberRole,
} from '../../features/collaborations/types/collaboration';

export class CollaborationsApi {
  constructor(private client: ApiClient) {}

  fetchCollabSummary(): Promise<CollabSummary> {
    return this.client.request<CollabSummary>('/api/v1/collaborations/summary');
  }

  fetchNetworkProfile(): Promise<NetworkProfile> {
    return this.client.request<NetworkProfile>('/api/v1/network/profile');
  }

  updateNetworkProfile(
    payload: Partial<Pick<NetworkProfile, 'handle' | 'display_name' | 'discoverable_by' | 'public_booking_enabled'>>
  ): Promise<NetworkProfile> {
    return this.client.request<NetworkProfile>('/api/v1/network/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  searchHandle(handle: string): Promise<{ found: boolean; profile?: PublicProfile }> {
    return this.client.request<{ found: boolean; profile?: PublicProfile }>(
      `/api/v1/network/search?handle=${encodeURIComponent(handle.replace(/^@/, ''))}`
    );
  }

  async fetchConnections(): Promise<ConnectionView[]> {
    const r = await this.client.request<{ connections: ConnectionView[] }>('/api/v1/network/connections');
    return r.connections ?? [];
  }

  requestConnection(handle: string, tier: ConnectionTier = 'friend'): Promise<ConnectionView> {
    return this.client.request<ConnectionView>('/api/v1/network/connections/request', {
      method: 'POST',
      body: JSON.stringify({ handle, tier }),
    });
  }

  respondConnection(
    id: string,
    action: 'accept' | 'decline' | 'block',
    tier: ConnectionTier = 'friend'
  ): Promise<ConnectionView> {
    return this.client.request<ConnectionView>(`/api/v1/network/connections/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action, tier }),
    });
  }

  updateConnectionTier(id: string, tier: ConnectionTier): Promise<ConnectionView> {
    return this.client.request<ConnectionView>(`/api/v1/network/connections/${id}/tier`, {
      method: 'PATCH',
      body: JSON.stringify({ tier }),
    });
  }

  removeConnection(id: string): Promise<void> {
    return this.client.request<void>(`/api/v1/network/connections/${id}`, { method: 'DELETE' });
  }

  createFriendInvite(default_tier: ConnectionTier = 'friend'): Promise<{ token: string; expires_at: string }> {
    return this.client.request<{ token: string; expires_at: string }>('/api/v1/network/invites', {
      method: 'POST',
      body: JSON.stringify({ default_tier, max_uses: 5 }),
    });
  }

  async fetchNegotiations(): Promise<Negotiation[]> {
    const r = await this.client.request<{ negotiations: Negotiation[] }>('/api/v1/negotiations');
    return r.negotiations ?? [];
  }

  startNegotiation(peer_user_id: string, topic: string, duration_min = 30): Promise<Negotiation> {
    return this.client.request<Negotiation>('/api/v1/negotiations', {
      method: 'POST',
      body: JSON.stringify({ peer_user_id, topic, duration_min }),
    });
  }

  approveNegotiation(id: string, resolved_via: 'app' | 'voice' = 'app'): Promise<Negotiation> {
    return this.client.request<Negotiation>(`/api/v1/negotiations/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ resolved_via }),
    });
  }

  declineNegotiation(id: string): Promise<Negotiation> {
    return this.client.request<Negotiation>(`/api/v1/negotiations/${id}/decline`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async fetchSpaces(): Promise<Space[]> {
    const r = await this.client.request<{ spaces: Space[] }>('/api/v1/spaces');
    return r.spaces ?? [];
  }

  createSpace(payload: {
    kind: Space['kind'];
    title: string;
    visibility?: Space['visibility'];
    initial_state?: Record<string, unknown>;
  }): Promise<Space> {
    return this.client.request<Space>('/api/v1/spaces', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  applySpaceOp(
    slug: string,
    op: { type: 'set' | 'push' | 'remove' | 'toggle_vote' | 'upsert_item'; path: string; item_id?: string; value?: unknown }
  ): Promise<Space> {
    return this.client.request<Space>(`/api/v1/spaces/${slug}/ops`, {
      method: 'POST',
      body: JSON.stringify(op),
    });
  }

  askSpaceVito(slug: string, prompt: string): Promise<{ reply: string; can_edit_artifact: boolean }> {
    return this.client.request<{ reply: string; can_edit_artifact: boolean }>(`/api/v1/spaces/${slug}/ask`, {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    });
  }

  addSpaceMember(
    slug: string,
    payload: { user_id?: string; handle?: string; role?: SpaceMemberRole }
  ): Promise<SpaceMember> {
    return this.client.request<SpaceMember>(`/api/v1/spaces/${slug}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  removeSpaceMember(slug: string, memberId: string): Promise<void> {
    return this.client.request<void>(`/api/v1/spaces/${slug}/members/${memberId}`, { method: 'DELETE' });
  }

  inviteSpaceByEmail(
    slug: string,
    payload: { email: string; name?: string; role?: SpaceMemberRole }
  ): Promise<{ sent: boolean; member?: SpaceMember }> {
    return this.client.request<{ sent: boolean; member?: SpaceMember }>(`/api/v1/spaces/${slug}/invite-email`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  remindSpaceParticipants(slug: string, message?: string): Promise<{ reminded: number }> {
    return this.client.request<{ reminded: number }>(`/api/v1/spaces/${slug}/remind`, {
      method: 'POST',
      body: JSON.stringify({ message: message ?? '' }),
    });
  }

  deleteSpace(slug: string): Promise<void> {
    return this.client.request<void>(`/api/v1/spaces/${slug}`, { method: 'DELETE' });
  }
}
