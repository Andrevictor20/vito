import React, { useEffect } from 'react';
import { View, Text, Image, TouchableOpacity, TextInput } from 'react-native';
import Animated, {
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import { springs } from '../../../theme/motion';
import { useReduceMotion } from '../../../theme/useReduceMotion';
import { ChatMessage, TimeSlot } from '../../../types';
import { useTheme } from '../../../context/ThemeContext';
import { ChatStructuredCards } from './cards/ChatStructuredCards';
import { FormattedChatMessageText } from './FormattedChatMessageText';
import { ChatMessageActionBar } from './ChatMessageActionBar';
import { ThinkingProcessAccordion } from './ThinkingProcessAccordion';
import { sanitizeChatDisplayText } from '../utils/chatMessageBuilder';
import {
  buildPromptWithConnectors,
  parseConnectorMentionsFromMessage,
} from '../utils/chatConnectorMention';
import { UserConnectorMentionPills } from './UserConnectorMentionPills';
import { navigateToAiProviders } from '../../../navigation/navigationRef';
import { chatMessageBubbleStyles as styles } from './ChatMessageBubble.styles';

interface ChatMessageBubbleProps {
  message: ChatMessage;
  onSelectSlot?: (slot: TimeSlot, message: ChatMessage) => void;
  onEditMessage?: (text: string) => void;
  onSaveEdit?: (messageId: string, newText: string) => void;
  onConfirmAction?: (confirmPrompt: string) => void;
  onResolveConfirmation?: (messageId: string, pendingId: string, reject: boolean, inputs?: Record<string, unknown>) => Promise<void> | void;
  onPlayAudio?: () => void;
  isPlayingAudio?: boolean;
  disabled?: boolean;
}

const ChatMessageBubbleComponent: React.FC<ChatMessageBubbleProps> = ({
  message,
  onSelectSlot,
  onEditMessage,
  onSaveEdit,
  onConfirmAction,
  onResolveConfirmation,
  onPlayAudio,
  isPlayingAudio = false,
  disabled = false,
}) => {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const [isEditing, setIsEditing] = React.useState(false);
  const [draftText, setDraftText] = React.useState(message.text);
  const isUser = message.sender === 'user';

  const isRecentMessage = React.useMemo(() => {
    if (message.id.startsWith('vito-stream-') || message.id.startsWith('temp-')) return true;
    const raw = message.timestamp;
    if (typeof raw === 'number') return Date.now() - raw < 6000;
    if (typeof raw === 'string' && raw.includes('T')) {
      const parsed = Date.parse(raw);
      return Number.isFinite(parsed) && Date.now() - parsed < 6000;
    }
    return false;
  }, [message.id, message.timestamp]);

  const enterProgress = useSharedValue(reduceMotion || !isRecentMessage ? 1 : 0);

  useEffect(() => {
    if (reduceMotion || !isRecentMessage) {
      enterProgress.value = 1;
      return;
    }
    cancelAnimation(enterProgress);
    enterProgress.value = withSpring(1, springs.snappy);
    return () => cancelAnimation(enterProgress);
  }, [enterProgress, isRecentMessage, reduceMotion]);

  const enterStyle = useAnimatedStyle(() => ({
    opacity: enterProgress.value,
    transform: [
      { translateY: interpolate(enterProgress.value, [0, 1], [10, 0], Extrapolation.CLAMP) },
      { scale: interpolate(enterProgress.value, [0, 1], [0.985, 1], Extrapolation.CLAMP) },
    ],
  }));

  const parsedMentions = React.useMemo(
    () => (isUser ? parseConnectorMentionsFromMessage(message.text) : { connectors: [], body: message.text }),
    [isUser, message.text]
  );

  React.useEffect(() => {
    setDraftText(isUser ? parsedMentions.body : message.text);
  }, [isUser, parsedMentions.body, message.text]);

  const displayText = React.useMemo(() => {
    const baseText = isUser ? message.text : sanitizeChatDisplayText(message.text);
    if (!message.whatsapp_message && !message.gmail_message) {
      return baseText;
    }
    const lines = baseText.split('\n').filter((l) => l.trim().length > 0);
    const firstLine = lines[0] || '';
    if (baseText.includes('Posso enviar?') && lines.length > 1) {
      return `${firstLine}\n\nPosso enviar?`;
    }
    return firstLine;
  }, [isUser, message.text, message.whatsapp_message, message.gmail_message]);

  const handleStartEdit = () => {
    if (disabled) return;
    setDraftText(isUser ? parsedMentions.body : message.text);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setDraftText(isUser ? parsedMentions.body : message.text);
    setIsEditing(false);
  };

  const handleConfirmEdit = () => {
    const trimmed = draftText.trim();
    if (!trimmed) return;
    setIsEditing(false);
    const nextText =
      parsedMentions.connectors.length > 0
        ? buildPromptWithConnectors(trimmed, parsedMentions.connectors)
        : trimmed;
    if (onSaveEdit) {
      onSaveEdit(message.id, nextText);
    } else if (onEditMessage) {
      onEditMessage(nextText);
    }
  };

  return (
    <Animated.View style={[styles.messageRow, isUser ? styles.messageRowUser : styles.messageRowVito, enterStyle]}>
      {isUser ? (
        // BALÃO DO USUÁRIO (.bubble): superfície tonal --bubble, texto ink, borda arredondada 20/4
        <View
          style={[
            styles.bubbleUser,
            {
              backgroundColor: colors.surfaceContainerHigh,
              borderColor: 'transparent',
            },
          ]}
        >
          {message.imageUri && (
            <Image source={{ uri: message.imageUri }} style={styles.imageAttachment} resizeMode="cover" />
          )}

          {isEditing ? (
            <View style={styles.inlineEditContainer}>
                <TextInput
                  style={[
                    styles.inlineEditInput,
                    {
                      color: colors.ink,
                      borderColor: colors.line,
                    },
                  ]}
                  value={draftText}
                  onChangeText={setDraftText}
                  multiline
                  autoFocus
                  maxLength={1000}
                  placeholderTextColor={colors.muted}
                />
                <View style={styles.inlineEditActions}>
                  <TouchableOpacity
                    style={[styles.inlineEditButton, styles.inlineEditCancelButton]}
                    onPress={handleCancelEdit}
                    hitSlop={tokens.hitSlop.sm}
                    activeOpacity={0.7}
                    accessibilityLabel="Cancelar edição"
                  >
                    <ProtoUiIcon name="close" size={14} color={colors.ink} />
                    <Text style={[styles.inlineEditButtonText, { color: colors.ink }]}>
                      Cancelar
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.inlineEditButton,
                      styles.inlineEditSaveButton,
                      { backgroundColor: colors.ink },
                    ]}
                    onPress={handleConfirmEdit}
                    hitSlop={tokens.hitSlop.sm}
                    activeOpacity={0.7}
                    accessibilityLabel="Salvar e reenviar mensagem"
                  >
                    <ProtoUiIcon name="send" size={14} color={colors.onPrimary} />
                    <Text
                      style={[
                        styles.inlineEditButtonText,
                        { color: colors.onPrimary, fontWeight: '600' },
                      ]}
                    >
                      Salvar
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View>
                {parsedMentions.connectors.length > 0 && (
                  <UserConnectorMentionPills
                    mentions={parsedMentions.connectors}
                    textColor={colors.ink}
                    isDark={isDark}
                  />
                )}
                {parsedMentions.body.length > 0 && (
                  <View style={message.id.includes('audio') ? styles.voiceTextRow : undefined}>
                    {message.id.includes('audio') && (
                      <View style={{ marginRight: 6, marginTop: 2 }}>
                        <ProtoUiIcon name="mic" size={16} color={colors.ink} />
                      </View>
                    )}
                    <FormattedChatMessageText
                      text={parsedMentions.body}
                      isUser={isUser}
                      textColor={colors.ink}
                      isDark={isDark}
                      style={[
                        styles.messageTextUser,
                        message.id.includes('audio') && { flexShrink: 1 },
                      ]}
                    />
                  </View>
                )}
              </View>
            )}

            <View style={styles.metaRow}>
              {(onSaveEdit || onEditMessage) && !isEditing && (
                <TouchableOpacity
                  style={[styles.actionButton, disabled && { opacity: 0.5 }]}
                  onPress={handleStartEdit}
                  disabled={disabled}
                  hitSlop={tokens.hitSlop.md}
                  activeOpacity={0.7}
                  accessibilityLabel="Editar e reenviar mensagem"
                >
                  <View style={{ opacity: 0.7 }}>
                    <ProtoUiIcon name="edit" size={12} color={colors.muted} />
                  </View>
                  <Text style={[styles.actionButtonText, { color: colors.muted }]}>
                    Editar
                  </Text>
                </TouchableOpacity>
              )}

              <Text style={[styles.timestampUser, { color: colors.muted }]}>
                {new Date(message.timestamp).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>

              <View style={{ opacity: 0.7 }}>
                <ProtoUiIcon name="done-all" size={13} color={colors.muted} />
              </View>
            </View>
        </View>
      ) : (
        // RESPOSTA DA IA (VITO): Borderless, largura 100%, texto corrido editorial estilo Claude / Gemini
        <View style={styles.vitoResponseContainer}>
          {((message.thinkingSteps && message.thinkingSteps.length > 0) || Boolean(message.reasoning)) && (
            <ThinkingProcessAccordion
              steps={message.thinkingSteps}
              reasoning={message.reasoning}
              durationSec={message.thinkingDurationSec}
              isStreaming={message.id.startsWith('vito-stream-')}
            />
          )}

          {message.imageUri && (
            <Image source={{ uri: message.imageUri }} style={styles.imageAttachment} resizeMode="cover" />
          )}

          <View style={message.id.includes('audio') ? styles.voiceTextRow : undefined}>
            {message.id.includes('audio') && (
              <View style={{ marginRight: 6, marginTop: 2 }}>
                <ProtoUiIcon name="mic" size={16} color={colors.primary} />
              </View>
            )}
            <FormattedChatMessageText
              text={displayText}
              isUser={isUser}
              textColor={colors.onSurface}
              isDark={isDark}
              style={[
                styles.messageTextVito,
                message.id.includes('audio') && { flexShrink: 1 },
              ]}
            />
          </View>

          {/* Cards Estruturados Modulares integrados na largura completa */}
          <ChatStructuredCards
            message={message}
            onSelectSlot={onSelectSlot}
            onConfirmAction={onConfirmAction}
            onResolveConfirmation={onResolveConfirmation}
            disabled={disabled}
          />

          {!!message.byokWarning && (
            <View
              style={[
                styles.byokWarnBox,
                { backgroundColor: colors.redBg, borderColor: colors.red },
              ]}
            >
              <Text style={[styles.byokWarnText, { color: colors.ink }]}>
                {message.byokWarning}
              </Text>
              <TouchableOpacity
                style={styles.byokWarnBtn}
                onPress={navigateToAiProviders}
                hitSlop={tokens.hitSlop.sm}
              >
                <Text style={[styles.byokWarnLink, { color: colors.red }]}>
                  Gerenciar provedores
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Barra de Ações Minimalista Estilo Claude / Gemini (oculta enquanto streaming sem texto) */}
          {!(message.id.startsWith('vito-stream-') && displayText.trim().length === 0) && (
            <ChatMessageActionBar
              messageId={message.id}
              messageText={message.text}
              timestamp={message.timestamp}
              modelUsed={message.modelUsed}
              onPlayAudio={onPlayAudio}
              isPlayingAudio={isPlayingAudio}
              disabled={disabled}
            />
          )}
        </View>
      )}
    </Animated.View>
  );
};

export const ChatMessageBubble = React.memo(ChatMessageBubbleComponent);
