import { ApiClient } from '../../../services/api/client';
import type { ConversationSession, ChatMessage } from '../../../types';

export interface SavedArtifactItem {
  id: string;
  thread_id?: string;
  share_token: string;
  title: string;
  kind: string;
  code: string;
  description?: string;
  version: number;
  public_url: string;
  created_at: string;
  updated_at: string;
}

export async function fetchChatSessions(client: ApiClient): Promise<ConversationSession[]> {
  const res = await client.request<ConversationSession[]>('/api/v1/chat/sessions');
  return Array.isArray(res) ? res : [];
}

export async function fetchChatSessionWithMessages(
  client: ApiClient,
  id: string
): Promise<{ session: ConversationSession; messages: ChatMessage[] } | null> {
  try {
    return await client.request<{ session: ConversationSession; messages: ChatMessage[] }>(
      `/api/v1/chat/sessions/${id}`
    );
  } catch {
    return null;
  }
}

export async function syncChatSessionRemote(
  client: ApiClient,
  session: ConversationSession,
  messages: ChatMessage[]
): Promise<unknown> {
  try {
    return await client.request('/api/v1/chat/sync', {
      method: 'POST',
      body: JSON.stringify({
        session: {
          id: session.id,
          title: session.title,
          preview: session.preview,
          created_at: session.timestamp,
          updated_at: new Date().toISOString(),
        },
        messages: messages.map((m) => ({
          id: m.id,
          session_id: session.id,
          sender: m.sender,
          text: m.text,
          timestamp: m.timestamp,
          image_uri: m.imageUri,
          action_performed: m.action_performed,
          cards: m.cards,
        })),
      }),
    });
  } catch {
    return null;
  }
}

export async function deleteChatSessionRemote(client: ApiClient, id: string): Promise<void> {
  try {
    await client.request<void>(`/api/v1/chat/sessions/${id}`, {
      method: 'DELETE',
    });
  } catch {
    // Silencioso
  }
}

export async function sendChatMessageFeedback(
  client: ApiClient,
  messageId: string,
  rating: 'like' | 'dislike',
  content?: string
): Promise<void> {
  await client.request<{ status?: string }>('/api/v1/chat/messages/feedback', {
    method: 'POST',
    body: JSON.stringify({
      message_id: messageId,
      rating,
      content,
    }),
  });
}

export async function fetchSavedArtifacts(client: ApiClient): Promise<SavedArtifactItem[]> {
  const res = await client.request<{ items?: SavedArtifactItem[] }>('/api/v1/artifacts', {
    method: 'GET',
  });
  return Array.isArray(res?.items) ? res.items : [];
}

export async function deleteSavedArtifact(client: ApiClient, id: string): Promise<void> {
  await client.request<void>(`/api/v1/artifacts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
