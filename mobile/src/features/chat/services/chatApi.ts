import { Platform } from 'react-native';
import { ApiClient } from '../../../services/api/client';
import { fileUriToBase64 } from '../../../services/api/fileUtils';
import { getForegroundLocationIfRelevant } from '../../../services/locationService';
import { AssistantChatOptions } from '../../../services/api/types';
import {
  ChatStreamDelta,
  buildAssistantConfirmPayload,
  executeChatStreamFetch,
} from './chatStreamHelper';
import { recordTurnMetric } from './chatTelemetry';
import {
  AssistantChatResponse,
  ConversationSession,
  ChatMessage,
} from '../../../types';

export type { ChatStreamDelta };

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
    const tz = opts.timezone || this.getUserTimezone();
    const currentLocalTime = this.getCurrentLocalTimeISO();
    const lowerName = `${filename || ''} ${audioUri || ''}`.toLowerCase();
    const resolvedMime = lowerName.includes('.wav')
      ? 'audio/wav'
      : lowerName.includes('.mp3')
        ? 'audio/mpeg'
        : 'audio/m4a';
    const resolvedFilename =
      resolvedMime === 'audio/wav' && !filename.toLowerCase().endsWith('.wav')
        ? 'audio.wav'
        : filename || 'audio.m4a';

    if (!this.client.getToken()) {
      await this.client.init().catch(() => {});
    }

    try {
      const b64 = await fileUriToBase64(audioUri);
      if (b64 && b64.length > 0) {
        return await this.client.request<AssistantChatResponse>('/api/v1/assistant/audio', {
          method: 'POST',
          timeoutMs: 60000,
          signal: opts.signal,
          body: JSON.stringify({
            thread_id: opts.thread_id,
            channel: opts.channel || 'voice',
            audio_b64: b64,
            audio_mime: resolvedMime,
            filename: resolvedFilename,
            timezone: tz,
            current_local_time: currentLocalTime,
            history: opts.history,
            focus_mode: opts.focus_mode,
            screen_context: opts.screen_context,
            voice: opts.voice,
            include_tts: opts.include_tts ?? true,
          }),
        });
      }
    } catch (b64Err) {
      console.warn('[assistantAudio] Falha ao converter áudio para base64, tentando multipart:', b64Err);
    }

    const cleanUri =
      Platform.OS === 'android' && !audioUri.startsWith('file://') && !audioUri.startsWith('content://')
        ? `file://${audioUri}`
        : audioUri;

    const formData = new FormData();
    formData.append('audio', {
      uri: cleanUri,
      name: resolvedFilename,
      type: resolvedMime,
    } as unknown as Blob);
    if (opts.thread_id) {
      formData.append('thread_id', opts.thread_id);
    }
    formData.append('channel', opts.channel || 'voice');
    formData.append('timezone', tz);
    formData.append('current_local_time', currentLocalTime);
    formData.append('include_tts', String(opts.include_tts ?? true));
    if (opts.focus_mode) {
      formData.append('focus_mode', opts.focus_mode);
    }
    if (opts.screen_context) {
      formData.append('screen_context', opts.screen_context);
    }
    if (opts.voice) {
      formData.append('voice', opts.voice);
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    const token = this.client.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000);
    if (opts.signal) {
      if (opts.signal.aborted) {
        clearTimeout(timeoutId);
        controller.abort();
      } else {
        opts.signal.addEventListener('abort', () => {
          clearTimeout(timeoutId);
          controller.abort();
        });
      }
    }

    try {
      const res = await fetch(`${this.client.getBaseUrl()}/api/v1/assistant/audio`, {
        method: 'POST',
        headers,
        body: formData,
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Erro HTTP ${res.status}`);
      }

      return res.json();
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(`Tempo limite esgotado (60s) ao processar áudio no servidor (${this.client.getBaseUrl()}).`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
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
    const tz = timezone || this.getUserTimezone();
    const currentLocalTime = this.getCurrentLocalTimeISO();
    // Mime real do anexo: preserva tipo do arquivo ou imagem enviado.
    const resolvedMime =
      mimeType || (filename.toLowerCase().endsWith('.png') ? 'image/png' : kind === 'file' ? 'application/octet-stream' : 'image/jpeg');
    const isFile = kind === 'file' || !resolvedMime.startsWith('image/');
    // Análise multimodal leva dezenas de segundos; o túnel corta em ~100s.
    const visionTimeoutMs = 90000;

    try {
      const b64 = base64Override || (await fileUriToBase64(imageUri));
      if (b64 && b64.length > 0) {
        const payload = isFile
          ? {
              thread_id: threadId,
              prompt,
              timezone: tz,
              current_local_time: currentLocalTime,
              attachments: [{ filename, mime_type: resolvedMime, data_b64: b64 }],
            }
          : {
              thread_id: threadId,
              image_b64: b64,
              mime_type: resolvedMime,
              image_mime: resolvedMime,
              prompt,
              timezone: tz,
              current_local_time: currentLocalTime,
            };
        return await this.client.request<AssistantChatResponse>('/api/v1/assistant/vision', {
          method: 'POST',
          timeoutMs: visionTimeoutMs,
          body: JSON.stringify(payload),
        });
      }
    } catch (b64Err) {
      console.warn('[assistantVision] Falha ao converter anexo para base64, tentando multipart:', b64Err);
    }

    const cleanUri =
      Platform.OS === 'android' && !imageUri.startsWith('file://') && !imageUri.startsWith('content://')
        ? `file://${imageUri}`
        : imageUri;

    const formData = new FormData();
    formData.append(isFile ? 'file' : 'image', {
      uri: cleanUri,
      name: filename,
      type: resolvedMime,
    } as unknown as Blob);

    if (threadId) {
      formData.append('thread_id', threadId);
    }
    if (prompt) {
      formData.append('prompt', prompt);
    }
    formData.append('timezone', tz);
    formData.append('current_local_time', currentLocalTime);

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    const token = this.client.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), visionTimeoutMs);

    try {
      const res = await fetch(`${this.client.getBaseUrl()}/api/v1/assistant/vision`, {
        method: 'POST',
        headers,
        body: formData,
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Erro HTTP ${res.status}`);
      }

      return res.json();
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error(
          `Tempo limite esgotado (${Math.round(visionTimeoutMs / 1000)}s) ao processar imagem no servidor (${this.client.getBaseUrl()}).`
        );
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async getChatSessions(): Promise<ConversationSession[]> {
    const res = await this.client.request<any[]>('/api/v1/chat/sessions');
    return Array.isArray(res) ? res : [];
  }

  async getChatSessionWithMessages(id: string): Promise<{ session: ConversationSession; messages: ChatMessage[] } | null> {
    try {
      return await this.client.request<{ session: ConversationSession; messages: ChatMessage[] }>(`/api/v1/chat/sessions/${id}`);
    } catch {
      return null;
    }
  }

  async syncChatSession(session: ConversationSession, messages: ChatMessage[]): Promise<any> {
    try {
      return await this.client.request('/api/v1/chat/sync', {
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

  async deleteChatSession(id: string): Promise<void> {
    try {
      await this.client.request<void>(`/api/v1/chat/sessions/${id}`, {
        method: 'DELETE',
      });
    } catch {
      // Silencioso
    }
  }

  async sendMessageFeedback(
    messageId: string,
    rating: 'like' | 'dislike',
    content?: string
  ): Promise<void> {
    await this.client.request<{ status?: string }>('/api/v1/chat/messages/feedback', {
      method: 'POST',
      body: JSON.stringify({
        message_id: messageId,
        rating,
        content,
      }),
    });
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

  async listArtifacts(): Promise<SavedArtifactItem[]> {
    const res = await this.client.request<{ items?: SavedArtifactItem[] }>('/api/v1/artifacts', {
      method: 'GET',
    });
    return Array.isArray(res?.items) ? res.items : [];
  }

  async deleteArtifact(id: string): Promise<void> {
    await this.client.request<void>(`/api/v1/artifacts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }
}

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
