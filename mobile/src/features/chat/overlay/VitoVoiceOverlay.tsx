import React, { useEffect, useRef, useState, useCallback } from 'react';
import { NativeModules, BackHandler } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { ThemeProvider } from '../../../context/ThemeContext';
import api from '../../../services/api';
import {
  ConversationState,
  OverlayActionCardData,
  splitReplyWordsForHighlight,
} from './voiceOverlayHelpers';
import { openMainAppForThread, playOverlayTtsReply } from './voiceOverlayUndo';
import { LiveVoiceSession } from './liveVoiceSession';
import { VoiceFullscreenView } from './VoiceFullscreenView';
import { VoiceCompactView } from './VoiceCompactView';
import { useVoiceOverlayLifecycle } from './useVoiceOverlayLifecycle';
import { useVoiceOverlayTurnActions } from './useVoiceOverlayTurnActions';
import type { UIBlockRecord } from '../components/blocks/BlockRenderer';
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

  const slideAnim = useSharedValue(80);
  const fadeAnim = useSharedValue(0);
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

  const {
    finishRecordingAndProcess,
    handleSelectSuggestion,
    handleUndoAction,
    handleConfirmWhatsApp,
  } = useVoiceOverlayTurnActions({
    screenContext,
    screenContextVisible,
    preferredVoice,
    actionCard,
    whatsappCard,
    isSendingWhatsApp,
    whatsAppSent,
    stateRef,
    isMutedRef,
    isClosingRef,
    useLiveModeRef,
    liveSessionRef,
    voiceSessionIdRef,
    conversationHistoryRef,
    inactivityTimerRef,
    abortControllerRef,
    setState,
    setTranscript,
    setUserTranscript,
    setReplyText,
    setHighlightedWordCount,
    setActionCard,
    setWhatsappCard,
    setHasSources,
    setIsSendingWhatsApp,
    setWhatsAppSent,
    onMessageExchange,
    startWordHighlightProgress,
    playNeuralVoiceReply,
    clearWordTimer,
    handleClose,
    resetInactivityTimer,
  });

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

  const latestRef = useRef({ finishRecordingAndProcess, resetInactivityTimer, handleClose, onMessageExchange });
  latestRef.current = { finishRecordingAndProcess, resetInactivityTimer, handleClose, onMessageExchange };

  useVoiceOverlayLifecycle({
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
  });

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
