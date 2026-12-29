import React, { useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Share } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { copyToClipboard } from '../../../utils/device/clipboard';
import { preparePlainTextForCopy } from '../utils/chatActions';
import { hapticFeedback } from '../../../theme/motion';
import { api } from '../../../services/api';

export interface ChatMessageActionBarProps {
  messageId?: string;
  messageText: string;
  timestamp: string;
  modelUsed?: string;
  onPlayAudio?: () => void;
  onRegenerate?: () => void;
  isPlayingAudio?: boolean;
  disabled?: boolean;
}

export const ChatMessageActionBar: React.FC<ChatMessageActionBarProps> = ({
  messageId,
  messageText,
  timestamp,
  modelUsed,
  onPlayAudio,
  onRegenerate,
  isPlayingAudio = false,
  disabled = false,
}) => {
  const { colors, isDark } = useTheme();
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<'like' | 'dislike' | null>(null);

  const handleCopy = async () => {
    hapticFeedback.light();
    const textToCopy = preparePlainTextForCopy(messageText);
    const ok = await copyToClipboard(textToCopy);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShare = async () => {
    hapticFeedback.light();
    try {
      const textToShare = preparePlainTextForCopy(messageText);
      await Share.share({ message: textToShare });
    } catch (e) {
      // Ignora cancelamento de compartilhamento
    }
  };

  const handleFeedback = (type: 'like' | 'dislike') => {
    hapticFeedback.selection();
    const next = feedback === type ? null : type;
    setFeedback(next);
    if (next && messageId) {
      void api.sendMessageFeedback(messageId, next, messageText).catch(() => {});
    }
  };

  const iconColor = colors.onSurfaceVariant;
  const activeColor = colors.accents.emeraldText;
  const formattedTime = new Date(timestamp).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <View style={styles.actionBar}>
      <View style={styles.actionGroup}>
        {/* Copiar */}
        <TouchableOpacity
          style={[styles.iconButton, copied && styles.iconButtonActive]}
          onPress={handleCopy}
          hitSlop={tokens.hitSlop.sm}
          activeOpacity={0.6}
          accessibilityLabel="Copiar mensagem"
          disabled={disabled}
        >
          <ProtoUiIcon
            name={copied ? 'check' : 'content-copy'}
            size={15}
            color={copied ? colors.success : iconColor}
          />
          {copied && (
            <Text style={[styles.microLabel, { color: colors.success }]}>Copiado</Text>
          )}
        </TouchableOpacity>

        {/* Ouvir Áudio (Text-to-Speech) */}
        {onPlayAudio && (
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => {
              hapticFeedback.selection();
              onPlayAudio();
            }}
            hitSlop={tokens.hitSlop.sm}
            activeOpacity={0.6}
            accessibilityLabel="Ouvir resposta em áudio"
            disabled={disabled}
          >
            <ProtoUiIcon
              name={isPlayingAudio ? 'volume-up' : 'volume-mute'}
              size={16}
              color={isPlayingAudio ? activeColor : iconColor}
            />
          </TouchableOpacity>
        )}

        {/* Feedback Positivo (Like) */}
        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => handleFeedback('like')}
          hitSlop={tokens.hitSlop.sm}
          activeOpacity={0.6}
          accessibilityLabel="Gostei da resposta"
          disabled={disabled}
        >
          <ProtoUiIcon
            name={feedback === 'like' ? 'thumb-up' : 'thumb-up-off-alt'}
            size={15}
            color={feedback === 'like' ? activeColor : iconColor}
          />
        </TouchableOpacity>

        {/* Feedback Negativo (Dislike) */}
        <TouchableOpacity
          style={styles.iconButton}
          onPress={() => handleFeedback('dislike')}
          hitSlop={tokens.hitSlop.sm}
          activeOpacity={0.6}
          accessibilityLabel="Não gostei da resposta"
          disabled={disabled}
        >
          <ProtoUiIcon
            name={feedback === 'dislike' ? 'thumb-down' : 'thumb-down-off-alt'}
            size={15}
            color={feedback === 'dislike' ? colors.danger : iconColor}
          />
        </TouchableOpacity>

        {/* Regenerar resposta */}
        {onRegenerate && (
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => {
              hapticFeedback.light();
              onRegenerate();
            }}
            hitSlop={tokens.hitSlop.sm}
            activeOpacity={0.6}
            accessibilityLabel="Regenerar resposta"
            disabled={disabled}
          >
            <ProtoUiIcon name="refresh" size={15} color={iconColor} />
          </TouchableOpacity>
        )}

        {/* Compartilhar */}
        <TouchableOpacity
          style={styles.iconButton}
          onPress={handleShare}
          hitSlop={tokens.hitSlop.sm}
          activeOpacity={0.6}
          accessibilityLabel="Compartilhar resposta"
          disabled={disabled}
        >
          <ProtoUiIcon name="share" size={15} color={iconColor} />
        </TouchableOpacity>
      </View>

      {/* Modelo utilizado + Timestamp Discreto */}
      <View style={styles.metaRight}>
        {!!modelUsed && (
          <Text style={[styles.modelVia, { color: iconColor }]} numberOfLines={1}>
            via {modelUsed}
          </Text>
        )}
        <Text style={[styles.timestamp, { color: iconColor }]}>
          {formattedTime}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 4,
    width: '100%',
  },
  actionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 4,
    opacity: 0.72,
  },
  iconButtonActive: {
    opacity: 1,
    gap: 4,
  },
  microLabel: {
    fontFamily: 'Inter_600SemiBold', fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  metaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  modelVia: {
    fontFamily: 'Inter_400Regular', fontSize: 11,
    opacity: 0.7,
    flexShrink: 1,
  },
  timestamp: {
    fontFamily: 'Inter_400Regular', fontSize: 11,
    opacity: 0.55,
  },
});
