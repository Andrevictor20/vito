import { useCallback } from 'react';
import { NativeModules } from 'react-native';
import api from '../../../services/api';
import {
  ConversationState,
  OverlayActionCardData,
  cleanVoiceText,
  extractOverlayActionCard,
  extractWhatsAppCardData,
  isGoodbyeUtterance,
  splitReplyWordsForHighlight,
} from './voiceOverlayHelpers';
import {
  confirmOverlayWhatsApp,
  isUndoVoiceCommand,
  prefetchOverlayTts,
  undoLatestVoiceAction,
  undoOverlayEntitySafe,
} from './voiceOverlayUndo';
import type { LiveVoiceSession } from './liveVoiceSession';
import type { AssistantChatResponse, ChatWhatsAppMessage } from '../../../types';
import type { ChatHistoryItem } from '../../../services/api/types';

const { VitoDuplexAudioModule } = NativeModules;

export interface UseVoiceOverlayTurnActionsOptions {
  screenContext: string;
  screenContextVisible: boolean;
  preferredVoice: string;
  actionCard: OverlayActionCardData | null;
  whatsappCard: ChatWhatsAppMessage | null;
  isSendingWhatsApp: boolean;
  whatsAppSent: boolean;
  stateRef: React.MutableRefObject<ConversationState>;
  isMutedRef: React.MutableRefObject<boolean>;
  isClosingRef: React.MutableRefObject<boolean>;
  useLiveModeRef: React.MutableRefObject<boolean>;
  liveSessionRef: React.MutableRefObject<LiveVoiceSession | null>;
  voiceSessionIdRef: React.MutableRefObject<string>;
  conversationHistoryRef: React.MutableRefObject<ChatHistoryItem[]>;
  inactivityTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  abortControllerRef: React.MutableRefObject<AbortController | null>;
  setState: (state: ConversationState) => void;
  setTranscript: (text: string) => void;
  setUserTranscript: (text: string) => void;
  setReplyText: (text: string) => void;
  setHighlightedWordCount: (count: number) => void;
  setActionCard: (card: OverlayActionCardData | null) => void;
  setWhatsappCard: (card: ChatWhatsAppMessage | null) => void;
  setHasSources: (has: boolean) => void;
  setIsSendingWhatsApp: (sending: boolean) => void;
  setWhatsAppSent: (sent: boolean) => void;
  onMessageExchange?: (userText: string, aiReply: string) => void;
  startWordHighlightProgress: (text: string) => void;
  playNeuralVoiceReply: (textToSpeak: string, inlineAudioB64?: string) => Promise<boolean | void>;
  clearWordTimer: () => void;
  handleClose: () => void;
  resetInactivityTimer: (nextState?: ConversationState) => void;
}

export function useVoiceOverlayTurnActions({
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
}: UseVoiceOverlayTurnActionsOptions) {
  const handleAssistantTurnResult = useCallback(
    async (userText: string, rawReply: string, resPayload: AssistantChatResponse | Record<string, unknown>) => {
      const payload = resPayload as {
        tts_audio_b64?: string;
        sources?: unknown[];
      };
      const cleanReply = cleanVoiceText(rawReply || 'Pronto.');
      if (!payload?.tts_audio_b64 && VitoDuplexAudioModule?.playTtsAudio) setTranscript('Sintetizando voz...');
      const audioB64 = await prefetchOverlayTts(cleanReply, preferredVoice, payload?.tts_audio_b64);

      setUserTranscript(userText);
      setReplyText(cleanReply);
      setTranscript(cleanReply);
      onMessageExchange?.(userText || 'Áudio enviado', cleanReply);
      if (userText) conversationHistoryRef.current.push({ role: 'user', content: userText });
      conversationHistoryRef.current.push({ role: 'assistant', content: cleanReply });
      const assistantRes = 'reply' in resPayload && 'intent' in resPayload ? (resPayload as AssistantChatResponse) : undefined;
      setWhatsappCard(extractWhatsAppCardData(assistantRes));
      setActionCard(extractOverlayActionCard(assistantRes));
      setHasSources(Boolean(payload?.sources?.length));

      setState('SPEAKING');
      startWordHighlightProgress(cleanReply);
      const isGoodbye = isGoodbyeUtterance(userText) || isGoodbyeUtterance(cleanReply);
      await playNeuralVoiceReply(cleanReply, audioB64);
      clearWordTimer();
      setHighlightedWordCount(splitReplyWordsForHighlight(cleanReply).length);
      if (isClosingRef.current) return;
      if (isGoodbye) {
        setTimeout(() => handleClose(), 900);
        return;
      }

      await new Promise((r) => setTimeout(r, 120));
      setState('LISTENING');
      setTranscript('Pode falar…');
      resetInactivityTimer('LISTENING');
      if (!isMutedRef.current && VitoDuplexAudioModule?.startRecording) {
        await VitoDuplexAudioModule.startRecording().catch(() => {});
      }
    },
    [preferredVoice, onMessageExchange, conversationHistoryRef, isClosingRef, isMutedRef, setUserTranscript, setReplyText, setTranscript, setWhatsappCard, setActionCard, setHasSources, setState, setHighlightedWordCount, startWordHighlightProgress, playNeuralVoiceReply, clearWordTimer, handleClose, resetInactivityTimer]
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
    } catch (err: unknown) {
      if (isClosingRef.current || currentAbort.signal.aborted) return;
      const msg = err instanceof Error ? err.message : undefined;
      const errMsg = cleanVoiceText(msg || 'Não consegui processar o áudio agora. Pode repetir?');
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
  }, [screenContext, screenContextVisible, preferredVoice, stateRef, isClosingRef, isMutedRef, inactivityTimerRef, abortControllerRef, voiceSessionIdRef, conversationHistoryRef, setState, setTranscript, setReplyText, setActionCard, setWhatsappCard, setHasSources, setHighlightedWordCount, handleAssistantTurnResult, startWordHighlightProgress, playNeuralVoiceReply, clearWordTimer, resetInactivityTimer]);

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
    } catch (err: unknown) {
      const errMsg = (err instanceof Error ? err.message : undefined) || 'Não consegui responder agora.';
      setReplyText(errMsg);
      setTranscript(errMsg);
      setState('IDLE');
    }
  }, [isClosingRef, useLiveModeRef, liveSessionRef, inactivityTimerRef, conversationHistoryRef, setUserTranscript, setState, setTranscript, setReplyText, handleAssistantTurnResult]);

  const handleUndoAction = useCallback(async () => {
    const { ok, message } = await undoOverlayEntitySafe(actionCard);
    if (ok) {
      setActionCard(null);
      setWhatsappCard(null);
    }
    setReplyText(message);
    setHighlightedWordCount(message.split(/\s+/).length);
  }, [actionCard, setActionCard, setWhatsappCard, setReplyText, setHighlightedWordCount]);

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
  }, [whatsappCard, isSendingWhatsApp, whatsAppSent, voiceSessionIdRef, setIsSendingWhatsApp, setWhatsAppSent, setReplyText, handleClose]);

  return {
    finishRecordingAndProcess,
    handleSelectSuggestion,
    handleUndoAction,
    handleConfirmWhatsApp,
  };
}
