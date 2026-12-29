import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import type { AssistantChatResponse } from '../../../types';
import api from '../../../services/api';
import { base64ByteLength, cleanVoiceText, computePlaybackDrainMs, ConversationState } from './voiceOverlayHelpers';
import type { UIBlockRecord } from '../components/blocks/BlockRenderer';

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
    | 'TOOL_PROGRESS'
    | 'INTERRUPTED'
    | 'ERROR';
  text?: string;
  summary?: string;
  audio_b64?: string;
  mime?: string;
  sample_rate?: number;
  interim?: boolean;
  thread_id?: string;
  ui_blocks?: UIBlockRecord[];
}

export type LiveTurnMetadata = AssistantChatResponse & {
  sources?: unknown[];
  cards?: unknown[];
  suggested_actions?: unknown[];
  requires_confirmation?: boolean;
  pending_confirmation_id?: string;
  thread_id?: string;
  ui_blocks?: UIBlockRecord[];
};

export interface LiveVoiceCallbacks {
  onReady?: (threadId: string) => void;
  onStateChange: (state: ConversationState) => void;
  onUserTranscript: (text: string, interim: boolean) => void;
  onBotTranscriptDelta: (accumulatedText: string) => void;
  onBotTurnComplete: (userText: string, replyText: string, threadId?: string) => void;
  onTurnMetadata: (meta: LiveTurnMetadata) => void;
  onToolProgress?: (label: string) => void;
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
  private hasFailed = false;
  private playbackEndAt = 0;
  private listeningTimer: ReturnType<typeof setTimeout> | null = null;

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

    ws.onerror = (err: unknown) => {
      if (this.isClosed) return;
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message || '')
          : '';
      console.warn('[LiveVoice] WebSocket error:', msg || 'sem detalhe');
      this.fail(msg ? `Falha no stream Live: ${msg}` : 'Falha na conexão com o stream Gemini Live');
    };

    ws.onclose = (ev: { code?: number; reason?: string } | undefined) => {
      if (this.isClosed) return;
      const detail = ev?.code ? ` (code=${ev.code}${ev.reason ? `, reason=${ev.reason}` : ''})` : '';
      console.warn(`[LiveVoice] WebSocket closed${detail}`);
      this.fail(`Conexão Gemini Live encerrada${detail}`);
    };
  }

  /** Encerra o modo Live (antes ou depois de pronto) e devolve o controle ao fluxo cascata. */
  private fail(reason: string): void {
    if (this.isClosed || this.hasFailed) return;
    this.hasFailed = true;
    console.warn('[LiveVoice] Fallback para modo cascata:', reason);
    this.clearListeningTimer();
    this.cleanupAudioAndListeners();
    try {
      this.ws?.close();
    } catch {}
    this.ws = null;
    this.callbacks.onFallbackToCascade(reason);
  }

  private clearListeningTimer(): void {
    if (this.listeningTimer) {
      clearTimeout(this.listeningTimer);
      this.listeningTimer = null;
    }
  }

  /**
   * O servidor envia turnComplete assim que termina de GERAR o áudio (mais rápido que tempo real).
   * Só voltamos para LISTENING quando a fila de reprodução local de fato esvaziar.
   */
  private emitListeningAfterDrain(): void {
    this.clearListeningTimer();
    const waitMs = this.playbackEndAt - Date.now();
    if (waitMs <= 80) {
      this.playbackEndAt = 0;
      this.callbacks.onStateChange('LISTENING');
      return;
    }
    this.listeningTimer = setTimeout(() => {
      this.listeningTimer = null;
      this.playbackEndAt = 0;
      if (!this.isClosed && !this.hasFailed) this.callbacks.onStateChange('LISTENING');
    }, waitMs);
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
        if (ev.text === 'LISTENING') {
          this.emitListeningAfterDrain();
        } else if (ev.text === 'THINKING' || ev.text === 'SPEAKING') {
          this.clearListeningTimer();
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
          this.clearListeningTimer();
          const rate = ev.sample_rate || 24000;
          const drainMs = computePlaybackDrainMs(base64ByteLength(ev.audio_b64), rate);
          this.playbackEndAt = Math.max(this.playbackEndAt, Date.now()) + drainMs;
          this.callbacks.onStateChange('SPEAKING');
          VitoDuplexAudioModule?.feedLiveAudioChunk?.(ev.audio_b64, rate);
        }
        break;
      case 'INTERRUPTED':
        this.currentReplyBuf = '';
        this.playbackEndAt = 0;
        this.clearListeningTimer();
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
      case 'TOOL_PROGRESS':
        if (ev.text) {
          this.callbacks.onToolProgress?.(ev.text);
        }
        break;
      case 'TURN_METADATA':
        if (ev.summary || ev.ui_blocks) {
          try {
            const parsed = ev.summary ? (JSON.parse(ev.summary) as Partial<LiveTurnMetadata>) : {};
            this.callbacks.onTurnMetadata({
              intent: parsed.intent || '',
              reply: parsed.reply || '',
              ...parsed,
              ui_blocks: ev.ui_blocks ?? parsed.ui_blocks,
            });
          } catch {}
        }
        break;
      case 'ERROR':
        this.fail(ev.text || 'Erro no Gemini Live');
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
        this.fail('Falha ao iniciar captura PCM duplex');
        try { this.ws?.close(); } catch {}
      });
    }
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (!this.isReady) return;
    if (muted) {
      VitoDuplexAudioModule?.interruptLivePlayback?.();
      try {
        VitoDuplexAudioModule?.stopLiveStreaming?.().catch(() => {});
      } catch {}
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
    this.clearListeningTimer();
    this.callbacks.onStateChange('THINKING');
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
    this.clearListeningTimer();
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
  onToolProgress?: (label: string) => void;
  onFallback: (reason?: string) => void;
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
      onToolProgress: h.onToolProgress,
      onFallbackToCascade: (reason) => h.onFallback(reason),
    },
  );
  live.connect().catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : 'erro desconhecido';
    h.onFallback(msg);
  });
  return live;
}

export function startChatDictationSession(
  onTranscript: (text: string, isFinal: boolean) => void,
  onDone: () => void,
  autoCloseOnFinal = true,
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
        if (!interim && autoCloseOnFinal) {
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
