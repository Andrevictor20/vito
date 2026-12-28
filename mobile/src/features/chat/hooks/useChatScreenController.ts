import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Keyboard, KeyboardEvent, Platform } from 'react-native';
import type { ChatMessage, TimeSlot } from '../../../types';
import { buildPromptWithConnectors } from '../utils/chatConnectorMention';
import type { ConnectorMentionItem } from '../utils/chatConnectorMention';
import type { ChatInputDockRef } from '../components/ChatInputDock';
import { LiveVoiceSession, startChatDictationSession } from '../overlay/liveVoiceSession';
import { SafeAudioRecorder } from '../services/audioRecorder';
import { pagerSwipeLockBus } from '../../../services/dataSync';
import { resolveKeyboardHeight } from '../../../utils/device/keyboardHeight';

export interface UseChatScreenControllerOptions {
  messagesLength: number;
  loading: boolean;
  thinkMore: boolean;
  pickedAttachment: {
    kind?: 'file' | 'image';
    uri: string;
    base64?: string | null;
    mime?: string | null;
    name?: string | null;
  } | null;
  selectedImageUri: string | null;
  selectedImageBase64: string | null;
  selectedImageMime: string | null;
  activeConnectors: ConnectorMentionItem[];
  clearActiveConnectors: () => void;
  clearAttachments: () => void;
  sendMessage: (text: string, focusMode?: string, botId?: string, effortOverride?: string) => Promise<void>;
  sendImage: (
    imageUri: string,
    prompt?: string,
    base64Override?: string,
    mimeType?: string,
    filename?: string,
    kind?: 'image' | 'file'
  ) => Promise<void>;
  sendAudio: (audioUri: string, focusMode?: string) => Promise<void>;
  onKeyboardStateChange?: (isOpen: boolean) => void;
  onLoadingStateChange?: (loading: boolean) => void;
  flatListRef: React.RefObject<FlatList | null>;
  inputRef: React.RefObject<ChatInputDockRef | null>;
}

