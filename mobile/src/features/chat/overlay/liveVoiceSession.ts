import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import type { AssistantChatResponse } from '../../../types';
import api from '../../../services/api';
import { cleanVoiceText, ConversationState } from './voiceOverlayHelpers';

const { VitoDuplexAudioModule } = NativeModules;

export interface LiveVoiceServerEvent {
  type:
    | 'LIVE_READY'
    | 'TRANSCRIBE_READY'
    | 'STATE_CHANGED'
    | 'AUDIO'
    | 'USER_TRANSCRIPT'
    | 'BOT_TRANSCRIPT_DELTA'
    | 'BOT_TRANSCRIPT'
    | 'TURN_METADATA'
    | 'INTERRUPTED'
    | 'ERROR';
  text?: string;
  summary?: string;
  audio_b64?: string;
  mime?: string;
  sample_rate?: number;
  interim?: boolean;
  thread_id?: string;
}

export type LiveTurnMetadata = AssistantChatResponse & {
  sources?: unknown[];
  cards?: unknown[];
  suggested_actions?: unknown[];
  requires_confirmation?: boolean;
  pending_confirmation_id?: string;
  thread_id?: string;
};

export interface LiveVoiceCallbacks {
  onReady?: (threadId: string) => void;
  onStateChange: (state: ConversationState) => void;
  onUserTranscript: (text: string, interim: boolean) => void;
  onBotTranscriptDelta: (accumulatedText: string) => void;
  onBotTurnComplete: (userText: string, replyText: string, threadId?: string) => void;
  onTurnMetadata: (meta: LiveTurnMetadata) => void;
  onFallbackToCascade: (reason: string) => void;
}

export function buildVoiceWebSocketUrl(baseUrl: string, token?: string | null): string {
  const normalized = (baseUrl || '').replace(/\/+$/, '');
  const wsBase = normalized.startsWith('https://')
    ? normalized.replace(/^https:\/\//, 'wss://')
    : normalized.replace(/^http:\/\//, 'ws://');
  const baseEndpoint = `${wsBase}/api/v1/voice/stream`;
  if (Platform.OS === 'web' && token) {
    return `${baseEndpoint}?token=${encodeURIComponent(token)}`;
  }
  return baseEndpoint;
}

export class LiveVoiceSession {
  private ws: WebSocket | null = null;
  private chunkSub: { remove?: () => void } | null = null;
  private isClosed = false;
  private isReady = false;
  private isMuted = false;
  private lastUserText = '';
  private currentReplyBuf = '';

  constructor(
    private readonly params: {
      triggerSource: string;
      screenContext?: string;
      voice: string;
      threadId: string;
      mode?: 'live' | 'transcribe';
    },
    private readonly callbacks: LiveVoiceCallbacks,
  ) {}

  static isSupported(): boolean {
    return Boolean(VitoDuplexAudioModule?.startLiveStreaming && VitoDuplexAudioModule?.feedLiveAudioChunk);
  }

  async connect(): Promise<void> {
    if (!LiveVoiceSession.isSupported()) {
      this.callbacks.onFallbackToCascade('Módulo nativo de streaming não disponível');
      return;
    }
    if (!api.getToken()) {
      await api.init().catch(() => {});
    }
    const token = api.getToken();
    const url = buildVoiceWebSocketUrl(api.getBaseUrl(), token);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

    const wsOptions =
      Platform.OS !== 'web' && token
        ? ({ headers: { Authorization: `Bearer ${token}` } } as any)
        : undefined;
    const ws = wsOptions ? new (WebSocket as any)(url, undefined, wsOptions) : new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.isClosed) {
        ws.close();
        return;
      }
      ws.send(
        JSON.stringify({
          mode: this.params.mode || 'live',
          trigger_source: this.params.triggerSource,
          timezone: tz,
          screen_context: this.params.screenContext || '',
          thread_id: this.params.threadId,
          voice: this.params.voice,
          sample_rate: 16000,
        }),
      );
    };

    ws.onmessage = (event: MessageEvent) => {
      if (this.isClosed || typeof event.data !== 'string') return;
      let ev: LiveVoiceServerEvent;
      try {
        ev = JSON.parse(event.data);
      } catch {
        return;
      }
      this.handleServerEvent(ev);
    };

    ws.onerror = () => {
      if (this.isClosed) return;
      if (!this.isReady) {
        this.cleanupAudioAndListeners();
        this.callbacks.onFallbackToCascade('Falha ao conectar no stream Gemini Live');
      }
    };

    ws.onclose = () => {
      if (this.isClosed) return;
      if (!this.isReady) {
        this.cleanupAudioAndListeners();
        this.callbacks.onFallbackToCascade('Conexão Gemini Live encerrada antes de iniciar');
      }
    };
  }

  private handleServerEvent(ev: LiveVoiceServerEvent): void {
    switch (ev.type) {
      case 'LIVE_READY':
      case 'TRANSCRIBE_READY':
        this.isReady = true;
        this.callbacks.onReady?.(ev.thread_id || this.params.threadId);
        this.startNativeCapture();
        break;
      case 'STATE_CHANGED':
        if (ev.text === 'LISTENING' || ev.text === 'THINKING' || ev.text === 'SPEAKING') {
          this.callbacks.onStateChange(ev.text);
        }
        break;
      case 'USER_TRANSCRIPT':
        if (ev.text) {
          this.lastUserText = ev.text.trim();
          this.callbacks.onUserTranscript(this.lastUserText, Boolean(ev.interim));
        }
        break;
      case 'BOT_TRANSCRIPT_DELTA':
        if (ev.text) {
          this.currentReplyBuf += ev.text;
          this.callbacks.onBotTranscriptDelta(cleanVoiceText(this.currentReplyBuf));
        }
        break;
      case 'AUDIO':
        if (ev.audio_b64) {
          this.callbacks.onStateChange('SPEAKING');
          VitoDuplexAudioModule?.feedLiveAudioChunk?.(ev.audio_b64, ev.sample_rate || 24000);
        }
        break;
      case 'INTERRUPTED':
        this.currentReplyBuf = '';
        VitoDuplexAudioModule?.interruptLivePlayback?.();
        this.callbacks.onStateChange('LISTENING');
        break;
      case 'BOT_TRANSCRIPT': {
        const finalText = cleanVoiceText(ev.text || this.currentReplyBuf || 'Pronto.');
        this.currentReplyBuf = '';
        this.callbacks.onBotTurnComplete(this.lastUserText, finalText, ev.thread_id);
        this.lastUserText = '';
        break;
      }
      case 'TURN_METADATA':
        if (ev.summary) {
          try {
            const parsed = JSON.parse(ev.summary) as Partial<LiveTurnMetadata>;
            this.callbacks.onTurnMetadata({
              intent: parsed.intent || '',
              reply: parsed.reply || '',
              ...parsed,
            });
          } catch {}
        }
        break;
      case 'ERROR':
        if (!this.isReady) {
          this.cleanupAudioAndListeners();
          this.callbacks.onFallbackToCascade(ev.text || 'Erro no Gemini Live');
        }
        break;
    }
  }

  private startNativeCapture(): void {
    this.chunkSub?.remove?.();
    this.chunkSub = DeviceEventEmitter.addListener(
      'onLiveAudioChunk',
      (payload: { audio_b64?: string; sample_rate?: number }) => {
        if (this.isClosed || this.isMuted || !payload?.audio_b64) return;
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(
            JSON.stringify({
              type: 'AUDIO_CHUNK',
              audio_b64: payload.audio_b64,
              sample_rate: payload.sample_rate || 16000,
            }),
          );
        }
      },
    );
    if (!this.isMuted) {
      VitoDuplexAudioModule?.startLiveStreaming?.().catch(() => {
        this.callbacks.onFallbackToCascade('Falha ao iniciar captura PCM duplex');
      });
    }
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (!this.isReady) return;
    if (muted) {
      VitoDuplexAudioModule?.interruptLivePlayback?.();
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'AUDIO_END' }));
      }
    } else {
      VitoDuplexAudioModule?.startLiveStreaming?.().catch(() => {});
    }
  }

  sendText(text: string): void {
    if (!this.isReady || !text.trim()) return;
    this.lastUserText = text.trim();
    this.currentReplyBuf = '';
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'TEXT', text: text.trim() }));
    }
  }

  sendContextUpdate(screenContext: string): void {
    if (!this.isReady) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'CONTEXT_UPDATE', screen_context: screenContext || '' }));
    }
  }

  private cleanupAudioAndListeners(): void {
    this.chunkSub?.remove?.();
    this.chunkSub = null;
    try {
      VitoDuplexAudioModule?.stopLiveStreaming?.().catch(() => {});
    } catch {}
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.cleanupAudioAndListeners();
    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'STOP' }));
      }
      this.ws?.close();
    } catch {}
    this.ws = null;
  }
}

