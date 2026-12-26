import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Image,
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
  ChevronDownSvgIcon,
  CloseSvgIcon,
  MicSvgIcon,
  PlusSvgIcon,
  ProtoUiIcon,
  SendUpSvgIcon,
  WaveSvgIcon,
} from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { VitoGlassSurface } from '../../../components/glass';
import { getFloatingSurfaceShadow } from '../../../theme/surfaces';
import { tokens, v5Radii } from '../../../theme/tokens';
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
import { IntegrationAppIcon } from '../../profile/components/IntegrationAppIcon';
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

        {(selectedImageUri || selectedFile || activeConnectors.length > 0) && (
          <View style={styles.previewRow}>
            {selectedImageUri && (
              <View style={styles.imagePreviewContainer}>
                <Image source={{ uri: selectedImageUri }} style={styles.previewImage} />
                <TouchableOpacity
                  style={[styles.removeImageButton, { backgroundColor: colors.ink }]}
                  onPress={onClearImage}
                  hitSlop={tokens.hitSlop.sm}
                  accessibilityLabel="Remover foto anexada"
                >
                  <CloseSvgIcon size={13} color={colors.bg} />
                </TouchableOpacity>
              </View>
            )}
            {selectedFile && (
              <View
                style={[
                  styles.filePill,
                  { backgroundColor: colors.surf, borderColor: colors.line },
                ]}
              >
                <ProtoUiIcon name="description" size={16} color={colors.acc} />
                <Text style={[styles.filePillText, { color: colors.ink }]} numberOfLines={1}>
                  {selectedFile.name}
                </Text>
                <TouchableOpacity
                  onPress={onClearFile}
                  hitSlop={tokens.hitSlop.sm}
                  accessibilityLabel="Remover arquivo anexado"
                >
                  <CloseSvgIcon size={13} color={colors.muted} />
                </TouchableOpacity>
              </View>
            )}
            {activeConnectors.map((c) => (
              <View
                key={c.id}
                style={[
                  styles.connectorChip,
                  { backgroundColor: colors.glassTintChip, borderColor: colors.glassStroke },
                ]}
              >
                <IntegrationAppIcon
                  id={c.id}
                  name={c.name}
                  logo={c.logo}
                  color={c.color || colors.acc}
                  size={14}
                />
                <Text style={[styles.filePillText, { color: colors.ink }]} numberOfLines={1}>
                  @{c.name}
                </Text>
                <TouchableOpacity
                  onPress={() => onRemoveConnector?.(c.id)}
                  hitSlop={tokens.hitSlop.sm}
                  accessibilityLabel={`Remover ${c.name}`}
                >
                  <CloseSvgIcon size={12} color={colors.muted} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* Composer limpo de 2 linhas (.cmp) com Apple Liquid Glass */}
        <VitoGlassSurface
          variant="pill"
          borderRadius={v5Radii.sheet}
          style={[styles.cmp, getFloatingSurfaceShadow(isDark)]}
        >
          {/* Linha 1: + Anexos e Pill de Modelo (#c-model) */}
          <View style={styles.crowTop}>
            {onPressAttach && !isRecording && (
              <TouchableOpacity
                style={[
                  styles.circ,
                  {
                    backgroundColor: colors.glassTintChip,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.glassStroke,
                  },
                ]}
                onPress={onPressAttach}
                activeOpacity={0.75}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Anexar arquivo ou imagem"
                testID="c-attach"
              >
                <PlusSvgIcon size={19} color={colors.ink} />
              </TouchableOpacity>
            )}

            {onPressModel && (
              <TouchableOpacity
                style={[
                  styles.modelPill,
                  {
                    backgroundColor: thinkMore ? colors.ink : colors.glassTintChip,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: thinkMore ? colors.ink : colors.glassStroke,
                  },
                ]}
                onPress={onPressModel}
                onLongPress={() => {
                  if (onToggleThinkMore) {
                    hapticFeedback.light();
                    onToggleThinkMore();
                  }
                }}
                activeOpacity={0.75}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Modelo e esforço de IA"
                testID="c-model"
              >
                <View
                  style={[
                    styles.modelDot,
                    { backgroundColor: thinkMore ? colors.bg : (modelDotColor || colors.ink) },
                  ]}
                />
                <Text
                  style={[styles.modelText, { color: thinkMore ? colors.bg : colors.ink }]}
                  numberOfLines={1}
                >
                  {thinkMore ? `${modelLabel} · Alto` : modelLabel}
                </Text>
                <ChevronDownSvgIcon size={13} color={thinkMore ? colors.bg : colors.muted} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.thinkMorePill,
                {
                  backgroundColor: colors.glassTintChip,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.glassStroke,
                },
              ]}
              onPress={() => {
                hapticFeedback.light();
                const next = inputText.endsWith('@') || inputText.length === 0 ? `${inputText}@` : `${inputText} @`;
                updateInputText(next);
                textInputRef.current?.focus();
              }}
              activeOpacity={0.75}
              hitSlop={tokens.hitSlop.sm}
              accessibilityLabel="Mencionar pessoa, rotina ou integração"
              testID="c-mention-at"
            >
              <Text style={[styles.modelText, { color: colors.ink }]} numberOfLines={1}>
                @ Mencionar
              </Text>
            </TouchableOpacity>
          </View>

          {/* Linha 2: Input + #c-mic + slot dinâmico .wv <-> .send */}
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
                style={[styles.circ, { backgroundColor: colors.redBg }]}
                onPress={onCancelRecording}
                activeOpacity={0.75}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Cancelar gravação"
              >
                <ProtoUiIcon name="delete-outline" size={18} color={colors.red} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.circ,
                { backgroundColor: isRecording ? colors.red : colors.btn },
              ]}
              onPress={onPressMic}
              onLongPress={onLongPressMic}
              activeOpacity={0.75}
              hitSlop={tokens.hitSlop.sm}
              accessibilityLabel={isRecording ? 'Concluir gravação' : 'Gravar áudio'}
              testID="c-mic"
            >
              {isRecording ? (
                <ProtoUiIcon name="check" size={18} color="#ffffff" />
              ) : (
                <MicSvgIcon size={18} color={colors.ink} />
              )}
            </TouchableOpacity>

            {/* Slot dinâmico: Parar (loading) | Enviar (.send) | Voz (.wv) */}
            {loading ? (
              <TouchableOpacity
                style={[styles.circ, { backgroundColor: colors.red }]}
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
                  style={[styles.circ, { backgroundColor: colors.ink }]}
                  onPress={handleTriggerSend}
                  activeOpacity={0.8}
                  hitSlop={tokens.hitSlop.sm}
                  accessibilityLabel="Enviar"
                  testID="c-send"
                >
                  <SendUpSvgIcon size={18} color={colors.bg} />
                </TouchableOpacity>
              </Animated.View>
            ) : (
              <TouchableOpacity
                style={[styles.circ, { backgroundColor: colors.ink }]}
                onPress={() => {
                  hapticFeedback.light();
                  onPressLiveVoice?.();
                }}
                activeOpacity={0.8}
                hitSlop={tokens.hitSlop.sm}
                accessibilityLabel="Conversar por voz"
                testID="c-voice"
              >
                <WaveSvgIcon size={17} color={colors.bg} />
              </TouchableOpacity>
            )}
          </View>
        </VitoGlassSurface>
      </View>
    );
  }
);

