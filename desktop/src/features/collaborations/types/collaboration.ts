export type ConnectionTier = 'work' | 'friend' | 'inner_circle';

export interface CollabSummary {
  active_spaces: number;
  private_artifacts: number;
  active_negotiations: number;
  connections_count: number;
  pending_invites: number;
}

export const TIER_LABELS: Record<ConnectionTier, string> = {
  work: 'Trabalho',
  friend: 'Amigo',
  inner_circle: 'Círculo Íntimo',
};

export function formatSummarySubtitle(s: CollabSummary | null): string {
  if (!s) return 'Rede, negociações e artefatos';
  const parts: string[] = [];
  if (s.active_spaces > 0) parts.push(`${s.active_spaces} ${s.active_spaces === 1 ? 'ativa' : 'ativas'}`);
  if (s.active_negotiations > 0) parts.push(`${s.active_negotiations} ${s.active_negotiations === 1 ? 'negociação' : 'negociações'}`);
  if (s.connections_count > 0) parts.push(`${s.connections_count} ${s.connections_count === 1 ? 'conexão' : 'conexões'}`);
  if (s.pending_invites > 0) parts.push(`${s.pending_invites} ${s.pending_invites === 1 ? 'convite' : 'convites'}`);
  return parts.length > 0 ? parts.join(' · ') : 'Rede, negociações e artefatos';
}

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

export type SpaceMemberRole = 'editor' | 'voter' | 'viewer';

export interface SpaceMember {
  id: string;
  user_id?: string;
  guest_name?: string;
  guest_email?: string;
  role: 'owner' | SpaceMemberRole;
}

export interface Space {
  id: string;
  slug: string;
  owner_id: string;
  kind: 'booking' | 'poll' | 'trip' | 'goal' | 'custom_artifact';
  title: string;
  visibility: 'private' | 'link_guest' | 'public';
  state_json: string;
  state_version: number;
  updated_at: string;
  members?: SpaceMember[];
}