export interface LiveOverlayBindingHandlers {
  triggerSource: string;
  screenContext?: string;
  voice: string;
  threadId: string;
  onReady: (tid: string) => void;
  onStateChange: (next: ConversationState) => void;
  onUserTranscript: (txt: string) => void;
  onBotDelta: (txt: string) => void;
  onBotComplete: (userText: string, botText: string) => void;
  onTurnMetadata: (meta: LiveTurnMetadata) => void;
  onFallback: () => void;
}

export function startOverlayLiveSession(h: LiveOverlayBindingHandlers): LiveVoiceSession {
  const live = new LiveVoiceSession(
    {
      triggerSource: h.triggerSource,
      screenContext: h.screenContext,
      voice: h.voice,
      threadId: h.threadId,
    },
    {
      onReady: h.onReady,
      onStateChange: h.onStateChange,
      onUserTranscript: (txt) => h.onUserTranscript(txt),
      onBotTranscriptDelta: h.onBotDelta,
      onBotTurnComplete: (u, b) => h.onBotComplete(u, b),
      onTurnMetadata: h.onTurnMetadata,
      onFallbackToCascade: h.onFallback,
    },
  );
  live.connect().catch(() => h.onFallback());
  return live;
}

export function startChatDictationSession(
  onTranscript: (text: string, isFinal: boolean) => void,
  onDone: () => void,
): LiveVoiceSession | null {
  if (!LiveVoiceSession.isSupported()) return null;
  const session = new LiveVoiceSession(
    {
      triggerSource: 'CHAT_DICTATION',
      voice: 'Puck',
      threadId: `dictation-${Date.now()}`,
      mode: 'transcribe',
    },
    {
      onStateChange: () => {},
      onUserTranscript: (txt, interim) => {
        onTranscript(txt, !interim);
        if (!interim) {
          session.close();
          onDone();
        }
      },
      onBotTranscriptDelta: () => {},
      onBotTurnComplete: () => {},
      onTurnMetadata: () => {},
      onFallbackToCascade: () => onDone(),
    },
  );
  session.connect().catch(() => onDone());
  return session;
}
