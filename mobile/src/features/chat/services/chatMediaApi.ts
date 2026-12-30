import { Platform } from 'react-native';
import { ApiClient } from '../../../services/api/client';
import { fileUriToBase64 } from '../../../services/api/fileUtils';
import { AssistantChatOptions } from '../../../services/api/types';
import type { AssistantChatResponse } from '../../../types';

import { resolveRecordedAudioMeta } from './liveDictation';

function normalizeFileUri(uri: string): string {
  return Platform.OS === 'android' && !uri.startsWith('file://') && !uri.startsWith('content://')
    ? `file://${uri}`
    : uri;
}

export async function uploadAssistantAudio(
  client: ApiClient,
  audioUri: string,
  filename: string,
  opts: AssistantChatOptions,
  tz: string,
  currentLocalTime: string
): Promise<AssistantChatResponse> {
  const { mime: resolvedMime, filename: resolvedFilename } = resolveRecordedAudioMeta(
    audioUri,
    filename
  );

  if (!client.getToken()) {
    await client.init().catch(() => {});
  }

  try {
    const b64 = await fileUriToBase64(audioUri);
    if (b64 && b64.length > 0) {
      return await client.request<AssistantChatResponse>('/api/v1/assistant/audio', {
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

  const formData = new FormData();
  if (Platform.OS === 'web' && (audioUri.startsWith('data:') || audioUri.startsWith('blob:'))) {
    const audioBlob = await fetch(audioUri).then((r) => r.blob());
    formData.append('audio', audioBlob, resolvedFilename);
  } else {
    formData.append('audio', {
      uri: normalizeFileUri(audioUri),
      name: resolvedFilename,
      type: resolvedMime,
    } as unknown as Blob);
  }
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

  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = client.getToken();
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
    const res = await fetch(`${client.getBaseUrl()}/api/v1/assistant/audio`, {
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
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Tempo limite esgotado (60s) ao processar áudio no servidor (${client.getBaseUrl()}).`);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function uploadAssistantVision(
  client: ApiClient,
  imageUri: string,
  prompt: string | undefined,
  filename: string,
  tz: string,
  currentLocalTime: string,
  base64Override?: string,
  mimeType?: string,
  threadId?: string,
  kind: 'image' | 'file' = 'image'
): Promise<AssistantChatResponse> {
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
      return await client.request<AssistantChatResponse>('/api/v1/assistant/vision', {
        method: 'POST',
        timeoutMs: visionTimeoutMs,
        body: JSON.stringify(payload),
      });
    }
  } catch (b64Err) {
    console.warn('[assistantVision] Falha ao converter anexo para base64, tentando multipart:', b64Err);
  }

  const formData = new FormData();
  formData.append(isFile ? 'file' : 'image', {
    uri: normalizeFileUri(imageUri),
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

  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = client.getToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), visionTimeoutMs);

  try {
    const res = await fetch(`${client.getBaseUrl()}/api/v1/assistant/vision`, {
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
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        `Tempo limite esgotado (${Math.round(visionTimeoutMs / 1000)}s) ao processar imagem no servidor (${client.getBaseUrl()}).`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}
