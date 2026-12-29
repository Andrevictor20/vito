import { useEffect } from 'react';
import {
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import { cancelAnimation, Easing, withTiming, type SharedValue } from 'react-native-reanimated';
import api from '../../../services/api';
import { voiceLensBus } from '../../../services/voiceLensBus';
import {
  ConversationState,
  OverlayActionCardData,
  calculateCompact5BarHeights,
  extractOverlayActionCard,
  extractWhatsAppCardData,
  isGoodbyeUtterance,
  splitReplyWordsForHighlight,
} from './voiceOverlayHelpers';
import { LiveVoiceSession, startOverlayLiveSession } from './liveVoiceSession';
import type { UIBlockRecord } from '../components/blocks/BlockRenderer';
import type { ChatWhatsAppMessage } from '../../../types';

const { VitoDuplexAudioModule } = NativeModules;

export interface VoiceOverlayLatestRefs {
  finishRecordingAndProcess: () => Promise<void>;
  resetInactivityTimer: (nextState?: ConversationState) => void;
  handleClose: () => void;
  onMessageExchange?: (userText: string, aiReply: string) => void;
}

export interface UseVoiceOverlayLifecycleOptions {
  triggerSource: 'WAKE_WORD' | 'DEFAULT_ASSISTANT' | 'MANUAL';
  initialScreenContext?: string;
  slideAnim: SharedValue<number>;
  fadeAnim: SharedValue<number>;
  phaseRef: React.MutableRefObject<number>;
  stateRef: React.MutableRefObject<ConversationState>;
  isMutedRef: React.MutableRefObject<boolean>;
  audioLevelRef: React.MutableRefObject<number>;
  isClosingRef: React.MutableRefObject<boolean>;
  liveSessionRef: React.MutableRefObject<LiveVoiceSession | null>;
  useLiveModeRef: React.MutableRefObject<boolean>;
  voiceSessionIdRef: React.MutableRefObject<string>;
  inactivityTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  abortControllerRef: React.MutableRefObject<AbortController | null>;
  latestRef: React.MutableRefObject<VoiceOverlayLatestRefs>;
  setState: (state: ConversationState) => void;
  setTranscript: (text: string) => void;
  setUserTranscript: (text: string) => void;
  setReplyText: (text: string) => void;
  setHighlightedWordCount: (count: number) => void;
  setAudioLevel: (level: number) => void;
  setDurationSeconds: React.Dispatch<React.SetStateAction<number>>;
  setScreenContext: (ctx: string) => void;
  setScreenContextVisible: (visible: boolean) => void;
  setActionCard: (card: OverlayActionCardData | null) => void;
  setWhatsappCard: (card: ChatWhatsAppMessage | null) => void;
  setHasSources: (has: boolean) => void;
  setToolProgressLabel: (label: string | undefined) => void;
  setVoiceUIBlocks: (blocks: UIBlockRecord[]) => void;
  setBarHeights5: (heights: number[]) => void;
  clearWordTimer: () => void;
  resetVoiceSession: () => void;
}

export function useVoiceOverlayLifecycle({
  triggerSource,
  initialScreenContext,
  slideAnim,
  fadeAnim,
  phaseRef,
  stateRef,
  isMutedRef,
  audioLevelRef,
  isClosingRef,
  liveSessionRef,
  useLiveModeRef,
  voiceSessionIdRef,
  inactivityTimerRef,
  abortControllerRef,
  latestRef,
  setState,
  setTranscript,
  setUserTranscript,
  setReplyText,
  setHighlightedWordCount,
  setAudioLevel,
  setDurationSeconds,
  setScreenContext,
  setScreenContextVisible,
  setActionCard,
  setWhatsappCard,
  setHasSources,
  setToolProgressLabel,
  setVoiceUIBlocks,
  setBarHeights5,
  clearWordTimer,
  resetVoiceSession,
}: UseVoiceOverlayLifecycleOptions) {
  useEffect(() => {
    slideAnim.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) });
    fadeAnim.value = withTiming(1, { duration: 220 });

    let cancelled = false;
    const startLive = (voice: string) => {
      if (cancelled || isClosingRef.current) return;
      liveSessionRef.current = startOverlayLiveSession({
        triggerSource,
        screenContext: initialScreenContext,
        voice,
        threadId: voiceSessionIdRef.current,
        onReady: (tid) => {
          voiceSessionIdRef.current = tid;
          setTranscript('Ouvindo você...');
          latestRef.current.resetInactivityTimer('LISTENING');
        },
        onStateChange: (next) => {
          setState(next);
          if (next === 'THINKING' || next === 'SPEAKING') {
            if (inactivityTimerRef.current) {
              clearTimeout(inactivityTimerRef.current);
              inactivityTimerRef.current = null;
            }
          } else if (next === 'LISTENING') {
            latestRef.current.resetInactivityTimer('LISTENING');
          }
        },
        onUserTranscript: (txt) => {
          setUserTranscript(txt);
          if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
        },
        onBotDelta: (acc) => {
          setReplyText(acc);
          setTranscript(acc);
          setHighlightedWordCount(splitReplyWordsForHighlight(acc).length);
        },
        onBotComplete: (uText, bText) => {
          setReplyText(bText);
          setTranscript(bText);
          setHighlightedWordCount(splitReplyWordsForHighlight(bText).length);
          latestRef.current.onMessageExchange?.(uText || 'Áudio enviado', bText);
          if (isGoodbyeUtterance(uText) || isGoodbyeUtterance(bText)) {
            setTimeout(() => latestRef.current.handleClose(), 900);
          }
        },
        onToolProgress: (label) => {
          setToolProgressLabel(label);
        },
        onTurnMetadata: (meta) => {
          setWhatsappCard(extractWhatsAppCardData(meta));
          setActionCard(extractOverlayActionCard(meta));
          setHasSources(Boolean(meta?.sources?.length));
          setToolProgressLabel(undefined);
          if (Array.isArray(meta?.ui_blocks)) {
            setVoiceUIBlocks(meta.ui_blocks);
          }
        },
        onFallback: (reason) => {
          console.warn('[VitoVoiceOverlay] Modo Live indisponível, usando cascata:', reason || 'desconhecido');
          useLiveModeRef.current = false;
          liveSessionRef.current = null;
          setTranscript('Modo voz padrão ativo · Pode falar...');
          if (!isClosingRef.current && !isMutedRef.current) {
            VitoDuplexAudioModule?.startRecording?.().catch(() => {});
          }
        },
      });
    };

    const ensureMicPermissionAndStart = async () => {
      if (Platform.OS === 'android') {
        try {
          const already = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
          if (!already) {
            const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
            if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
              if (!cancelled) {
                setTranscript('Permissão de microfone necessária para conversar por voz.');
                setState('IDLE');
              }
              return;
            }
          }
        } catch {
          // Segue tentando caso módulo nativo trate a permissão
        }
      }
      if (cancelled || isClosingRef.current) return;

      if (LiveVoiceSession.isSupported()) {
        useLiveModeRef.current = true;
        api.init().catch(() => {})
          .then(() => api.getAISettings())
          .then((s) => s?.preferred_voice || 'Puck')
          .catch(() => 'Puck')
          .then(startLive);
      } else if (Platform.OS === 'web') {
        setState('IDLE');
        setTranscript('Conversa por voz em tempo real está disponível no aplicativo mobile. No navegador, toque em Texto e use o microfone do compositor para transcrição ao vivo.');
      } else {
        VitoDuplexAudioModule?.startRecording?.().catch(() => {});
      }
    };

    void ensureMicPermissionAndStart();
    latestRef.current.resetInactivityTimer('LISTENING');

    const durationInterval = setInterval(() => setDurationSeconds((d) => d + 1), 1000);
    const levelSub = DeviceEventEmitter.addListener('onAudioLevel', (event: { level?: number }) => {
      if (typeof event?.level === 'number') setAudioLevel(event.level);
    });
    const speechEndSub = DeviceEventEmitter.addListener('onSpeechEnd', () => {
      if (!useLiveModeRef.current && (stateRef.current === 'LISTENING' || stateRef.current === 'IDLE')) {
        void latestRef.current.finishRecordingAndProcess();
      }
    });
    const speechStartSub = DeviceEventEmitter.addListener('onSpeechStart', () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      // No modo Live quem decide interrupção é o servidor (evento INTERRUPTED). O pico local de RMS
      // pega o eco da própria fala do Vito e cortava a resposta, voltando a ouvir em loop.
      if (useLiveModeRef.current) return;
      if (stateRef.current === 'SPEAKING') {
        clearWordTimer();
        VitoDuplexAudioModule?.stopSpeaking?.();
        VitoDuplexAudioModule?.interruptLivePlayback?.();
      }
      if (stateRef.current !== 'LISTENING') setState('LISTENING');
    });
    const lensSub = voiceLensBus.subscribe((payload) => {
      if (!useLiveModeRef.current || !liveSessionRef.current) return;
      const ctxStr = `${payload.scope}${payload.isPrivacyHidden ? ' privacy=hidden' : ''}`;
      liveSessionRef.current.sendContextUpdate(ctxStr);
    });
    const newIntentSub = DeviceEventEmitter.addListener('onVitoOverlayNewIntent', (payload: { screenContext?: string }) => {
      if (useLiveModeRef.current && liveSessionRef.current) {
        if (payload?.screenContext !== undefined) {
          setScreenContext(payload.screenContext);
          setScreenContextVisible(Boolean(payload.screenContext));
          liveSessionRef.current.sendContextUpdate(payload.screenContext);
        }
        latestRef.current.resetInactivityTimer('LISTENING');
        return;
      }
      resetVoiceSession();
      if (payload?.screenContext !== undefined) {
        setScreenContext(payload.screenContext);
        setScreenContextVisible(Boolean(payload.screenContext));
      }
      if (!isMutedRef.current) VitoDuplexAudioModule?.startRecording?.().catch(() => {});
      latestRef.current.resetInactivityTimer('LISTENING');
    });
    const waveInterval = setInterval(() => {
      phaseRef.current += 0.14;
      setBarHeights5(calculateCompact5BarHeights(audioLevelRef.current, stateRef.current, isMutedRef.current, phaseRef.current));
    }, 50);

    return () => {
      cancelled = true;
      cancelAnimation(slideAnim);
      cancelAnimation(fadeAnim);
      clearInterval(durationInterval);
      clearInterval(waveInterval);
      clearWordTimer();
      levelSub.remove();
      speechEndSub.remove();
      speechStartSub.remove();
      lensSub();
      newIntentSub.remove();
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      liveSessionRef.current?.close();
      liveSessionRef.current = null;
      VitoDuplexAudioModule?.stopSpeaking?.();
      VitoDuplexAudioModule?.releaseDuplexAudio?.();
    };
    // Efeito de montagem única: callbacks mutáveis ficam em latestRef (evita reiniciar a sessão Live a cada render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
