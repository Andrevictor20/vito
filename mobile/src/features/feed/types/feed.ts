export type FeedFilterKey = 'para_voce' | 'acoes' | 'interesses' | 'sugestoes';

export type FeedItemKind =
  | 'cross_app_action'
  | 'radar_interest'
  | 'loop_hygiene'
  | 'collaboration_network'
  | 'proactive_idea';

export interface FeedSourceLink {
  label: string;
  toolkit?: string;
  ref?: string;
}

export interface FeedItem {
  id: string;
  user_id: string;
  kind: FeedItemKind;
  icon_key: string;
  topic: string;
  title: string;
  body_markdown: string;
  source_links: FeedSourceLink[];
  media?: Record<string, unknown>;
  action_label?: string;
  action_block_id?: string;
  provenance: Record<string, unknown>;
  score: number;
  feedback_state: 'none' | 'liked' | 'muted';
  snoozed_until?: string;
  discussed_chat_id?: string;
  created_at: string;
  expires_at?: string;
}

export interface FeedPreference {
  user_id: string;
  topic: string;
  weight: number;
  muted: boolean;
  updated_at: string;
}

export interface FeedDiscussResponse {
  conversation_id: string;
  injected_prompt: string;
  item: FeedItem;
}

export const FEED_FILTERS: ReadonlyArray<{ key: FeedFilterKey; label: string }> = [
  { key: 'para_voce', label: 'Para você' },
  { key: 'acoes', label: 'Ações' },
  { key: 'interesses', label: 'Interesses' },
  { key: 'sugestoes', label: 'Sugestões' },
];
