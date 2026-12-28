import { useCallback } from 'react';
import type { ChatMessage } from '../../../types';
import { api } from '../../../services/api';
import { buildAssistantMessage, handleAssistantSideEffects } from './chatMessageEffects';
import { formatHistoryForStream } from './chatStreamRunner';
import { createChatMessage, resolveMediaErrorText } from './chatMessageHelpers';

export interface UseChatMediaSendersOptions {
  messages: ChatMessage[];
  loading: boolean;
  activeSessionId: string;
  activeRef: React.MutableRefObject<string>;
  activeBotIdRef: React.MutableRefObject<string | undefined>;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  saveMessages: (newMessages: ChatMessage[]) => void;
  onDataChanged?: () => void;
}

export function useChatMediaSenders({
  messages,
  loading,
  activeSessionId,
  activeRef,
  activeBotIdRef,
  setMessages,
  setLoading,
  saveMessages,
  onDataChanged,
}: UseChatMediaSendersOptions) {
  const sendAudio = useCallback(
    async (audioUri: string, focusMode?: string) => {
      if (loading) return;
      const userMsg = createChatMessage('user-audio', 'user', 'Mensagem de voz enviada');
      const withUser = [...messages, userMsg];
      setMessages(withUser);
      saveMessages(withUser);
      setLoading(true);

      try {
        const res = await api.assistantAudio(audioUri, 'audio.m4a', {
          thread_id: activeRef.current || activeSessionId,
          bot_id: activeBotIdRef.current,
          channel: 'app_mobile',
          history: formatHistoryForStream(messages),
          focus_mode: focusMode,
          include_tts: false,
        });
        const transcriptText = res.transcript ? `"${res.transcript}"` : 'Voz processada';
        const updatedUserMsg: ChatMessage = { ...userMsg, text: transcriptText };
        const vitoMsg = buildAssistantMessage('vito-audio', res, 'Instrução de voz processada.');
        const withVito = [...messages, updatedUserMsg, vitoMsg];
        setMessages(withVito);
        saveMessages(withVito);
        handleAssistantSideEffects(res, onDataChanged);
      } catch (err: unknown) {
        console.warn('[useChat] falha no assistente:', err);
        const fallbackText = resolveMediaErrorText(
          err,
          'Não consegui entender o áudio agora. Pode tentar de novo ou digitar o pedido?',
          'O processamento do áudio demorou mais do que o esperado ou houve instabilidade de rede. Verifique sua conexão e tente novamente.',
        );
        const withError = [...withUser, createChatMessage('err-audio', 'vito', fallbackText)];
        setMessages(withError);
        saveMessages(withError);
      } finally {
        setLoading(false);
      }
    },
    [messages, loading, activeSessionId, activeRef, activeBotIdRef, onDataChanged, saveMessages, setLoading, setMessages],
  );

  const sendImage = useCallback(
    async (
      imageUri: string,
      prompt?: string,
      base64Override?: string,
      mimeType?: string,
      filename?: string,
      kind: 'image' | 'file' = 'image'
    ) => {
      if (loading) return;
      const isFile = kind === 'file';
      const userMsg = createChatMessage(
        isFile ? 'user-file' : 'user-img',
        'user',
        prompt?.trim() || (isFile ? `Arquivo enviado: ${filename || 'documento'}` : 'Imagem enviada para análise'),
        isFile ? undefined : { imageUri },
      );
      const withUser = [...messages, userMsg];
      setMessages(withUser);
      saveMessages(withUser);
      setLoading(true);

      try {
        const res = await api.assistantVision(
          imageUri,
          prompt,
          filename || (isFile ? 'documento' : 'image.jpg'),
          undefined,
          base64Override,
          mimeType,
          activeRef.current || activeSessionId,
          kind,
        );
        const vitoMsg = buildAssistantMessage(
          isFile ? 'vito-file' : 'vito-img',
          res,
          isFile ? 'Arquivo analisado com sucesso.' : 'Imagem analisada com sucesso.',
        );
        const withVito = [...withUser, vitoMsg];
        setMessages(withVito);
        saveMessages(withVito);
        handleAssistantSideEffects(res, onDataChanged);
      } catch (err: unknown) {
        console.warn('[useChat] falha no assistente:', err);
        const fallbackText = resolveMediaErrorText(
          err,
          'Não consegui analisar a imagem agora. Pode tentar de novo em instantes?',
          'O envio da imagem demorou mais do que o esperado ou houve instabilidade de rede. Verifique sua conexão e tente novamente.',
        );
        const withError = [...withUser, createChatMessage('err-img', 'vito', fallbackText)];
        setMessages(withError);
        saveMessages(withError);
      } finally {
        setLoading(false);
      }
    },
    [messages, loading, activeSessionId, activeRef, onDataChanged, saveMessages, setLoading, setMessages],
  );

  return { sendAudio, sendImage };
}
