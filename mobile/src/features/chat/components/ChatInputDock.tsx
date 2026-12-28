import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  ChevronRightSvgIcon,
  MicSvgIcon,
  PlusSvgIcon,
  ProtoUiIcon,
  SendUpSvgIcon,
  WaveSvgIcon,
} from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { getFloatingSurfaceShadow } from '../../../theme/surfaces';
import { tokens } from '../../../theme/tokens';
import { hapticFeedback, springs } from '../../../theme/motion';
import { useReduceMotion } from '../../../theme/vitoMotion';
import { prepareEditDraft } from '../utils/chatActions';
import { shouldTriggerSend } from '../utils/chatSendGuard';
import {
  applyConnectorMention,
  detectConnectorTrigger,
  filterConnectors,
  type ConnectorMentionItem,
} from '../utils/chatConnectorMention';
import { ChatConnectorPopover } from './ChatConnectorPopover';
import { ChatInlineVoiceBar } from './ChatInlineVoiceBar';
import { ChatInputAttachments } from './ChatInputAttachments';
import { ChatQueueBanner } from './ChatQueueBanner';
import { chatInputDockStyles as styles } from './ChatInputDock.styles';

export interface ChatInputDockRef {
  focus: () => void;
  clear: () => void;
  setDraft: (text: string) => void;
  insertTranscript: (text: string) => void;
  getText: () => string;
}

interface ChatInputDockProps {
  onSend: (text: string) => void;
  loading?: boolean;
  onStop?: () => void;
  onPressMic?: () => void;
  onLongPressMic?: () => void;
  onPressLiveVoice?: () => void;
  isRecording?: boolean;
  onCancelRecording?: () => void;
  onPressAttach?: () => void;
  selectedImageUri?: string | null;
  onClearImage?: () => void;
  selectedFile?: { name: string; mime?: string } | null;
  onClearFile?: () => void;
  connectors?: ConnectorMentionItem[];
  activeConnectors?: ConnectorMentionItem[];
  onAddConnector?: (connector: ConnectorMentionItem) => void;
  onRemoveConnector?: (connectorId: string) => void;
  onManageIntegrations?: () => void;
  onRefusedSend?: (reason: 'empty' | 'loading' | 'debounced') => void;
  modelLabel?: string;
  modelDotColor?: string;
  onPressModel?: () => void;
  thinkMore?: boolean;
  onToggleThinkMore?: () => void;
  queuedCount?: number;
  queuedPreview?: string;
  onClearQueue?: () => void;
}

