import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { api } from '../../../services/api';
import { formatTimeAgoPt } from '../utils/routineHelpers';
import type { Bot, BotChatMessage } from '../types/routines';

export interface BotChatTabProps {
  bot: Bot;
  initialDraft?: string;
  onDraftConsumed?: () => void;
}

const DEFAULT_CHIPS = [
  'O que mudou desde a última vez?',
  'Ajuste o objetivo ou horário desta rotina',
  'Lembre de uma preferência para esta rotina',
];

export const BotChatTab: React.FC<BotChatTabProps> = ({
  bot,
  initialDraft,
  onDraftConsumed,
}) => {
  const { colors } = useTheme();
  const scrollRef = useRef<ScrollView>(null);
  const [messages, setMessages] = useState<BotChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getBotChat(bot.id);
      setMessages(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar o chat da rotina.');
    } finally {
      setLoading(false);
    }
  }, [bot.id]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (initialDraft && initialDraft.trim().length > 0) {
      setDraft(initialDraft);
      onDraftConsumed?.();
    }
  }, [initialDraft, onDraftConsumed]);

  useEffect(() => {
    if (messages.length > 0) {
      const id = setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 60);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [messages.length]);

  const handleSend = useCallback(
    async (textOverride?: string) => {
      const text = (textOverride ?? draft).trim();
      if (!text || sending) return;

      const optimistic: BotChatMessage = {
        id: `local-${Date.now()}`,
        role: 'user',
        content: text,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimistic]);
      setDraft('');
      setSending(true);
      setError(null);

      try {
        const res = await api.sendBotChat(bot.id, text);
        if (Array.isArray(res.messages) && res.messages.length > 0) {
          setMessages(res.messages);
        } else if (res.reply) {
          setMessages((prev) => [...prev, res.reply as BotChatMessage]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao enviar mensagem.');
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        setDraft(text);
      } finally {
        setSending(false);
      }
    },
    [bot.id, draft, sending],
  );

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.contextBanner, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <ProtoUiIcon name="chat-bubble-outline" size={14} color={colors.muted} />
          <Text style={[styles.contextText, { color: colors.muted }]}>
            Conversa exclusiva desta rotina. Alertas e ajustes ficam reunidos aqui.
          </Text>
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="small" color={colors.ink} />
          </View>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubbleWrap,
                  isUser ? styles.bubbleWrapUser : styles.bubbleWrapAssistant,
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    {
                      backgroundColor: isUser ? colors.ink : colors.surf,
                      borderColor: isUser ? colors.ink : colors.hairline,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.bubbleText,
                      { color: isUser ? colors.bg : colors.ink },
                    ]}
                  >
                    {msg.content}
                  </Text>
                  <Text
                    style={[
                      styles.bubbleTime,
                      { color: isUser ? colors.bg : colors.muted, opacity: 0.7 },
                    ]}
                  >
                    {formatTimeAgoPt(msg.created_at)}
                  </Text>
                </View>
              </View>
            );
          })
        )}

        {!loading && messages.length === 0 && !error && (
          <Text style={[styles.emptyHint, { color: colors.muted }]}>
            Envie uma mensagem para consultar resultados, pedir ajustes ou ensinar uma preferência.
          </Text>
        )}

        {sending && (
          <View style={[styles.typingRow, { backgroundColor: colors.surf }]}>
            <ActivityIndicator size="small" color={colors.muted} />
            <Text style={[styles.typingText, { color: colors.muted }]}>Pensando...</Text>
          </View>
        )}

        {error && (
          <TouchableOpacity
            style={[styles.errorBox, { backgroundColor: colors.redBg }]}
            onPress={() => void loadMessages()}
          >
            <Text style={[styles.errorText, { color: colors.red }]}>{error}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: colors.hairline, backgroundColor: colors.bg }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {DEFAULT_CHIPS.map((chip) => (
            <TouchableOpacity
              key={chip}
              style={[styles.chip, { backgroundColor: colors.surf, borderColor: colors.hairline }]}
              onPress={() => void handleSend(chip)}
              disabled={sending}
            >
              <Text style={[styles.chipText, { color: colors.ink }]}>{chip}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.inputRow}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Escreva para esta rotina..."
            placeholderTextColor={colors.muted}
            style={[
              styles.input,
              {
                color: colors.ink,
                backgroundColor: colors.surf,
                borderColor: colors.line,
              },
            ]}
            multiline
            maxLength={1000}
          />
          <TouchableOpacity
            style={[
              styles.sendBtn,
              { backgroundColor: draft.trim() && !sending ? colors.ink : colors.line },
            ]}
            onPress={() => void handleSend()}
            disabled={!draft.trim() || sending}
            accessibilityLabel="Enviar mensagem"
          >
            <ProtoUiIcon name="arrow-upward" size={18} color={colors.bg} />
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
    gap: 10,
  },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 4,
  },
  contextText: {
    flex: 1,
    fontFamily: 'Inter_400Regular', fontSize: 12,
    lineHeight: 16,
  },
  centerBox: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  bubbleWrap: {
    flexDirection: 'row',
  },
  bubbleWrapUser: {
    justifyContent: 'flex-end',
  },
  bubbleWrapAssistant: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '84%',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1,
    gap: 4,
  },
  bubbleText: {
    fontFamily: 'Inter_400Regular', fontSize: 14,
    lineHeight: 20,
  },
  bubbleTime: {
    fontFamily: 'Inter_400Regular', fontSize: 10.5,
    alignSelf: 'flex-end',
  },
  emptyHint: {
    textAlign: 'center',
    fontFamily: 'Inter_400Regular', fontSize: 13,
    lineHeight: 19,
    paddingVertical: 18,
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  typingText: {
    fontFamily: 'Inter_400Regular', fontSize: 12.5,
  },
  errorBox: {
    padding: 10,
    borderRadius: 12,
  },
  errorText: {
    fontFamily: 'Inter_400Regular', fontSize: 12.5,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingBottom: 14,
    paddingHorizontal: 12,
    gap: 8,
  },
  chipsRow: {
    gap: 6,
    paddingRight: 8,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: 'Inter_500Medium', fontSize: 12,
    fontWeight: '500',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontFamily: 'Inter_400Regular', fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