export function useChatScreenController({
  messagesLength,
  loading,
  thinkMore,
  pickedAttachment,
  selectedImageUri,
  selectedImageBase64,
  selectedImageMime,
  activeConnectors,
  clearActiveConnectors,
  clearAttachments,
  sendMessage,
  sendImage,
  sendAudio,
  onKeyboardStateChange,
  onLoadingStateChange,
  flatListRef,
  inputRef,
}: UseChatScreenControllerOptions) {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [deckGestureActive, setDeckGestureActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  const keyboardOpenRef = useRef(false);
  const keyboardHeightRef = useRef(0);
  const dictationRef = useRef<LiveVoiceSession | null>(null);

  useEffect(() => {
    return pagerSwipeLockBus.subscribe((locked) => {
      setDeckGestureActive(locked);
    });
  }, []);

  useEffect(() => {
    onLoadingStateChange?.(loading);
  }, [loading, onLoadingStateChange]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: KeyboardEvent) => {
      const h = e?.endCoordinates?.height || 0;
      const resolved = resolveKeyboardHeight(
        keyboardHeightRef.current,
        keyboardOpenRef.current,
        h
      );
      if (resolved === null) return;
      keyboardHeightRef.current = resolved;
      keyboardOpenRef.current = true;
      setKeyboardHeight(resolved);
      setIsKeyboardOpen(true);
      onKeyboardStateChange?.(true);
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 60);
    };

    const onHide = () => {
      keyboardHeightRef.current = 0;
      keyboardOpenRef.current = false;
      setKeyboardHeight(0);
      setIsKeyboardOpen(false);
      onKeyboardStateChange?.(false);
    };

    const subShow = Keyboard.addListener(showEvent, onShow);
    const subHide = Keyboard.addListener(hideEvent, onHide);
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, [flatListRef, onKeyboardStateChange]);

  useEffect(() => {
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 120);
  }, [flatListRef, messagesLength, loading]);

  const activeFile = pickedAttachment?.kind === 'file' ? pickedAttachment : null;
  const activeImageUri = pickedAttachment?.kind === 'file' ? null : (pickedAttachment?.uri ?? selectedImageUri);
  const activeImageBase64 = pickedAttachment?.kind === 'file' ? null : (pickedAttachment?.base64 ?? selectedImageBase64);
  const activeImageMime = pickedAttachment?.kind === 'file' ? null : (pickedAttachment?.mime ?? selectedImageMime);

  const handleSend = (text: string) => {
    const hasAttachment = Boolean(activeImageUri || activeFile);
    if ((!text.trim() && !hasAttachment) || loading) return;

    const finalPrompt = buildPromptWithConnectors(text, activeConnectors);
    if (activeConnectors.length > 0) clearActiveConnectors();

    if (activeFile) {
      const target = activeFile;
      clearAttachments();
      void sendImage(
        target.uri,
        finalPrompt || undefined,
        target.base64 || undefined,
        target.mime || undefined,
        target.name || 'documento',
        'file'
      );
    } else if (activeImageUri) {
      const uri = activeImageUri;
      const b64 = activeImageBase64 || undefined;
      const mime = activeImageMime || undefined;
      clearAttachments();
      void sendImage(uri, finalPrompt || undefined, b64, mime, undefined, 'image');
    } else {
      void sendMessage(finalPrompt, undefined, undefined, thinkMore ? 'high' : undefined);
    }
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleQuickPrompt = (prompt: string) => {
    if (loading) return;
    void sendMessage(prompt);
  };

  const handleEditMessage = (text: string) => {
    inputRef.current?.setDraft(text);
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const handleSelectSlot = (slot: TimeSlot, msg: ChatMessage) => {
    if (loading) return;
    const title = msg.event?.title || msg.conflict?.conflicting_title;
    if (title) {
      void sendMessage(`Reagendar "${title}" para ${slot.label}`);
    } else {
      void sendMessage(`Reagendar compromisso para ${slot.label}`);
    }
  };

  const handleToggleRecording = async () => {
    if (dictationRef.current) {
      dictationRef.current.close();
      dictationRef.current = null;
      setIsRecording(false);
      return;
    }
    if (loading) return;
    if (!isRecording) {
      if (!SafeAudioRecorder.isAudioSupported()) {
        Alert.alert('Gravação de Áudio', 'O módulo de gravação de áudio nativo não está disponível neste ambiente.');
        return;
      }
      const granted = await SafeAudioRecorder.requestPermissions();
      if (!granted) {
        Alert.alert('Microfone Necessário', 'Por favor, conceda permissão de microfone para enviar mensagens de voz ao Vito.');
        return;
      }
      const started = await SafeAudioRecorder.startRecording();
      if (started) setIsRecording(true);
      else Alert.alert('Gravação', 'Não foi possível iniciar a gravação de áudio no momento.');
    } else {
      setIsRecording(false);
      const result = await SafeAudioRecorder.stopRecording();
      if (result?.uri) await sendAudio(result.uri);
    }
  };

  const handleLiveDictation = async () => {
    if (loading || isRecording) return;
    if (!(await SafeAudioRecorder.requestPermissions())) return;
    const started = startChatDictationSession(
      (txt, isFinal) => { if (isFinal) inputRef.current?.insertTranscript(txt); },
      () => { dictationRef.current = null; setIsRecording(false); },
    );
    if (started) {
      dictationRef.current = started;
      setIsRecording(true);
    }
  };

  const handleCancelRecording = async () => {
    if (!isRecording) return;
    setIsRecording(false);
    try {
      await SafeAudioRecorder.stopRecording();
    } catch {
      // ignore
    }
  };

  return {
    isKeyboardOpen,
    keyboardHeight,
    deckGestureActive,
    isRecording,
    activeFile,
    activeImageUri,
    handleSend,
    handleQuickPrompt,
    handleEditMessage,
    handleSelectSlot,
    handleToggleRecording,
    handleLiveDictation,
    handleCancelRecording,
  };
}
