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

export function resolveRecordedAudioMeta(
  audioUri: string,
  fallbackName?: string
): { mime: string; filename: string } {
  const lowerUri = (audioUri || '').toLowerCase();
  const lowerName = (fallbackName || '').toLowerCase();
  const combined = `${lowerName} ${lowerUri}`;

  if (lowerUri.startsWith('data:audio/webm') || combined.includes('.webm')) {
    return {
      mime: 'audio/webm',
      filename: lowerName.endsWith('.webm') && fallbackName ? fallbackName : 'audio.webm',
    };
  }
  if (lowerUri.startsWith('data:audio/wav') || combined.includes('.wav')) {
    return {
      mime: 'audio/wav',
      filename: lowerName.endsWith('.wav') && fallbackName ? fallbackName : 'audio.wav',
    };
  }
  if (lowerUri.startsWith('data:audio/mpeg') || combined.includes('.mp3')) {
    return {
      mime: 'audio/mpeg',
      filename: lowerName.endsWith('.mp3') && fallbackName ? fallbackName : 'audio.mp3',
    };
  }
  if (lowerUri.startsWith('data:audio/m4a') || combined.includes('.m4a')) {
    return {
      mime: 'audio/m4a',
      filename: lowerName.endsWith('.m4a') && fallbackName ? fallbackName : 'audio.m4a',
    };
  }
  return {
    mime: 'audio/m4a',
    filename: fallbackName || 'audio.m4a',
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Falha ao ler áudio gravado.'));
        }
      };
      reader.onerror = () => reject(new Error('Falha ao converter áudio gravado.'));
      reader.readAsDataURL(blob);
    });
  }
  return blob.arrayBuffer().then((buf) => {
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = typeof btoa === 'function' ? btoa(binary) : '';
    const mime = blob.type || 'audio/webm';
    return `data:${mime};base64,${base64}`;
  });
}

function stopMediaStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((t) => t.stop());
  } catch {
    // ignore
  }
}

/**
 * Grava áudio real no compositor (MediaRecorder na Web; SafeAudioRecorder no Android/iOS).
 */
export async function startComposerVoiceCapture(callbacks: {
  onUpdate: (u: LiveDictationUpdate) => void;
  onError?: (reason: string) => void;
  onAutoEnd?: (committedText: string) => void;
}): Promise<LiveDictationHandle | null> {
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (!nav?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      callbacks.onError?.('Seu navegador não suporta gravação de áudio nesta página.');
      return null;
    }

    let stream: MediaStream;
    try {
      stream = await nav.mediaDevices.getUserMedia({ audio: true });
    } catch {
      callbacks.onError?.('Permita o acesso ao microfone no navegador para gravar áudio.');
      return null;
    }

    const mimeType =
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        stopMediaStreamTracks(stream);
        callbacks.onError?.('Não foi possível iniciar o gravador de áudio no navegador.');
        return null;
      }
    }

    const chunks: BlobPart[] = [];
    let stopped = false;

    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    try {
      recorder.start(250);
    } catch {
      stopMediaStreamTracks(stream);
      callbacks.onError?.('Não foi possível iniciar a gravação de áudio no navegador.');
      return null;
    }

    return {
      mode: 'audio',
      stopAndCommit: async () => {
        if (stopped) return {};
        stopped = true;
        try {
          if (recorder.state !== 'inactive') {
            await new Promise<void>((resolve) => {
              recorder.onstop = () => resolve();
              try {
                recorder.requestData();
              } catch {
                // ignore
              }
              recorder.stop();
            });
          }
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size === 0) {
            return {};
          }
          const dataUrl = await blobToDataUrl(blob);
          return { audioUri: dataUrl };
        } finally {
          stopMediaStreamTracks(stream);
        }
      },
      cancel: async () => {
        stopped = true;
        try {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        } catch {
          // ignore
        } finally {
          stopMediaStreamTracks(stream);
        }
      },
    };
  }

  // Nativo: gravação real via SafeAudioRecorder (sem interceptar com LiveVoiceSession)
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

/**
 * Helper separado para ditado ao vivo em texto (Web Speech API / LiveVoiceSession).
 */
export async function startComposerTextDictation(callbacks: {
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
