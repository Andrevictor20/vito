export interface ApiRequestOptions extends RequestInit {
  /** Timeout por chamada (ms); padrão 15s (60s em IA/integrações). */
  timeoutMs?: number;
  /** Marcador interno para evitar loop infinito de refresh em respostas 401. */
  _isRetry?: boolean;
}

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantChatOptions {
  thread_id?: string;
  bot_id?: string;
  channel?: string;
  timezone?: string;
  history?: ChatHistoryItem[];
  reset_history?: boolean;
  signal?: AbortSignal;
  focus_mode?: string;
  effort_override?: string;
  screen_context?: string;
  voice?: string;
  include_tts?: boolean;
}