export const ChatInputDock = forwardRef<ChatInputDockRef, ChatInputDockProps>(
  (
    {
      onSend,
      loading = false,
      onStop,
      onPressMic,
      onLongPressMic,
      onPressLiveVoice,
      isRecording = false,
      onCancelRecording,
      onPressAttach,
      selectedImageUri,
      onClearImage,
      selectedFile,
      onClearFile,
      connectors = [],
      activeConnectors = [],
      onAddConnector,
      onRemoveConnector,
      onManageIntegrations,
      onRefusedSend,
      modelLabel = 'Vito Auto',
      modelDotColor,
      onPressModel,
      thinkMore = false,
      onToggleThinkMore,
      queuedCount = 0,
      queuedPreview,
      onClearQueue,
    },
    ref
  ) => {
    const { colors, isDark } = useTheme();
    const layout = useResponsiveLayout();
    const reduceMotion = useReduceMotion();
    const [inputText, setInputText] = useState('');
    const inputTextRef = useRef('');
    const textInputRef = useRef<TextInput>(null);
    const hasAttachment = Boolean(selectedImageUri || selectedFile);
    const hasTextOrImage = inputText.trim().length > 0 || hasAttachment;
    const canSend = hasTextOrImage && !loading;
    const connectorTrigger = !isRecording && connectors.length > 0
      ? detectConnectorTrigger(inputText)
      : null;
    const filteredConnectors = connectorTrigger
      ? filterConnectors(connectors, connectorTrigger.query)
      : [];
    const lastSentAtRef = useRef(0);
    const sendPopScale = useSharedValue(1);
    const prevHasText = useRef(hasTextOrImage);

    useEffect(() => {
      if (hasTextOrImage && !prevHasText.current) {
        cancelAnimation(sendPopScale);
        if (reduceMotion) {
          sendPopScale.value = 1;
        } else {
          sendPopScale.value = 0.68;
          sendPopScale.value = withSpring(1, springs.tactilePress);
        }
      }
      prevHasText.current = hasTextOrImage;
    }, [hasTextOrImage, reduceMotion, sendPopScale]);

    const sendPopStyle = useAnimatedStyle(() => ({
      transform: [{ scale: sendPopScale.value }],
    }));

    const updateInputText = (next: string) => {
      inputTextRef.current = next;
      setInputText(next);
    };

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          textInputRef.current?.focus();
        },
        clear: () => {
          updateInputText('');
        },
        setDraft: (text: string) => {
          const next = prepareEditDraft(inputTextRef.current, text);
          updateInputText(next);
          requestAnimationFrame(() => textInputRef.current?.focus());
        },
        insertTranscript: (text: string) => {
          const trimmed = text.trim();
          if (!trimmed) return;
          const current = inputTextRef.current.trimEnd();
          const next = current ? `${current} ${trimmed}` : trimmed;
          updateInputText(next);
        },
        getText: () => inputTextRef.current,
      }),
      []
    );

    const handleTriggerSend = () => {
      const currentText = inputTextRef.current;
      const decision = shouldTriggerSend({
        hasContent: currentText.trim().length > 0 || hasAttachment,
        loading,
        now: Date.now(),
        lastSentAt: lastSentAtRef.current,
      });
      if (!decision.allowed) {
        onRefusedSend?.(decision.reason!);
        return;
      }
      lastSentAtRef.current = decision.sentAt;
      hapticFeedback.medium();
      updateInputText('');
      onSend(currentText);
    };

    const modelDot = modelDotColor || colors.ink;
    const displayModelLabel = /^auto(?:\s*:|\s*$)/i.test(modelLabel.trim())
      ? 'Vito Auto'
      : modelLabel;
    const composerEdgeColor = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';

    return (
      <View
        style={[
          styles.dockWrapper,
          {
            width: '100%',
            maxWidth: layout.contentMaxWidth,
            alignSelf: 'center',
            paddingHorizontal: layout.gutter,
          },
        ]}
      >
        {connectorTrigger && (
          <ChatConnectorPopover
            items={filteredConnectors}
            trigger={connectorTrigger.trigger}
            onSelect={(connector) => {
              const cleaned = applyConnectorMention(inputTextRef.current, connectorTrigger);
              updateInputText(cleaned);
              onAddConnector?.(connector);
              requestAnimationFrame(() => textInputRef.current?.focus());
            }}
            onManageIntegrations={onManageIntegrations}
          />
        )}

        <ChatInputAttachments
          selectedImageUri={selectedImageUri}
          onClearImage={onClearImage}
          selectedFile={selectedFile}
          onClearFile={onClearFile}
          activeConnectors={activeConnectors}
          onRemoveConnector={onRemoveConnector}
        />

        <ChatQueueBanner
          count={queuedCount}
          previewText={queuedPreview}
          onClear={onClearQueue}
        />

        {/* Compositor flutuante flat DS v6: superfície tonal + hairline, opções em texto */}
        {isRecording && onCancelRecording && onPressMic ? (
          <ChatInlineVoiceBar
            onCancel={onCancelRecording}
            onDone={onPressMic}
          />
        ) : (
        <View
          style={[
            styles.cmp,
            { backgroundColor: colors.surfaceContainerLow, borderColor: composerEdgeColor },
            getFloatingSurfaceShadow(isDark),
          ]}
        >
          <View style={styles.crowTop}>
            {onPressAttach && !isRecording && (
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={onPressAttach}
                activeOpacity={0.7}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Anexar arquivo ou imagem"
                testID="c-attach"
              >
                <PlusSvgIcon size={21} color={colors.ink} />
              </TouchableOpacity>
            )}

            {onPressModel && (
              <TouchableOpacity
                style={styles.miniChip}
                onPress={onPressModel}
                onLongPress={() => {
                  if (onToggleThinkMore) {
                    hapticFeedback.light();
                    onToggleThinkMore();
                  }
                }}
                activeOpacity={0.7}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Modelo e esforço de IA"
                testID="c-model"
              >
                <View style={[styles.modelDot, { backgroundColor: modelDot }]} />
                <Text
                  style={[styles.modelText, { color: colors.ink }]}
                  numberOfLines={1}
                >
                  {thinkMore ? `${displayModelLabel} · Alto` : displayModelLabel}
                </Text>
                <ChevronRightSvgIcon size={14} color={colors.muted} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.miniChip}
              onPress={() => {
                hapticFeedback.light();
                const next = inputText.endsWith('@') || inputText.length === 0 ? `${inputText}@` : `${inputText} @`;
                updateInputText(next);
                textInputRef.current?.focus();
              }}
              activeOpacity={0.7}
              hitSlop={tokens.hitSlop.sm}
              accessibilityLabel="Mencionar pessoa, rotina ou integração"
              testID="c-mention-at"
            >
              <Text style={[styles.mentionText, { color: colors.muted }]} numberOfLines={1}>
                @ Mencionar
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.crowBottom}>
            <TextInput
              ref={textInputRef}
              style={[styles.fieldInput, { color: colors.ink }]}
              placeholder={
                isRecording
                  ? 'Gravando áudio... toque para enviar'
                  : 'Pergunte ao Vito...'
              }
              placeholderTextColor={isRecording ? colors.red : colors.muted}
              value={inputText}
              onChangeText={updateInputText}
              multiline
              maxLength={1000}
              blurOnSubmit={false}
              returnKeyType="default"
            />

            {isRecording && onCancelRecording && (
              <TouchableOpacity
                style={styles.micBtn}
                onPress={onCancelRecording}
                activeOpacity={0.7}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Cancelar gravação"
              >
                <ProtoUiIcon name="delete-outline" size={20} color={colors.red} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.micBtn}
              onPress={onPressMic}
              onLongPress={onLongPressMic}
              activeOpacity={0.7}
              hitSlop={tokens.hitSlop.sm}
              accessibilityLabel={isRecording ? 'Concluir gravação' : 'Gravar áudio'}
              testID="c-mic"
            >
              {isRecording ? (
                <ProtoUiIcon name="check" size={20} color={colors.red} />
              ) : (
                <MicSvgIcon size={20} color={colors.muted} />
              )}
            </TouchableOpacity>

            {/* Slot dinâmico: Parar (loading) | Enviar (.send) | Voz (.wv) */}
            {loading ? (
              <TouchableOpacity
                style={[styles.primaryCircle, { backgroundColor: colors.red }]}
                onPress={() => onStop?.()}
                activeOpacity={0.8}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Interromper geração"
              >
                <ProtoUiIcon name="stop" size={18} color="#ffffff" />
              </TouchableOpacity>
            ) : canSend ? (
              <Animated.View style={sendPopStyle}>
                <TouchableOpacity
                  style={[styles.primaryCircle, { backgroundColor: colors.ink }]}
                  onPress={handleTriggerSend}
                  activeOpacity={0.8}
                  hitSlop={tokens.hitSlop.sm}
                  accessibilityLabel="Enviar"
                  testID="c-send"
                >
                  <SendUpSvgIcon size={19} color={colors.onPrimary} />
                </TouchableOpacity>
              </Animated.View>
            ) : (
              <TouchableOpacity
                style={[styles.primaryCircle, { backgroundColor: colors.ink }]}
                onPress={() => {
                  hapticFeedback.light();
                  onPressLiveVoice?.();
                }}
                activeOpacity={0.8}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Conversar por voz"
                testID="c-voice"
              >
                <WaveSvgIcon size={18} color={colors.onPrimary} />
              </TouchableOpacity>
            )}
          </View>
        </View>
        )}
      </View>
    );
  }
);
