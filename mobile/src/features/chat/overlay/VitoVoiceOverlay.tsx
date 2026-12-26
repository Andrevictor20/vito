import React, { useEffect, useRef, useState, useCallback } from 'react';
import { NativeModules, Animated, Easing, DeviceEventEmitter, BackHandler, PermissionsAndroid, Platform } from 'react-native';
import { ThemeProvider } from '../../../context/ThemeContext';
import api from '../../../services/api';
import {
  ConversationState,
  OverlayActionCardData,
  calculateCompact5BarHeights,
  extractWhatsAppCardData,
  extractOverlayActionCard,
  splitReplyWordsForHighlight,
  cleanVoiceText,
  isGoodbyeUtterance,
} from './voiceOverlayHelpers';
import { undoOverlayEntitySafe, undoLatestVoiceAction, isUndoVoiceCommand, openMainAppForThread, playOverlayTtsReply, confirmOverlayWhatsApp, prefetchOverlayTts } from './voiceOverlayUndo';
import { LiveVoiceSession, startOverlayLiveSession } from './liveVoiceSession';
import { VoiceFullscreenView } from './VoiceFullscreenView';
import { VoiceCompactView } from './VoiceCompactView';
import type { UIBlockRecord } from '../components/blocks/BlockRenderer';
import { voiceLensBus } from '../../../services/voiceLensBus';
import type { ChatWhatsAppMessage } from '../../../types';
import type { ChatHistoryItem } from '../../../services/api/types';

const { VitoDuplexAudioModule, VitoAssistantModule } = NativeModules;

export interface VitoVoiceOverlayProps {
  triggerSource?: 'WAKE_WORD' | 'DEFAULT_ASSISTANT' | 'MANUAL';
  screenContext?: string;
  variant?: 'fullscreen' | 'compact';
  onClose?: () => void;
  onMessageExchange?: (userText: string, aiReply: string) => void;
  onSwitchToText?: () => void;
}

