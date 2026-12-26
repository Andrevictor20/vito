import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  KeyboardEvent,
  Modal,
  Platform,
  Text,
  View,
} from 'react-native';
import { ScrollToBottomFab } from '../components/ScrollToBottomFab';
import { ChatAttachmentSheet } from '../components/ChatAttachmentSheet';
import { buildPromptWithConnectors } from '../utils/chatConnectorMention';
import { useChatAttachmentsAndConnectors } from '../hooks/useChatAttachmentsAndConnectors';
import { ChatEmptyWelcome } from '../components/ChatEmptyWelcome';
import { ChatHistoryDrawer } from '../components/ChatHistoryDrawer';
import { ArtifactsLibraryModal } from '../components/ArtifactsLibraryModal';
import { CollaborationsModal } from '../../collaborations/components/CollaborationsModal';
import { ChatInputDock, ChatInputDockRef } from '../components/ChatInputDock';
import {
  ChatMascotAndActionsOverlays,
  useChatPendingActionsState,
} from '../components/ChatMascotAndActionsOverlays';
import { ChatMessageBubble } from '../components/ChatMessageBubble';
import { ThinkingProcessAccordion } from '../components/ThinkingProcessAccordion';
import { ModelPickerSheet } from '../../profile/components/ai/ModelPickerSheet';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { useChat } from '../hooks/useChat';
import { useChatAudioPlayback } from '../hooks/useChatAudioPlayback';
import { useChatImagePicker } from '../hooks/useChatImagePicker';
import { useChatModelSelection } from '../hooks/useChatModelSelection';
import { useHomeAttention } from '../hooks/useHomeAttention';
import { navigateToAiProviders, navigateToIntegrations } from '../../../navigation/navigationRef';
import { VitoVoiceOverlay } from '../overlay/VitoVoiceOverlay';
import { LiveVoiceSession, startChatDictationSession } from '../overlay/liveVoiceSession';
import { SafeAudioRecorder } from '../services/audioRecorder';
import { pagerSwipeLockBus } from '../../../services/dataSync';
import type { ChatMessage, TimeSlot } from '../../../types';
import { pickWelcomeGreeting } from '../utils/chatGreetings';
import { resolveKeyboardHeight } from '../../../utils/device/keyboardHeight';
import { useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { getDeviceTierProfile } from '../../../utils/device/deviceTier';
import { styles } from './ChatScreen.styles';

let ImagePickerModule: typeof import('expo-image-picker') | null = null;
try {
  ImagePickerModule = require('expo-image-picker');
} catch {
  ImagePickerModule = null;
}

export interface ChatScreenProps {
  onDataChanged?: () => void;
  onKeyboardStateChange?: (isOpen: boolean) => void;
  onLoadingStateChange?: (loading: boolean) => void;
}

export interface ChatScreenRef {
  openHistory: () => void;
  startNewChat: () => void;
  submitExternalPrompt: (text: string, botId?: string) => void;
  askAssistantQuestion: (question: string, focusMode?: string, botId?: string) => void;
  openCollaborations: () => void;
}

export const ChatScreen = forwardRef<ChatScreenRef, ChatScreenProps>(
  ({ onDataChanged, onKeyboardStateChange, onLoadingStateChange }, ref) => {
    const { user } = useAuth();
    const { colors } = useTheme();
    const layout = useResponsiveLayout();
    const deviceTier = React.useMemo(() => getDeviceTierProfile(), []);
    const firstName = user?.name ? user.name.split(' ')[0] : 'Usuário';
    const {
      messages,
      loading,
      streamingSteps,
      sessions,
      activeSessionId,
      setRoutineContext,
      sendMessage,
      appendUserMessage,
      appendAssistantMessage,
      editAndResendMessage,
      stopGeneration,
      resolveConfirmation,
      sendAudio,
      sendImage,
      startNewConversation,
      switchConversation,
      deleteConversation,
      togglePinConversation,
    } = useChat(onDataChanged, user?.id);

    const chatModel = useChatModelSelection(activeSessionId, sessions);
    const {
      selectedImageUri,
      selectedImageBase64,
      selectedImageMime,
      clearSelectedImage,
    } = useChatImagePicker(loading);

    const {
      pickedAttachment,
      connectors,
      activeConnectors,
      clearAttachments,
      addActiveConnector,
      removeActiveConnector,
      clearActiveConnectors,
      handleAttachmentOption,
    } = useChatAttachmentsAndConnectors(loading, ImagePickerModule, clearSelectedImage);
    const [attachSheetVisible, setAttachSheetVisible] = useState(false);
    const [historyVisible, setHistoryVisible] = useState(false);
    const [artifactsModalVisible, setArtifactsModalVisible] = useState(false);
    const [mascotStudioVisible, setMascotStudioVisible] = useState(false);
    const [thinkMore, setThinkMore] = useState(false);
    const [actionsSheetVisible, setActionsSheetVisible] = useState(false);
    const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
    const pendingActionsState = useChatPendingActionsState(user?.id);
    const homeAttention = useHomeAttention(user?.id);
    const [isRecording, setIsRecording] = useState(false);
    const [isVoiceModeActive, setIsVoiceModeActive] = useState(false);
    const [keyboardHeight, setKeyboardHeight] = useState(0);
    const [deckGestureActive, setDeckGestureActive] = useState(false);
    const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
    const { playingMessageId, togglePlayAudio } = useChatAudioPlayback();

    useEffect(() => {
      return pagerSwipeLockBus.subscribe((locked) => {
        setDeckGestureActive(locked);
      });
    }, []);

    const flatListRef = useRef<FlatList>(null);
    const inputRef = useRef<ChatInputDockRef>(null);
    const keyboardOpenRef = useRef(false);
    const keyboardHeightRef = useRef(0);

    const welcomeGreeting = React.useMemo(
      () => pickWelcomeGreeting(firstName, new Date().getHours()),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      []
    );

    useImperativeHandle(
      ref,
      () => ({
        openHistory: () => setHistoryVisible(true),
        openCollaborations: () => setArtifactsModalVisible(true),
        startNewChat: () => {
          inputRef.current?.clear();
          clearAttachments();
          startNewConversation();
        },
        submitExternalPrompt: (text: string, botId?: string) => {
          if (text.trim()) {
            if (botId) {
              startNewConversation();
              setRoutineContext(botId);
            }
            void sendMessage(text.trim(), undefined, botId);
          }
        },
        askAssistantQuestion: (question: string, _focusMode?: string, botId?: string) => {
          const trimmed = question.trim();
          if (!trimmed) return;
          if (botId) {
            startNewConversation();
            setRoutineContext(botId);
          }
          appendAssistantMessage(trimmed);
          setTimeout(() => {
            inputRef.current?.focus?.();
          }, 150);
        },
      }),
      [startNewConversation, sendMessage, setRoutineContext, appendAssistantMessage]
    );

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
    }, [onKeyboardStateChange]);

    useEffect(() => {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 120);
    }, [messages.length, loading]);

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

    const dictationRef = useRef<LiveVoiceSession | null>(null);
    const handleToggleRecording = async () => {
      if (dictationRef.current) { dictationRef.current.close(); dictationRef.current = null; setIsRecording(false); return; }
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
      if (started) { dictationRef.current = started; setIsRecording(true); }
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

    return (
      <KeyboardAvoidingView
        style={[
          styles.container,
          {
            backgroundColor: 'transparent',
            paddingBottom: Platform.OS === 'android' ? keyboardHeight : 0,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 44 : 0}
      >
        <FlatList
          ref={flatListRef}
          style={styles.flatList}
          data={messages}
          scrollEnabled={!deckGestureActive}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <ChatMessageBubble
              message={item}
              onSelectSlot={handleSelectSlot}
              onEditMessage={handleEditMessage}
              onSaveEdit={(messageId, newText) => editAndResendMessage(messageId, newText)}
              onConfirmAction={handleQuickPrompt}
              onResolveConfirmation={resolveConfirmation}
              onPlayAudio={() => void togglePlayAudio(item.id, item.text)}
              isPlayingAudio={playingMessageId === item.id}
              disabled={loading}
            />
          )}
          contentContainerStyle={[
            styles.messagesList,
            messages.length === 0 && styles.emptyMessagesList,
            {
              width: '100%',
              maxWidth: layout.contentMaxWidth,
              alignSelf: 'center',
              paddingHorizontal: layout.gutter,
              paddingBottom: isKeyboardOpen ? 28 : 12,
            },
          ]}
          removeClippedSubviews={Platform.OS === 'android'}
          initialNumToRender={deviceTier.listInitialNumToRender}
          maxToRenderPerBatch={deviceTier.listMaxToRenderPerBatch}
          windowSize={deviceTier.listWindowSize}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={32}
          onScroll={(e) => {
            const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
            const nearBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 96;
            if (nearBottom === showScrollBottomBtn) {
              setShowScrollBottomBtn(!nearBottom && messages.length > 0);
            }
          }}
          ListEmptyComponent={
            <ChatEmptyWelcome
              userName={firstName}
              welcomeGreeting={welcomeGreeting}
              loading={loading}
              onSelectIdea={handleQuickPrompt}
              onOpenMascotStudio={() => setMascotStudioVisible(true)}
              pendingActionsCount={pendingActionsState.totalPendingCount}
              onOpenPendingActions={() => setActionsSheetVisible(true)}
              attentionPulseText={homeAttention.pulseText}
              attentionBlocks={homeAttention.cards}
              attentionUpdatedAgo={homeAttention.updatedAgoLabel}
              onAttentionBlockAction={(id, action) => {
                void homeAttention.handleBlockAction(id, action);
              }}
            />
          }
          ListFooterComponent={
            loading && !messages[messages.length - 1]?.id.startsWith('vito-stream-') ? (
              <ThinkingProcessAccordion steps={streamingSteps} isStreaming={true} />
            ) : null
          }
        />

        <ScrollToBottomFab
          visible={showScrollBottomBtn}
          bottomOffset={isKeyboardOpen ? 104 : 176}
          onPress={() => {
            flatListRef.current?.scrollToEnd({ animated: true });
            setShowScrollBottomBtn(false);
          }}
        />

        <View
          style={[
            styles.dockContainer,
            {
              paddingBottom: isKeyboardOpen
                ? 28
                : Platform.OS === 'ios'
                  ? 96
                  : 98,
            },
          ]}
        >
          <ChatInputDock
            ref={inputRef}
            onSend={handleSend}
            loading={loading}
            onStop={stopGeneration}
            isRecording={isRecording}
            onPressMic={handleToggleRecording}
            onLongPressMic={handleLiveDictation}
            onPressLiveVoice={() => setIsVoiceModeActive(true)}
            onCancelRecording={handleCancelRecording}
            onPressAttach={() => setAttachSheetVisible(true)}
            selectedImageUri={activeImageUri}
            onClearImage={clearAttachments}
            selectedFile={activeFile ? { name: activeFile.name || 'documento', mime: activeFile.mime } : null}
            onClearFile={clearAttachments}
            connectors={connectors}
            activeConnectors={activeConnectors}
            onAddConnector={addActiveConnector}
            onRemoveConnector={removeActiveConnector}
            onManageIntegrations={navigateToIntegrations}
            modelLabel={chatModel.pillLabel}
            modelDotColor={chatModel.pillDotColor}
            onPressModel={() => chatModel.setPickerVisible(true)}
            thinkMore={thinkMore}
            onToggleThinkMore={() => setThinkMore((prev) => !prev)}
          />
        </View>

        {!!chatModel.toastMessage && (
          <View style={[styles.modelToast, { backgroundColor: colors.ink }]}>
            <Text style={[styles.modelToastText, { color: colors.bg }]}>
              {chatModel.toastMessage}
            </Text>
          </View>
        )}

        <ChatAttachmentSheet
          visible={attachSheetVisible}
          onClose={() => setAttachSheetVisible(false)}
          onSelectOption={(opt) => void handleAttachmentOption(opt)}
          connectors={connectors}
          onSelectConnector={(c) => {
            addActiveConnector(c);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
        />

        <ChatHistoryDrawer
          visible={historyVisible}
          onClose={() => setHistoryVisible(false)}
          onNewChat={startNewConversation}
          conversations={sessions}
          onSelectConversation={switchConversation}
          onDeleteConversation={deleteConversation}
          onTogglePin={togglePinConversation}
          onOpenArtifacts={() => setArtifactsModalVisible(true)}
        />

        <CollaborationsModal
          visible={artifactsModalVisible}
          onClose={() => setArtifactsModalVisible(false)}
        />

        <ModelPickerSheet
          visible={chatModel.pickerVisible}
          onClose={() => chatModel.setPickerVisible(false)}
          scopeLabel="Esta conversa"
          allowInherit={true}
          selectedModel={chatModel.threadModel}
          inheritedModel={chatModel.defaultModel}
          selectedEffort={chatModel.threadEffort}
          groups={chatModel.modelGroups}
          onSelectModel={chatModel.selectThreadModel}
          onSelectEffort={chatModel.selectThreadEffort}
          onManageProviders={navigateToAiProviders}
        />

        <ChatMascotAndActionsOverlays
          mascotStudioVisible={mascotStudioVisible}
          onCloseMascotStudio={() => setMascotStudioVisible(false)}
          actionsSheetVisible={actionsSheetVisible}
          onCloseActionsSheet={() => setActionsSheetVisible(false)}
          state={pendingActionsState}
          onResolveWithVito={handleQuickPrompt}
        />

        {isVoiceModeActive && (
          <Modal
            transparent
            visible={isVoiceModeActive}
            animationType="fade"
            onRequestClose={() => setIsVoiceModeActive(false)}
          >
            <VitoVoiceOverlay
              triggerSource="MANUAL"
              variant="fullscreen"
              screenContext="Chat"
              onClose={() => setIsVoiceModeActive(false)}
              onSwitchToText={() => {
                setIsVoiceModeActive(false);
                setTimeout(() => {
                  inputRef.current?.focus?.();
                }, 200);
              }}
              onMessageExchange={(userText, aiReply) => {
                if (userText?.trim()) appendUserMessage(userText.trim());
                if (aiReply?.trim()) appendAssistantMessage(aiReply.trim());
              }}
            />
          </Modal>
        )}
      </KeyboardAvoidingView>
    );
  }
);
