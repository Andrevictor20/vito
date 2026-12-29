import { api } from '../../../services/api';
export type { ConnectionTier, CollabSummary } from './collaborationsTypes';
export { TIER_LABELS, formatSummarySubtitle } from './collaborationsTypes';
import type { ConnectionTier } from './collaborationsTypes';

export interface NetworkProfile {
  user_id: string;
  handle: string;
  handle_normalized: string;
  display_name: string;
  avatar_url?: string;
  discoverable_by: 'handle_only' | 'contacts_hash' | 'link_only';
  public_booking_enabled: boolean;
  updated_at: string;
}

export interface PublicProfile {
  handle: string;
  display_name: string;
  avatar_url?: string;
  public_booking_enabled: boolean;
}

export interface ConnectionView {
  id: string;
  peer_user_id: string;
  peer_handle: string;
  peer_name: string;
  peer_avatar_url?: string;
  initiated_by_me: boolean;
  status: 'pending' | 'accepted' | 'declined' | 'blocked';
  my_tier: ConnectionTier;
  created_at: string;
  updated_at: string;
}

export interface OpaqueFreeSlot {
  start: string;
  end: string;
  score: number;
}

export interface Negotiation {
  id: string;
  connection_id: string;
  initiator_user_id: string;
  responder_user_id: string;
  topic: string;
  duration_min: number;
  status: 'open' | 'awaiting_approval' | 'confirmed' | 'declined' | 'expired';
  round_count: number;
  selected_slot?: OpaqueFreeSlot;
  initiator_approved: boolean;
  responder_approved: boolean;
  updated_at: string;
}

export interface SpaceMember {
  id: string;
  user_id?: string;
  guest_name?: string;
  guest_email?: string;
  role: 'owner' | 'editor' | 'voter' | 'viewer';
}

export interface Space {
  id: string;
  slug: string;
  owner_id: string;
  kind: 'booking' | 'poll' | 'trip' | 'goal' | 'custom_artifact';
  title: string;
  visibility: 'private' | 'link_guest' | 'public';
  artifact_code?: string;
  state_json: string;
  state_version: number;
  updated_at: string;
  members?: SpaceMember[];
}

export const fetchCollabSummary = () => api.get<import('./collaborationsTypes').CollabSummary>('/api/v1/collaborations/summary');
export const fetchNetworkProfile = () => api.get<NetworkProfile>('/api/v1/network/profile');
export const updateNetworkProfile = (payload: Partial<Pick<NetworkProfile, 'handle' | 'display_name' | 'discoverable_by' | 'public_booking_enabled'>>) =>
  api.put<NetworkProfile>('/api/v1/network/profile', payload);

export const searchHandle = (handle: string) =>
  api.get<{ found: boolean; profile?: PublicProfile }>(`/api/v1/network/search?handle=${encodeURIComponent(handle.replace(/^@/, ''))}`);

export const fetchConnections = () =>
  api.get<{ connections: ConnectionView[] }>('/api/v1/network/connections').then((r) => r.connections ?? []);

export const requestConnection = (handle: string, tier: ConnectionTier = 'friend') =>
  api.post<ConnectionView>('/api/v1/network/connections/request', { handle, tier });

export const respondConnection = (id: string, action: 'accept' | 'decline' | 'block', tier: ConnectionTier = 'friend') =>
  api.post<ConnectionView>(`/api/v1/network/connections/${id}/respond`, { action, tier });

export const updateConnectionTier = (id: string, tier: ConnectionTier) =>
  api.patch<ConnectionView>(`/api/v1/network/connections/${id}/tier`, { tier });

export const removeConnection = (id: string) =>
  api.delete<void>(`/api/v1/network/connections/${id}`);

export const createFriendInvite = (default_tier: ConnectionTier = 'friend') =>
  api.post<{ token: string; expires_at: string }>('/api/v1/network/invites', { default_tier, max_uses: 5 });

export const fetchNegotiations = () =>
  api.get<{ negotiations: Negotiation[] }>('/api/v1/negotiations').then((r) => r.negotiations ?? []);

export const startNegotiation = (peer_user_id: string, topic: string, duration_min = 30) =>
  api.post<Negotiation>('/api/v1/negotiations', { peer_user_id, topic, duration_min });

export const approveNegotiation = (id: string, resolved_via: 'app' | 'voice' = 'app') =>
  api.post<Negotiation>(`/api/v1/negotiations/${id}/approve`, { resolved_via });

export const declineNegotiation = (id: string) =>
  api.post<Negotiation>(`/api/v1/negotiations/${id}/decline`, {});

export const fetchSpaces = () =>
  api.get<{ spaces: Space[] }>('/api/v1/spaces').then((r) => r.spaces ?? []);

export const fetchSpace = (slug: string) =>
  api.get<Space>(`/api/v1/spaces/${encodeURIComponent(slug)}`);

export const createSpace = (payload: {
  kind: Space['kind'];
  title: string;
  visibility?: Space['visibility'];
  initial_state?: Record<string, unknown>;
}) => api.post<Space>('/api/v1/spaces', payload);

export const applySpaceOp = (slug: string, op: { type: 'set' | 'push' | 'remove' | 'toggle_vote' | 'upsert_item'; path: string; item_id?: string; value?: unknown }) =>
  api.post<Space>(`/api/v1/spaces/${slug}/ops`, op);

export const askSpaceVito = (slug: string, prompt: string) =>
  api.post<{ reply: string; can_edit_artifact: boolean }>(`/api/v1/spaces/${slug}/ask`, { prompt });

export type SpaceMemberRole = 'editor' | 'voter' | 'viewer';

export const addSpaceMember = (slug: string, payload: { user_id?: string; handle?: string; role?: SpaceMemberRole }) =>
  api.post<SpaceMember>(`/api/v1/spaces/${slug}/members`, payload);

export const removeSpaceMember = (slug: string, memberId: string) =>
  api.delete<void>(`/api/v1/spaces/${slug}/members/${memberId}`);

export const inviteSpaceByEmail = (slug: string, payload: { email: string; name?: string; role?: SpaceMemberRole }) =>
  api.post<{ sent: boolean; member?: SpaceMember }>(`/api/v1/spaces/${slug}/invite-email`, payload);

export const remindSpaceParticipants = (slug: string, message?: string) =>
  api.post<{ reminded: number }>(`/api/v1/spaces/${slug}/remind`, { message: message ?? '' });

export const deleteSpace = (slug: string) =>
  api.delete<void>(`/api/v1/spaces/${slug}`);