export function VitoVoiceOverlay({
  triggerSource = 'DEFAULT_ASSISTANT',
  screenContext: initialScreenContext,
  variant,
  onClose,
  onMessageExchange,
  onSwitchToText,
}: VitoVoiceOverlayProps) {
  const [state, setState] = useState<ConversationState>('LISTENING');
  const [transcript, setTranscript] = useState<string>('Conectando ao modo Live...');
  const [userTranscript, setUserTranscript] = useState<string>('');
  const [replyText, setReplyText] = useState<string>('');
  const [highlightedWordCount, setHighlightedWordCount] = useState<number>(0);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [durationSeconds, setDurationSeconds] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [screenContext, setScreenContext] = useState<string>(initialScreenContext || '');
  const [screenContextVisible, setScreenContextVisible] = useState<boolean>(Boolean(initialScreenContext));
  const [actionCard, setActionCard] = useState<OverlayActionCardData | null>(null);
  const [whatsappCard, setWhatsappCard] = useState<ChatWhatsAppMessage | null>(null);
  const [hasSources, setHasSources] = useState<boolean>(false);
  const [toolProgressLabel, setToolProgressLabel] = useState<string | undefined>(undefined);
  const [voiceUIBlocks, setVoiceUIBlocks] = useState<UIBlockRecord[]>([]);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState<boolean>(false);
  const [whatsAppSent, setWhatsAppSent] = useState<boolean>(false);
  const [preferredVoice, setPreferredVoice] = useState<string>('puck');
  const [barHeights5, setBarHeights5] = useState<number[]>([4, 8, 12, 8, 4]);

  const slideAnim = useRef(new Animated.Value(80)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const phaseRef = useRef<number>(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const audioLevelRef = useRef(audioLevel);
  audioLevelRef.current = audioLevel;
  const isClosingRef = useRef<boolean>(false);
  const liveSessionRef = useRef<LiveVoiceSession | null>(null);
  const useLiveModeRef = useRef<boolean>(false);
  const voiceSessionIdRef = useRef<string>(`voice-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`);
  const conversationHistoryRef = useRef<ChatHistoryItem[]>([]);
  const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null);
  const wordTimerRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const isCompact = variant === 'compact' || (!variant && triggerSource !== 'MANUAL');

  useEffect(() => {
    api.init().catch(() => {});
    api.getAISettings().then((s) => {
      if (s?.preferred_voice) {
        setPreferredVoice(s.preferred_voice);
      }
    }).catch(() => {});

    if (isCompact && VitoAssistantModule?.getOverlayLaunchParams) {
      VitoAssistantModule.getOverlayLaunchParams()
        .then((params: { screenContext?: string }) => {
          if (params?.screenContext) {
            setScreenContext(params.screenContext);
            setScreenContextVisible(true);
          }
        })
        .catch(() => {});
    }
  }, [isCompact]);

  const clearWordTimer = useCallback(() => {
    if (wordTimerRef.current) {
      clearInterval(wordTimerRef.current);
      wordTimerRef.current = null;
    }
  }, []);

  const startWordHighlightProgress = useCallback((text: string) => {
    clearWordTimer();
    const words = splitReplyWordsForHighlight(text);
    if (words.length === 0) {
      setHighlightedWordCount(0);
      return;
    }
    setHighlightedWordCount(1);
    let idx = 1;
    wordTimerRef.current = setInterval(() => {
      idx += 1;
      setHighlightedWordCount(idx);
      if (idx >= words.length) clearWordTimer();
    }, 135);
  }, [clearWordTimer]);

  const resetVoiceSession = useCallback(() => {
    isClosingRef.current = false;
    voiceSessionIdRef.current = `voice-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    conversationHistoryRef.current = [];
    if (abortControllerRef.current) { abortControllerRef.current.abort(); abortControllerRef.current = null; }
    VitoDuplexAudioModule?.stopSpeaking?.();
    setReplyText(''); setActionCard(null); setWhatsappCard(null); setHasSources(false); setUserTranscript(''); setToolProgressLabel(undefined); setVoiceUIBlocks([]);
    setTranscript('Pode falar…'); setState('LISTENING');
  }, []);

  const handleClose = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    clearWordTimer();
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    if (abortControllerRef.current) { abortControllerRef.current.abort(); abortControllerRef.current = null; }
    try {
      liveSessionRef.current?.close();
      liveSessionRef.current = null;
      VitoDuplexAudioModule?.stopSpeaking?.();
      VitoDuplexAudioModule?.stopRecording?.().catch(() => {});
      VitoDuplexAudioModule?.releaseDuplexAudio?.();
    } catch {}

    if (onClose) {
      onClose();
      return;
    }
    if (VitoAssistantModule?.closeOverlayActivity) {
      VitoAssistantModule.closeOverlayActivity()
        .then((closed: boolean) => { if (!closed) BackHandler.exitApp(); })
        .catch(() => BackHandler.exitApp());
    } else {
      BackHandler.exitApp();
    }
  }, [onClose, clearWordTimer]);

  const resetInactivityTimer = useCallback((nextState: ConversationState = 'LISTENING') => {
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    const timeoutMs = useLiveModeRef.current && !isCompact
      ? 60000
      : nextState === 'IDLE'
        ? 11000
        : 15000;
    inactivityTimerRef.current = setTimeout(() => {
      if (isClosingRef.current) return;
      if (isCompact && (stateRef.current === 'IDLE' || stateRef.current === 'LISTENING')) {
        VitoDuplexAudioModule?.stopRecording?.().catch(() => {});
        setState('MINI');
      } else if (!isCompact && stateRef.current === 'LISTENING') {
        handleClose();
      }
    }, timeoutMs);
  }, [isCompact, handleClose]);

  const playNeuralVoiceReply = useCallback(
    (textToSpeak: string, inlineAudioB64?: string) => playOverlayTtsReply(textToSpeak, preferredVoice, inlineAudioB64),
    [preferredVoice]
  );

  const handleAssistantTurnResult = useCallback(
    async (userText: string, rawReply: string, resPayload: any) => {
      const cleanReply = cleanVoiceText(rawReply || 'Pronto.');
      if (!resPayload?.tts_audio_b64 && VitoDuplexAudioModule?.playTtsAudio) setTranscript('Sintetizando voz...');
      const audioB64 = await prefetchOverlayTts(cleanReply, preferredVoice, resPayload?.tts_audio_b64);

      setUserTranscript(userText);
      setReplyText(cleanReply);
      setTranscript(cleanReply);
      onMessageExchange?.(userText || 'Áudio enviado', cleanReply);
      if (userText) conversationHistoryRef.current.push({ role: 'user', content: userText });
      conversationHistoryRef.current.push({ role: 'assistant', content: cleanReply });
      setWhatsappCard(extractWhatsAppCardData(resPayload));
      setActionCard(extractOverlayActionCard(resPayload));
      setHasSources(Boolean(resPayload?.sources?.length));

      setState('SPEAKING');
      startWordHighlightProgress(cleanReply);
      const isGoodbye = isGoodbyeUtterance(userText) || isGoodbyeUtterance(cleanReply);
      await playNeuralVoiceReply(cleanReply, audioB64);
      clearWordTimer();
      setHighlightedWordCount(splitReplyWordsForHighlight(cleanReply).length);
      if (isClosingRef.current) return;
      if (isGoodbye) { setTimeout(() => handleClose(), 900); return; }

      await new Promise((r) => setTimeout(r, 120));
      setState('LISTENING');
      setTranscript('Pode falar…');
      resetInactivityTimer('LISTENING');
      if (!isMutedRef.current && VitoDuplexAudioModule?.startRecording) {
        await VitoDuplexAudioModule.startRecording().catch(() => {});
      }
    },
    [preferredVoice, onMessageExchange, startWordHighlightProgress, playNeuralVoiceReply, clearWordTimer, handleClose, resetInactivityTimer]
  );

  const finishRecordingAndProcess = useCallback(async () => {
    if ((stateRef.current !== 'LISTENING' && stateRef.current !== 'IDLE') || isClosingRef.current || isMutedRef.current) {
      return;
    }
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    setState('THINKING');
    setTranscript('Pensando...');
    setReplyText('');
    setActionCard(null);
    setWhatsappCard(null);
    setHasSources(false);

    if (abortControllerRef.current) abortControllerRef.current.abort();
    const currentAbort = new AbortController();
    abortControllerRef.current = currentAbort;

    try {
      const wavPath = (await VitoDuplexAudioModule?.stopRecording?.()) || '';
      if (!wavPath || isClosingRef.current || currentAbort.signal.aborted) {
        if (!isClosingRef.current && !currentAbort.signal.aborted) {
          setState('LISTENING');
          resetInactivityTimer('LISTENING');
          VitoDuplexAudioModule?.startRecording?.().catch(() => {});
        }
        return;
      }

      const res = await api.assistantAudio(wavPath, 'audio.wav', {
        thread_id: voiceSessionIdRef.current,
        channel: 'voice',
        history: conversationHistoryRef.current,
        screen_context: screenContextVisible ? screenContext : undefined,
        voice: preferredVoice,
        include_tts: true,
        signal: currentAbort.signal,
      });

      if (isClosingRef.current || currentAbort.signal.aborted) return;

      const spokenUser = (res.transcript || '').trim();
      let spokenReply = (res.reply || res.message || 'Comando executado.').trim();
      if (isUndoVoiceCommand(spokenUser)) {
        const undone = await undoLatestVoiceAction();
        spokenReply = undone.message;
      }
      await handleAssistantTurnResult(spokenUser, spokenReply, res);
    } catch (err: any) {
      if (isClosingRef.current || currentAbort.signal.aborted) return;
      const errMsg = cleanVoiceText(err?.message || 'Não consegui processar o áudio agora. Pode repetir?');
      setReplyText(errMsg);
      setTranscript(errMsg);
      setState('SPEAKING');
      startWordHighlightProgress(errMsg);
      await playNeuralVoiceReply(errMsg);
      clearWordTimer();
      setHighlightedWordCount(splitReplyWordsForHighlight(errMsg).length);

      if (!isClosingRef.current && !currentAbort.signal.aborted) {
        await new Promise((r) => setTimeout(r, 120));
        setState('LISTENING');
        resetInactivityTimer('LISTENING');
        if (!isMutedRef.current) VitoDuplexAudioModule?.startRecording?.().catch(() => {});
      }
    }
  }, [screenContext, screenContextVisible, preferredVoice, handleAssistantTurnResult, startWordHighlightProgress, playNeuralVoiceReply, clearWordTimer, resetInactivityTimer]);

  const handleSelectSuggestion = useCallback(async (promptText: string) => {
    if (isClosingRef.current) return;
    if (useLiveModeRef.current && liveSessionRef.current) {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
        inactivityTimerRef.current = null;
      }
      setUserTranscript(promptText);
      setState('THINKING');
      setTranscript('Processando...');
      liveSessionRef.current.sendText(promptText);
      return;
    }
    VitoDuplexAudioModule?.stopRecording?.().catch(() => {});
    VitoDuplexAudioModule?.stopSpeaking?.();
    setUserTranscript(promptText);
    setState('THINKING');
    setTranscript(promptText);
    try {
      const res = await api.assistantChat(promptText, { history: conversationHistoryRef.current });
      await handleAssistantTurnResult(promptText, (res.reply || res.message || 'Pronto.').trim(), res);
    } catch (err: any) {
      const errMsg = err?.message || 'Não consegui responder agora.';
      setReplyText(errMsg);
      setTranscript(errMsg);
      setState('IDLE');
    }
  }, [handleAssistantTurnResult]);

  const handleTapOrb = useCallback(() => {
    const wasSpeaking = stateRef.current === 'SPEAKING';
    if (!wasSpeaking && stateRef.current !== 'IDLE' && stateRef.current !== 'MINI') return;
    if (wasSpeaking) {
      clearWordTimer();
      VitoDuplexAudioModule?.stopSpeaking?.();
      VitoDuplexAudioModule?.interruptLivePlayback?.();
      setTranscript('Ouvindo você...');
    }
    setState('LISTENING');
    setUserTranscript('');
    if (!useLiveModeRef.current && !isMutedRef.current) VitoDuplexAudioModule?.startRecording?.().catch(() => {});
    resetInactivityTimer('LISTENING');
  }, [clearWordTimer, resetInactivityTimer]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (useLiveModeRef.current && liveSessionRef.current) {
        liveSessionRef.current.setMuted(next);
        if (!next) setState('LISTENING');
        return next;
      }
      if (next) {
        VitoDuplexAudioModule?.stopRecording?.().catch(() => {});
        VitoDuplexAudioModule?.stopSpeaking?.();
      } else {
        setState('LISTENING');
        VitoDuplexAudioModule?.startRecording?.().catch(() => {});
      }
      return next;
    });
  }, []);

  const handleOpenInVito = useCallback(() => {
    openMainAppForThread(voiceSessionIdRef.current).then((opened) => { if (!opened) handleClose(); });
  }, [handleClose]);

  const handleUndoAction = useCallback(async () => {
    const { ok, message } = await undoOverlayEntitySafe(actionCard);
    if (ok) { setActionCard(null); setWhatsappCard(null); }
    setReplyText(message);
    setHighlightedWordCount(message.split(/\s+/).length);
  }, [actionCard]);

  const handleConfirmWhatsApp = useCallback(async () => {
    if (!whatsappCard || isSendingWhatsApp || whatsAppSent) return;
    setIsSendingWhatsApp(true);
    try {
      const outcome = await confirmOverlayWhatsApp(whatsappCard, voiceSessionIdRef.current);
      setWhatsAppSent(true);
      if (outcome === 'sent') setReplyText('Mensagem enviada com sucesso!');
      setTimeout(() => handleClose(), outcome === 'sent' ? 1600 : 1800);
    } catch {
      setIsSendingWhatsApp(false);
    }
  }, [whatsappCard, isSendingWhatsApp, whatsAppSent, handleClose]);

  const latestRef = useRef({ finishRecordingAndProcess, resetInactivityTimer, handleClose, onMessageExchange });
  latestRef.current = { finishRecordingAndProcess, resetInactivityTimer, handleClose, onMessageExchange };

  useEffect(() => {
    Animated.parallel([
      Animated.timing(slideAnim, { toValue: 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();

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
        onUserTranscript: (txt) => { setUserTranscript(txt); if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current); },
        onBotDelta: (acc) => { setReplyText(acc); setTranscript(acc); setHighlightedWordCount(splitReplyWordsForHighlight(acc).length); },
        onBotComplete: (uText, bText) => {
          setReplyText(bText); setTranscript(bText); setHighlightedWordCount(splitReplyWordsForHighlight(bText).length);
          latestRef.current.onMessageExchange?.(uText || 'Áudio enviado', bText);
          if (isGoodbyeUtterance(uText) || isGoodbyeUtterance(bText)) setTimeout(() => latestRef.current.handleClose(), 900);
        },
        onToolProgress: (label) => { setToolProgressLabel(label); },
        onTurnMetadata: (meta) => { setWhatsappCard(extractWhatsAppCardData(meta)); setActionCard(extractOverlayActionCard(meta)); setHasSources(Boolean(meta?.sources?.length)); setToolProgressLabel(undefined); if (Array.isArray(meta?.ui_blocks)) { setVoiceUIBlocks(meta.ui_blocks); } },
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
        latestRef.current.finishRecordingAndProcess();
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

  if (isCompact) {
    return (
      <VoiceCompactView
        state={state} transcript={transcript} userTranscript={userTranscript} replyText={replyText}
        highlightedWordCount={highlightedWordCount} barHeights5={barHeights5} isMuted={isMuted}
        screenContextLabel="Vendo esta tela" screenContextVisible={screenContextVisible && Boolean(screenContext)}
        actionCard={actionCard} slideAnim={slideAnim} fadeAnim={fadeAnim} onClose={handleClose}
        onToggleMute={handleToggleMute} onTapAvatar={handleTapOrb}
        onDismissScreenContext={() => setScreenContextVisible(false)} onSelectSuggestion={handleSelectSuggestion}
        onOpenInVito={handleOpenInVito} onUndoAction={handleUndoAction} onExpandFromMini={handleTapOrb}
        whatsappCard={whatsappCard} isSendingWhatsApp={isSendingWhatsApp} whatsAppSent={whatsAppSent}
        onConfirmWhatsApp={handleConfirmWhatsApp} hasSources={hasSources}
        toolProgressLabel={toolProgressLabel} uiBlocks={voiceUIBlocks}
        onUIBlockAction={(blockId, action) => {
          setVoiceUIBlocks((prev) => prev.map((b) => b.id === blockId ? { ...b, status: action === 'dismiss' ? 'dismissed' : 'completed', resolved_via: 'voice' } : b));
          void api.post(`/blocks/${encodeURIComponent(blockId)}/action`, { action, resolved_via: 'voice' }).catch(() => {});
        }}
      />
    );
  }

  return (
    <VoiceFullscreenView
      state={state} transcript={transcript} audioLevel={audioLevel}
      durationSeconds={durationSeconds} isMuted={isMuted} onToggleMute={handleToggleMute}
      onClose={handleClose} onSwitchToText={() => { handleClose(); onSwitchToText?.(); }}
      onTapOrb={handleTapOrb} whatsappCard={whatsappCard} isSendingWhatsApp={isSendingWhatsApp}
      whatsAppSent={whatsAppSent} onConfirmWhatsApp={handleConfirmWhatsApp}
      screenContext={screenContext} voice={preferredVoice.toLowerCase().includes('kore') ? 'kore' : 'puck'}
    />
  );
}

export function VitoVoiceOverlayRoot(props: VitoVoiceOverlayProps) {
  return <ThemeProvider><VitoVoiceOverlay {...props} /></ThemeProvider>;
}
