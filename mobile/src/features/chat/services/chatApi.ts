import { ApiClient } from '../../../services/api/client';
import { getForegroundLocationIfRelevant } from '../../../services/locationService';
import { AssistantChatOptions } from '../../../services/api/types';
import {
  ChatStreamDelta,
  buildAssistantConfirmPayload,
  executeChatStreamFetch,
} from './chatStreamHelper';
import { recordTurnMetric } from './chatTelemetry';
import {
  uploadAssistantAudio,
  uploadAssistantVision,
} from './chatMediaApi';
import {
  SavedArtifactItem,
  fetchChatSessions,
  fetchChatSessionWithMessages,
  syncChatSessionRemote,
  deleteChatSessionRemote,
  sendChatMessageFeedback,
  fetchSavedArtifacts,
  deleteSavedArtifact,
} from './chatHistoryApi';
import {
  AssistantChatResponse,
  ConversationSession,
  ChatMessage,
} from '../../../types';

export type { ChatStreamDelta, SavedArtifactItem };

export class ChatApi {
  constructor(private client: ApiClient) {}

  getUserTimezone(): string {
    try {
      const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const offsetMinutes = new Date().getTimezoneOffset();
      if (!resolved || resolved === 'UTC' || resolved === 'Etc/UTC') {
        if (offsetMinutes === 180) return 'America/Sao_Paulo';
        if (offsetMinutes === 240) return 'America/Manaus';
        if (offsetMinutes === 120) return 'America/Noronha';
        if (offsetMinutes === 300) return 'America/Rio_Branco';
        return 'America/Sao_Paulo';
      }
      return resolved;
    } catch {
      return 'America/Sao_Paulo';
    }
  }

  getCurrentLocalTimeISO(): string {
    const now = new Date();
    const tzo = -now.getTimezoneOffset();
    const dif = tzo >= 0 ? '+' : '-';
    const pad = (num: number) => (num < 10 ? '0' : '') + num;
    return (
      now.getFullYear() +
      '-' +
      pad(now.getMonth() + 1) +
      '-' +
      pad(now.getDate()) +
      'T' +
      pad(now.getHours()) +
      ':' +
      pad(now.getMinutes()) +
      ':' +
      pad(now.getSeconds()) +
      dif +
      pad(Math.floor(Math.abs(tzo) / 60)) +
      ':' +
      pad(Math.abs(tzo) % 60)
    );
  }

  async assistantChat(
    prompt: string,
    options?: string | AssistantChatOptions
  ): Promise<AssistantChatResponse> {
    const opts: AssistantChatOptions =
      typeof options === 'string' ? { timezone: options } : options || {};
    const tz = opts.timezone || this.getUserTimezone();
    const currentLocalTime = this.getCurrentLocalTimeISO();
    const userLocation = await getForegroundLocationIfRelevant(prompt);
    return this.client.request<AssistantChatResponse>('/api/v1/assistant/chat', {
      method: 'POST',
      signal: opts.signal,
      body: JSON.stringify({
        thread_id: opts.thread_id,
        bot_id: opts.bot_id,
        channel: opts.channel || 'app_mobile',
        prompt,
        timezone: tz,
        current_local_time: currentLocalTime,
        history: opts.history,
        reset_history: opts.reset_history,
        focus_mode: opts.focus_mode,
        effort_override: opts.effort_override,
        user_location: userLocation,
      }),
    });
  }

