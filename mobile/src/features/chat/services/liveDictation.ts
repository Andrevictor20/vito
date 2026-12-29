import { Platform } from 'react-native';
import { LiveVoiceSession, startChatDictationSession } from '../overlay/liveVoiceSession';
import { SafeAudioRecorder } from './audioRecorder';

export interface LiveDictationUpdate {
  finalText: string;
  interimText: string;
}

export interface LiveDictationHandle {
  mode: 'dictation' | 'audio';
  stopAndCommit: () => Promise<{ committedText?: string; audioUri?: string }>;
  cancel: () => Promise<void>;
}

interface WebSpeechRecognitionResultItem {
  transcript?: string;
}

interface WebSpeechRecognitionResult {
  isFinal?: boolean;
  length: number;
  [index: number]: WebSpeechRecognitionResultItem | undefined;
}

interface WebSpeechRecognitionEvent {
  resultIndex?: number;
  results: {
    length: number;
    [index: number]: WebSpeechRecognitionResult | undefined;
  };
}

interface WebSpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: WebSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type WebSpeechRecognitionCtor = new () => WebSpeechRecognitionInstance;

function getWebSpeechRecognitionCtor(): WebSpeechRecognitionCtor | null {
  if (Platform.OS !== 'web' || typeof globalThis === 'undefined') return null;
  const win = globalThis as unknown as {
    SpeechRecognition?: WebSpeechRecognitionCtor;
    webkitSpeechRecognition?: WebSpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isLiveDictationSupported(): boolean {
  if (Platform.OS === 'web') return Boolean(getWebSpeechRecognitionCtor());
  return LiveVoiceSession.isSupported();
}

/**
 * Inicia ditado ao vivo no compositor (Web Speech API na Web; LiveVoiceSession no Android/iOS;
 * fallback para SafeAudioRecorder quando apenas gravação de arquivo estiver disponível).
 */
export async function startComposerVoiceCapture(callbacks: {
  onUpdate: (u: LiveDictationUpdate) => void;
  onError?: (reason: string) => void;
  onAutoEnd?: (committedText: string) => void;
}): Promise<LiveDictationHandle | null> {
  if (Platform.OS === 'web') {
    const Ctor = getWebSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.('Seu navegador não suporta ditado ao vivo nesta página.');
      return null;
    }

    let finalAcc = '';
    let interimAcc = '';
    let stoppedByUser = false;
    const recognition = new Ctor();
    recognition.lang = 'pt-BR';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let nextFinal = '';
      let nextInterim = '';
      const len = event.results?.length ?? 0;
      for (let i = 0; i < len; i += 1) {
        const res = event.results[i];
        const phrase = (res?.[0]?.transcript || '').trim();
        if (!phrase) continue;
        if (res?.isFinal) nextFinal = nextFinal ? `${nextFinal} ${phrase}` : phrase;
        else nextInterim = nextInterim ? `${nextInterim} ${phrase}` : phrase;
      }
      finalAcc = nextFinal;
      interimAcc = nextInterim;
      callbacks.onUpdate({ finalText: finalAcc, interimText: interimAcc });
    };

    recognition.onerror = (ev) => {
      if (stoppedByUser) return;
      const errCode = ev?.error || 'unknown';
      if (errCode === 'aborted') return;
      const msg =
        errCode === 'not-allowed' || errCode === 'service-not-allowed'
          ? 'Permita o acesso ao microfone no navegador para transcrever ao vivo.'
          : 'Não foi possível capturar áudio do microfone.';
      callbacks.onError?.(msg);
    };

    recognition.onend = () => {
      if (stoppedByUser) return;
      const full = [finalAcc, interimAcc].filter(Boolean).join(' ').trim();
      callbacks.onAutoEnd?.(full);
    };

    try {
      recognition.start();
    } catch {
      callbacks.onError?.('Não foi possível iniciar o reconhecimento de voz no navegador.');
      return null;
    }

    return {
      mode: 'dictation',
      stopAndCommit: async () => {
        stoppedByUser = true;
        try {
          recognition.stop();
        } catch {
          // ignore
        }
        return { committedText: [finalAcc, interimAcc].filter(Boolean).join(' ').trim() };
      },
      cancel: async () => {
        stoppedByUser = true;
        try {
          recognition.abort();
        } catch {
          // ignore
        }
      },
    };
  }

  // Nativo: prioriza streaming Live em modo transcribe para mostrar palavras em tempo real
  if (LiveVoiceSession.isSupported()) {
    const granted = await SafeAudioRecorder.requestPermissions().catch(() => true);
    if (!granted) {
      callbacks.onError?.('Permissão de microfone necessária para transcrever ao vivo.');
      return null;
    }
    let finalAcc = '';
    let interimAcc = '';
    let closedByUser = false;
    const session = startChatDictationSession(
      (txt, isFinal) => {
        const clean = txt.trim();
        if (!clean) return;
        if (isFinal) {
          finalAcc = finalAcc ? `${finalAcc} ${clean}` : clean;
          interimAcc = '';
        } else {
          interimAcc = clean;
        }
        callbacks.onUpdate({ finalText: finalAcc, interimText: interimAcc });
      },
      () => {
        if (closedByUser) return;
        callbacks.onAutoEnd?.([finalAcc, interimAcc].filter(Boolean).join(' ').trim());
      },
      false,
    );
    if (session) {
      return {
        mode: 'dictation',
        stopAndCommit: async () => {
          closedByUser = true;
          session.close();
          return { committedText: [finalAcc, interimAcc].filter(Boolean).join(' ').trim() };
        },
        cancel: async () => {
          closedByUser = true;
          session.close();
        },
      };
    }
  }

  // Fallback nativo via SafeAudioRecorder (Expo Go / sem módulo duplex)
  if (!SafeAudioRecorder.isAudioSupported()) {
    callbacks.onError?.('O módulo de gravação de áudio nativo não está disponível neste ambiente.');
    return null;
  }
  const granted = await SafeAudioRecorder.requestPermissions();
  if (!granted) {
    callbacks.onError?.('Por favor, conceda permissão de microfone para enviar mensagens de voz ao Vito.');
    return null;
  }
  const started = await SafeAudioRecorder.startRecording();
  if (!started) {
    callbacks.onError?.('Não foi possível iniciar a gravação de áudio no momento.');
    return null;
  }
  return {
    mode: 'audio',
    stopAndCommit: async () => {
      const result = await SafeAudioRecorder.stopRecording();
      return { audioUri: result?.uri };
    },
    cancel: async () => {
      try {
        await SafeAudioRecorder.stopRecording();
      } catch {
        // ignore
      }
    },
  };
}
