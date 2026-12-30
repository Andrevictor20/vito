import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  DeviceEventEmitter,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Text,
  View,
} from 'react-native';
import { ScrollToBottomFab } from '../components/ScrollToBottomFab';
import { ChatAttachmentSheet } from '../components/ChatAttachmentSheet';
import { useChatAttachmentsAndConnectors } from '../hooks/useChatAttachmentsAndConnectors';
import { useChatScreenController } from '../hooks/useChatScreenController';
import { ChatEmptyWelcome } from '../components/ChatEmptyWelcome';
import { ChatHistoryDrawer } from '../components/ChatHistoryDrawer';
import { ArtifactsAreaModal } from '../../artifacts/ArtifactsAreaModal';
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
import { navigateToAiProviders, navigateToIntegrations, navigateToTab } from '../../../navigation/navigationRef';
import { VitoVoiceOverlay } from '../overlay/VitoVoiceOverlay';
import { pickWelcomeGreeting } from '../utils/chatGreetings';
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
  openArtifacts: () => void;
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
      toggleArchiveConversation,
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
    const [collabModalVisible, setCollabModalVisible] = useState(false);
    const [artifactsModalVisible, setArtifactsModalVisible] = useState(false);
    const [mascotStudioVisible, setMascotStudioVisible] = useState(false);
    const [thinkMore, setThinkMore] = useState(false);
    const [actionsSheetVisible, setActionsSheetVisible] = useState(false);
    const pendingActionsState = useChatPendingActionsState(user?.id);
    const homeAttention = useHomeAttention(user?.id);
    const [isVoiceModeActive, setIsVoiceModeActive] = useState(false);
    const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
    const { playingMessageId, togglePlayAudio } = useChatAudioPlayback();

    const flatListRef = useRef<FlatList>(null);
    const inputRef = useRef<ChatInputDockRef>(null);

    const {
      isKeyboardOpen,
      keyboardHeight,
      deckGestureActive,
      isRecording,
      liveFinalTranscript,
      liveInterimTranscript,
      activeFile,
      activeImageUri,
      handleSend,
      handleQuickPrompt,
      handleEditMessage,
      handleSelectSlot,
      handleToggleRecording,
      handleLiveDictation,
      handleCancelRecording,
    } = useChatScreenController({
      messagesLength: messages.length,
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
    });

    useEffect(() => {
      const sub = DeviceEventEmitter.addListener('vito:open-voice', () => {
        setIsVoiceModeActive(true);
      });
      return () => sub.remove();
    }, []);

    const welcomeGreeting = React.useMemo(
      () => pickWelcomeGreeting(firstName, new Date().getHours()),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      []
    );

    useImperativeHandle(
      ref,
      () => ({
        openHistory: () => setHistoryVisible(true),
        openCollaborations: () => setCollabModalVisible(true),
        openArtifacts: () => setArtifactsModalVisible(true),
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
              onOpenPlans={() => navigateToTab('calendar')}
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
            liveFinalText={liveFinalTranscript}
            liveInterimText={liveInterimTranscript}
            onPressMic={handleToggleRecording}
            onLongPressMic={handleLiveDictation}
            onPressLiveVoice={() => setIsVoiceModeActive(true)}
            onCancelRecording={handleCancelRecording}
            onPressAttach={() => setAttachSheetVisible(true)}
            selectedImageUri={activeImageUri}
            onClearImage={clearAttachments}
            selectedFile={activeFile ? { name: activeFile.name || 'documento', mime: activeFile.mime ?? undefined } : null}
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
          onToggleArchive={toggleArchiveConversation}
          activeConversationId={activeSessionId}
        />

        <CollaborationsModal
          visible={collabModalVisible}
          onClose={() => setCollabModalVisible(false)}
        />

        <ArtifactsAreaModal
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
