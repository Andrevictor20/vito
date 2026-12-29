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

export function resolveSpaceTitle(
  sp: Pick<{ title: string; state_json?: string }, 'title' | 'state_json'>,
): string {
  try {
    const parsed = JSON.parse(sp.state_json || '{}') as { title?: unknown };
    if (typeof parsed.title === 'string' && parsed.title.trim()) {
      return parsed.title.trim();
    }
  } catch {
    // ignore invalid state_json
  }
  return sp.title;
}
