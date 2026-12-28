import { useCallback, useEffect, useRef } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import type { ChatMessage } from '../../../types';
import { api } from '../../../services/api';
import { buildAssistantMessage, handleAssistantSideEffects } from './chatMessageEffects';
import { createChatMessage } from './chatMessageHelpers';

export interface PendingBgTurn {
  threadId: string;
  baseMessages: ChatMessage[];
}

export interface UseBackgroundTurnRecoveryOptions {
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  saveMessages: (newMessages: ChatMessage[]) => void;
  onDataChanged?: () => void;
}

export function useBackgroundTurnRecovery({
  setMessages,
  saveMessages,
  onDataChanged,
}: UseBackgroundTurnRecoveryOptions) {
  const appStateRef = useRef<string>(AppState.currentState || 'active');
  const pendingBgTurnRef = useRef<PendingBgTurn | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearBgPoll = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const checkPendingBackgroundTurn = useCallback(async () => {
    const pending = pendingBgTurnRef.current;
    if (!pending) {
      clearBgPoll();
      return;
    }
    try {
      const st = await api.getAssistantTurnStatus(pending.threadId);
      if (!pendingBgTurnRef.current || pendingBgTurnRef.current.threadId !== pending.threadId) {
        return;
      }
      if (st.status === 'done' && st.response) {
        pendingBgTurnRef.current = null;
        clearBgPoll();
        const vitoMsg = buildAssistantMessage('vito', st.response, 'Instrução processada com sucesso.');
        const withVito = [...pending.baseMessages, vitoMsg];
        setMessages(withVito);
        saveMessages(withVito);
        handleAssistantSideEffects(st.response, onDataChanged);
      } else if (st.status === 'error') {
        pendingBgTurnRef.current = null;
        clearBgPoll();
        const errorMsg = createChatMessage('err', 'vito', st.error || 'Ocorreu uma instabilidade ao concluir a resposta.');
        const withError = [...pending.baseMessages, errorMsg];
        setMessages(withError);
        saveMessages(withError);
      } else if (st.status === 'idle') {
        pendingBgTurnRef.current = null;
        clearBgPoll();
      }
    } catch {
      // Rede ainda oscilando; tenta novamente no próximo ciclo/foreground.
    }
  }, [clearBgPoll, onDataChanged, saveMessages, setMessages]);

  const clearPendingTurn = useCallback(() => {
    clearBgPoll();
    pendingBgTurnRef.current = null;
  }, [clearBgPoll]);

  const markTurnAsBackground = useCallback(
    (threadId: string, baseMessages: ChatMessage[]) => {
      pendingBgTurnRef.current = { threadId, baseMessages };
      const bgMsg = createChatMessage(
        'vito-bg',
        'vito',
        'O Vito continua trabalhando em segundo plano. Você receberá uma notificação quando a resposta estiver pronta.',
      );
      const withBg = [...baseMessages, bgMsg];
      setMessages(withBg);
      saveMessages(withBg);
      if (appStateRef.current === 'active') {
        void checkPendingBackgroundTurn();
        pollTimerRef.current = setInterval(() => {
          if (appStateRef.current === 'active') {
            void checkPendingBackgroundTurn();
          }
        }, 3000);
      }
    },
    [checkPendingBackgroundTurn, saveMessages, setMessages],
  );

  useEffect(() => {
    const subApp = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (prevState !== 'active' && nextState === 'active' && pendingBgTurnRef.current) {
        void checkPendingBackgroundTurn();
        if (!pollTimerRef.current) {
          pollTimerRef.current = setInterval(() => {
            if (appStateRef.current === 'active') {
              void checkPendingBackgroundTurn();
            }
          }, 3000);
        }
      }
    });
    const subNotif = DeviceEventEmitter.addListener('vito:chat-turn-done', () => {
      void checkPendingBackgroundTurn();
    });
    return () => {
      clearBgPoll();
      subApp.remove();
      subNotif.remove();
    };
  }, [checkPendingBackgroundTurn, clearBgPoll]);

  return {
    appStateRef,
    clearPendingTurn,
    markTurnAsBackground,
  };
}
