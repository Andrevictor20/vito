import React from 'react';
import { motion } from 'motion/react';
import { useReduceMotion } from '@/theme/motion';
import type { ChatMessage } from '@/types';
import { formatDesktopModelLabel, sanitizeChatDisplayText } from '@/utils/chatCardExtractors';
import { ChatMessageActionBar } from './ChatMessageActionBar';
import { ChatThinkingIndicator } from './ChatThinkingIndicator';
import { FormattedChatMessageText } from './FormattedChatMessageText';
import { ChatStructuredCards } from './cards/ChatStructuredCards';

interface ChatMessagesStreamProps {
  messages: ChatMessage[];
  loading: boolean;
  activeSessionId?: string;
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
  onNavigateTab?: (tab: string) => void;
  onConfirmWhatsApp: (updated: { recipient_name: string; message: string }) => void;
  onConfirmEmail: (updated: { recipient_email: string; subject: string; body: string }) => void;
  onConfirmAction: (pendingId: string) => void;
  onResolveConfirmation: (
    messageId: string,
    pendingId: string,
    reject: boolean,
    inputs?: Record<string, unknown>
  ) => Promise<void>;
  onOpenManageProviders: () => void;
  onSendFeedback: (payload: {
    message_id: string;
    session_id?: string;
    rating: 'like' | 'dislike';
    content?: string;
    model_name?: string;
  }) => void;
}

export const ChatMessagesStream: React.FC<ChatMessagesStreamProps> = ({
  messages,
  loading,
  activeSessionId,
  messagesEndRef,
  onNavigateTab,
  onConfirmWhatsApp,
  onConfirmEmail,
  onConfirmAction,
  onResolveConfirmation,
  onOpenManageProviders,
  onSendFeedback,
}) => {
  const reduceMotion = useReduceMotion();

  const revealInitial = reduceMotion ? false : { opacity: 0, y: 8 };
  const revealAnimate = { opacity: 1, y: 0 };
  const revealTransition = { duration: reduceMotion ? 0 : 0.28, ease: 'easeOut' as const };

  return (
    <div className="max-w-3xl mx-auto w-full flex-1 flex flex-col justify-start space-y-6 pb-6">
      {messages.map((msg) => {
        const isUser = msg.sender === 'user';
        if (isUser) {
          return (
            <motion.div
              key={msg.id}
              initial={revealInitial}
              animate={revealAnimate}
              transition={revealTransition}
              className="flex justify-end w-full"
            >
              <div className="max-w-[84%] sm:max-w-[74%] rounded-[22px] px-4 py-3 bg-[var(--ink)] text-[var(--bg)]">
                <div className="text-[15px] leading-[1.35] whitespace-pre-wrap">
                  {msg.text}
                </div>
              </div>
            </motion.div>
          );
        }

        const cleanText = sanitizeChatDisplayText(msg.text);
        const modelLabel = formatDesktopModelLabel(msg.model_used);

        return (
          <motion.div
            key={msg.id}
            initial={revealInitial}
            animate={revealAnimate}
            transition={revealTransition}
            className="w-full flex flex-col space-y-3 pt-1"
          >
            <div className="text-[15px] text-[var(--ink)] leading-[1.45]">
              <FormattedChatMessageText text={cleanText} isUser={false} />
            </div>
            <ChatStructuredCards
              message={msg}
              onNavigateTab={onNavigateTab}
              onConfirmWhatsApp={onConfirmWhatsApp}
              onConfirmEmail={onConfirmEmail}
              onConfirmAction={onConfirmAction}
              onResolveConfirmation={onResolveConfirmation}
            />
            {msg.fallback_notice && (
              <div className="px-3.5 py-2 rounded-2xl bg-[var(--orange-bg)] text-xs text-[var(--orange)] flex items-center justify-between gap-3">
                <span>{msg.fallback_notice}</span>
                <button
                  type="button"
                  onClick={onOpenManageProviders}
                  className="font-semibold underline shrink-0"
                >
                  Gerenciar provedores
                </button>
              </div>
            )}
            <ChatMessageActionBar
              messageText={cleanText}
              timestamp={msg.timestamp}
              modelUsed={modelLabel}
              onFeedback={(rating) =>
                onSendFeedback({
                  message_id: msg.id,
                  session_id: activeSessionId || undefined,
                  rating,
                  content: cleanText,
                  model_name: modelLabel,
                })
              }
            />
          </motion.div>
        );
      })}

      {loading && (
        <div className="w-full pt-2">
          <ChatThinkingIndicator />
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  );
};