  async assistantChatStream(
    prompt: string,
    options?: string | AssistantChatOptions,
    onDelta?: (delta: ChatStreamDelta) => void
  ): Promise<AssistantChatResponse> {
    const opts: AssistantChatOptions =
      typeof options === 'string' ? { timezone: options } : options || {};
    const tz = opts.timezone || this.getUserTimezone();
    const currentLocalTime = this.getCurrentLocalTimeISO();
    const userLocation = await getForegroundLocationIfRelevant(prompt);

    if (!this.client.getToken()) {
      await this.client.init().catch(() => {});
    }

    const token = this.client.getToken();
    if (!token) {
      recordTurnMetric({ authError: true });
      throw new Error('Sua sessão expirou. Entre novamente na sua conta para continuar.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${token}`,
    };

    const bodyPayload = JSON.stringify({
      thread_id: opts.thread_id, bot_id: opts.bot_id, channel: opts.channel || 'app_mobile', prompt,
      timezone: tz, current_local_time: currentLocalTime, history: opts.history,
      reset_history: opts.reset_history, focus_mode: opts.focus_mode, effort_override: opts.effort_override,
      user_location: userLocation,
    });

    return executeChatStreamFetch({
      url: `${this.client.getBaseUrl()}/api/v1/assistant/chat/stream`,
      headers,
      bodyPayload,
      externalSignal: opts.signal,
      timeoutMs: 90000,
      onDelta,
      fallbackChat: () => this.assistantChat(prompt, opts),
    });
  }

  async assistantConfirm(
    pendingId: string,
    options?: { reject?: boolean; reason?: string; threadId?: string; confirmInputs?: Record<string, unknown> }
  ): Promise<AssistantChatResponse> {
    return this.client.request<AssistantChatResponse>('/api/v1/assistant/confirm', {
      method: 'POST',
      body: JSON.stringify(buildAssistantConfirmPayload(pendingId, options)),
    });
  }

  async getAssistantTurnStatus(threadId: string): Promise<{
    status: 'idle' | 'running' | 'done' | 'error';
    thread_id: string;
    response?: AssistantChatResponse;
    error?: string;
    started_at?: number;
    finished_at?: number;
  }> {
    return this.client.request(
      `/api/v1/assistant/chat/status?thread_id=${encodeURIComponent(threadId)}`,
      { method: 'GET', timeoutMs: 10000 }
    );
  }

  async assistantAudio(
    audioUri: string,
    filename: string = 'audio.m4a',
    options?: string | AssistantChatOptions
  ): Promise<AssistantChatResponse> {
    const opts: AssistantChatOptions =
      typeof options === 'string' ? { timezone: options } : options || {};
    return uploadAssistantAudio(
      this.client,
      audioUri,
      filename,
      opts,
      opts.timezone || this.getUserTimezone(),
      this.getCurrentLocalTimeISO()
    );
  }

  async assistantVision(
    imageUri: string,
    prompt?: string,
    filename: string = 'image.jpg',
    timezone?: string,
    base64Override?: string,
    mimeType?: string,
    threadId?: string,
    kind: 'image' | 'file' = 'image'
  ): Promise<AssistantChatResponse> {
    return uploadAssistantVision(
      this.client,
      imageUri,
      prompt,
      filename,
      timezone || this.getUserTimezone(),
      this.getCurrentLocalTimeISO(),
      base64Override,
      mimeType,
      threadId,
      kind
    );
  }

  getChatSessions(): Promise<ConversationSession[]> {
    return fetchChatSessions(this.client);
  }

  getChatSessionWithMessages(id: string): Promise<{ session: ConversationSession; messages: ChatMessage[] } | null> {
    return fetchChatSessionWithMessages(this.client, id);
  }

  syncChatSession(session: ConversationSession, messages: ChatMessage[]): Promise<unknown> {
    return syncChatSessionRemote(this.client, session, messages);
  }

  deleteChatSession(id: string): Promise<void> {
    return deleteChatSessionRemote(this.client, id);
  }

  sendMessageFeedback(
    messageId: string,
    rating: 'like' | 'dislike',
    content?: string
  ): Promise<void> {
    return sendChatMessageFeedback(this.client, messageId, rating, content);
  }

  async voiceTTS(
    text: string,
    voice?: string
  ): Promise<{ audio_b64: string; mime: string; voice: string }> {
    return this.client.request<{ audio_b64: string; mime: string; voice: string }>(
      '/api/v1/voice/tts',
      {
        method: 'POST',
        timeoutMs: 60000,
        body: JSON.stringify({ text, voice }),
      }
    );
  }

  async voiceVoices(): Promise<{
    voices: Array<{ id: string; label: string; gender: string; tone: string; language: string }>;
  }> {
    return this.client.request('/api/v1/voice/voices', { method: 'GET' });
  }

  async voiceLiveToken(
    voice?: string
  ): Promise<{ token: string; model: string; voice: string; expire_time: string }> {
    return this.client.request('/api/v1/voice/live-token', {
      method: 'POST',
      body: JSON.stringify({ voice }),
    });
  }

  listArtifacts(): Promise<SavedArtifactItem[]> {
    return fetchSavedArtifacts(this.client);
  }

  deleteArtifact(id: string): Promise<void> {
    return deleteSavedArtifact(this.client, id);
  }
}
