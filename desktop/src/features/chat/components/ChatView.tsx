import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useUIStore } from '@/store/uiStore';
import { useAiProviders, useChat } from '@/hooks';
import type { AiReasoningEffort, ChatMessage, ConversationSession } from '@/types';
import {
  buildDesktopAssistantMessage,
  applyDesktopConfirmationResolution,
  mergeDesktopSessionMessages,
  saveDesktopSessionMessages,
} from '@/utils/chatCardExtractors';
import { handleAssistantSideEffects } from '@/hooks/chatMessageEffects';
import { getResolvedModelDisplay, resolveModelRef } from '@/features/settings/components/ai/aiProvidersCatalog';
import { ModelPickerModal } from '@/features/settings/components/ai/ModelPickerModal';
import { VitoMascot } from '@/components/common/VitoMascot';
import { ChatHistoryPanel } from './ChatHistoryPanel';
import { ChatIdeasDeck } from './ChatIdeasDeck';
import { ChatInputDock } from './ChatInputDock';
import { ChatMessagesStream } from './ChatMessagesStream';
import { ChatTodayRail } from './ChatTodayRail';
import type { FocusMode } from './FocusMenu';

const HERO_STATES = ['gentleman', 'happy', 'curious', 'dance', 'idle'] as const;

interface ChatViewProps {
  initialPrompt?: string;
  initialBotId?: string;
  onNavigateTab?: (tab: string) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({ initialPrompt, initialBotId, onNavigateTab }) => {
  const { user } = useAuth();
  const {
    conversations,
    setConversations,
    activeSessionId,
    setActiveSessionId,
    loadSessions,
    loadSessionWithMessages,
    deleteChatSession,
    askAssistant,
    confirmAssistantAction,
    syncChatSession,
    sendMessageFeedback,
    togglePinConversation,
  } = useChat({ currentUserId: user?.id });

  const todayRailOpen = useUIStore((s) => s.todayRailOpen);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [thinkMore, setThinkMore] = useState(false);
  const [threadModelPref, setThreadModelPref] = useState<string | null>(null);
  const [threadEffortPref, setThreadEffortPref] = useState<AiReasoningEffort>('auto');
  const [modelToast, setModelToast] = useState('');
  const [heroIndex, setHeroIndex] = useState(0);
  const activeBotIdRef = useRef<string | undefined>(initialBotId);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { modelGroups, preferences, resolvedDefaultRef, updateThreadModel } = useAiProviders();

  const resolvedChatModelRef = useMemo(
    () => resolveModelRef([threadModelPref, resolvedDefaultRef], modelGroups),
    [threadModelPref, resolvedDefaultRef, modelGroups]
  );

  const resolvedChatModelDisplay = useMemo(
    () => getResolvedModelDisplay(resolvedChatModelRef, modelGroups),
    [resolvedChatModelRef, modelGroups]
  );

  const openManageProviders = useCallback(() => {
    onNavigateTab?.('settings');
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('vito:open-settings-tab', { detail: 'ia' }));
      }, 0);
    }
  }, [onNavigateTab]);

  const showModelToast = useCallback((msg: string) => {
    setModelToast(msg);
    setTimeout(() => setModelToast(''), 3000);
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, scrollToBottom]);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      if (initialBotId) {
        setActiveSessionId('');
        setMessages([]);
        activeBotIdRef.current = initialBotId;
        void handleSendPrompt(initialPrompt.trim(), null, { newThread: true, botId: initialBotId });
        return;
      }
      activeBotIdRef.current = undefined;
      void handleSendPrompt(initialPrompt.trim(), null);
    }
  }, [initialPrompt, initialBotId]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleSelectConversation = async (id: string) => {
    activeBotIdRef.current = undefined;
    setActiveSessionId(id);
    try {
      const detailed = await loadSessionWithMessages(id);
      if (detailed?.messages) {
        setMessages(mergeDesktopSessionMessages(user?.id, id, detailed.messages));
      }
      if (detailed?.session) {
        setThreadModelPref(detailed.session.model_pref || null);
        setThreadEffortPref(
          (detailed.session.effort_pref as AiReasoningEffort) || preferences.default_effort
        );
      }
    } catch (err) {
      console.error('Erro ao carregar conversa:', err);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    if (!confirm('Deseja excluir esta conversa do histórico?')) return;
    try {
      await deleteChatSession(id);
      if (activeSessionId === id) {
        handleStartNewChat();
      }
    } catch (err) {
      console.error('Erro ao excluir conversa:', err);
    }
  };

  const handleSendPrompt = async (
    textToSend: string,
    focus: FocusMode | null = null,
    opts?: { newThread?: boolean; botId?: string }
  ) => {
    if (!textToSend.trim() || loading) return;

    const baseMessages = opts?.newThread ? [] : messages;
    const threadIdToSend = opts?.newThread ? undefined : activeSessionId;
    const botIdToSend = opts?.botId ?? activeBotIdRef.current;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toISOString(),
    };

    setMessages([...baseMessages, userMsg]);
    setLoading(true);

    try {
      const historyPayload = baseMessages.slice(-8).map((m) => ({ role: m.sender === 'user' ? 'user' : 'assistant', content: m.text }));
      const contextPayload: Record<string, unknown> = {
        history: historyPayload,
        ...(threadIdToSend ? { thread_id: threadIdToSend } : {}),
        ...(botIdToSend ? { bot_id: botIdToSend } : {}),
        ...(threadModelPref ? { model_pref: threadModelPref } : {}),
        ...(thinkMore ? { effort_override: 'high' } : {}),
        ...(threadEffortPref && threadEffortPref !== 'auto' ? { effort_pref: threadEffortPref } : {}),
        ...(focus ? { focus_mode: focus.id, system_instruction_override: `Foco ativo do usuário: ${focus.title} - ${focus.description}.` } : {}),
      };
      const res = await askAssistant(textToSend, contextPayload);
      const vitoMsg = buildDesktopAssistantMessage(res, 'Instrução recebida e processada com sucesso.', textToSend);
      const updated = [...baseMessages, userMsg, vitoMsg];
      setMessages(updated);
      const newSession: ConversationSession = {
        id: threadIdToSend || `session-${Date.now()}`,
        title: textToSend.slice(0, 36) + (textToSend.length > 36 ? '...' : ''),
        preview: vitoMsg.text.slice(0, 50),
        timestamp: new Date().toISOString(),
      };
      if (!threadIdToSend) {
        setActiveSessionId(newSession.id);
        setConversations((prev) => [newSession, ...prev]);
      }

      saveDesktopSessionMessages(user?.id, newSession.id, updated);
      await syncChatSession(newSession, updated);
      handleAssistantSideEffects(res);
    } catch (err: unknown) {
      const messageText =
        err instanceof Error ? err.message : 'Verifique sua conexão.';
      const errorMsg: ChatMessage = {
        id: `vito-error-${Date.now()}`,
        sender: 'vito',
        text: `Desculpe, ocorreu uma instabilidade ao conectar ao servidor: ${messageText}`,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmEmail = (updated: { recipient_email: string; subject: string; body: string }) => {
    void handleSendPrompt(
      `Enviar e-mail para ${updated.recipient_email} com assunto "${updated.subject}": "${updated.body}"`,
      null
    );
  };

  const handleConfirmWhatsApp = (updated: { recipient_name: string; message: string }) => {
    void handleSendPrompt(`Enviar mensagem WhatsApp para ${updated.recipient_name}: "${updated.message}"`, null);
  };

  const handleResolveConfirmation = async (messageId: string, pendingId: string, reject: boolean, inputs?: Record<string, unknown>) => {
    const res = await confirmAssistantAction(pendingId, { reject, threadId: activeSessionId || undefined, confirmInputs: inputs });
    const nextList = applyDesktopConfirmationResolution(messages, messageId, reject, res, () =>
      buildDesktopAssistantMessage(res, reject ? 'Ação cancelada.' : 'Ação concluída com sucesso.')
    );
    setMessages(nextList);
    const sid = activeSessionId || res.thread_id || '';
    if (sid) {
      saveDesktopSessionMessages(user?.id, sid, nextList);
      const previewText = nextList.length > messages.length
        ? nextList[nextList.length - 1].text
        : (res.reply || res.message || (reject ? 'Ação cancelada.' : 'Ação concluída com sucesso.'));
      void syncChatSession(
        { id: sid, title: 'Conversa', preview: previewText.slice(0, 50), timestamp: new Date().toISOString() },
        nextList
      );
    }
    handleAssistantSideEffects(res);
  };

  const handleStartNewChat = useCallback(() => {
    activeBotIdRef.current = undefined;
    setActiveSessionId('');
    setMessages([]);
    setThreadModelPref(null);
    setThreadEffortPref(preferences.default_effort);
  }, [preferences.default_effort, setActiveSessionId]);

  useEffect(() => {
    const onNew = () => handleStartNewChat();
    window.addEventListener('vito:new-chat', onNew);
    return () => window.removeEventListener('vito:new-chat', onNew);
  }, [handleStartNewChat]);

  const firstName = (user?.name || 'você').trim().split(/\s+/)[0].toLowerCase();
  const todaySummary = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
  const currentHeroState = loading ? 'thinking' : HERO_STATES[heroIndex];

  return (
    <div className="flex-1 h-full flex bg-[var(--bg-surface)] text-[var(--ink)] overflow-hidden select-none">
      {historyOpen && (
        <ChatHistoryPanel
          conversations={conversations}
          activeSessionId={activeSessionId}
          onSelectConversation={handleSelectConversation}
          onDeleteConversation={handleDeleteConversation}
          onTogglePin={togglePinConversation}
          onNewChat={handleStartNewChat}
        />
      )}

      <div className="flex-1 flex flex-col h-full overflow-hidden relative min-w-0">
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 scroll-smooth flex flex-col">
          {messages.length === 0 ? (
            <div className="max-w-[760px] mx-auto my-auto w-full flex flex-col gap-6 py-4 vito-hero-in">
              <div className="flex items-center gap-4">
                <button
                  id="chero-rig"
                  type="button"
                  onClick={() => setHeroIndex((prev) => (prev + 1) % HERO_STATES.length)}
                  className="v5-press p-1 rounded-[22px] focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
                  aria-label="Interagir com o mascote Vito"
                >
                  {React.createElement(
                    VitoMascot as unknown as React.ComponentType<Record<string, unknown>>,
                    {
                      size: 72,
                      animated: true,
                      state: currentHeroState,
                      interactiveParts: false,
                    }
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[28px] sm:text-[30px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[var(--text-primary)]">
                    Oi, {firstName}.
                  </h2>
                  <p className="text-[15px] text-[var(--text-secondary)] mt-1 capitalize">
                    {todaySummary} · Como posso ajudar hoje?
                  </p>
                </div>
                <button
                  id="c-menu"
                  type="button"
                  onClick={() => setHistoryOpen((prev) => !prev)}
                  className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-[11px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]"
                  title={historyOpen ? 'Ocultar histórico' : 'Ver histórico'}
                >
                  <History size={14} />
                  <span>{historyOpen ? 'Ocultar' : 'Histórico'}</span>
                </button>
              </div>

              <ChatIdeasDeck
                onUseIdea={(prompt) => void handleSendPrompt(prompt, null)}
                disabled={loading}
              />
            </div>
          ) : (
            <div className="max-w-[760px] mx-auto w-full flex-1 flex flex-col">
              <div className="flex justify-end mb-2">
                <button
                  id="c-menu"
                  type="button"
                  onClick={() => setHistoryOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <History size={13} />
                  <span>Histórico</span>
                </button>
              </div>
              <ChatMessagesStream
                messages={messages}
                loading={loading}
                activeSessionId={activeSessionId}
                messagesEndRef={messagesEndRef}
                onNavigateTab={onNavigateTab}
                onConfirmWhatsApp={handleConfirmWhatsApp}
                onConfirmEmail={handleConfirmEmail}
                onConfirmAction={(pendingID) => void handleSendPrompt(`confirmar ${pendingID}`)}
                onResolveConfirmation={handleResolveConfirmation}
                onOpenManageProviders={openManageProviders}
                onSendFeedback={(payload) => void sendMessageFeedback(payload).catch(() => {})}
              />
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 bg-transparent shrink-0">
          <div className="max-w-[760px] mx-auto w-full">
            {modelToast && (
              <div className="mb-2 px-3.5 py-1.5 rounded-full bg-[var(--ink)] text-[var(--bg)] text-xs font-medium inline-block">
                {modelToast}
              </div>
            )}
            <ChatInputDock
              onSendMessage={(text, focus) => void handleSendPrompt(text, focus)}
              loading={loading}
              modelName={resolvedChatModelDisplay.model.name}
              modelColor={resolvedChatModelDisplay.color}
              onOpenModelPicker={() => setModelPickerOpen(true)}
              thinkMore={thinkMore}
              onToggleThinkMore={() => setThinkMore((prev) => !prev)}
            />
          </div>
        </div>
      </div>

      {todayRailOpen && (
        <ChatTodayRail
          onAskVito={(prompt) => void handleSendPrompt(prompt, null)}
          onNavigateTab={onNavigateTab}
        />
      )}

      <ModelPickerModal
        isOpen={modelPickerOpen}
        onClose={() => setModelPickerOpen(false)}
        scope="Esta conversa"
        allowInherit={true}
        selectedModel={threadModelPref}
        selectedEffort={threadEffortPref}
        inheritedModel={resolvedDefaultRef}
        groups={modelGroups}
        onSelectModel={async (modelRef) => {
          setThreadModelPref(modelRef);
          if (activeSessionId) {
            try {
              await updateThreadModel(activeSessionId, modelRef || '', threadEffortPref);
            } catch {
              // Mantém preferência local na sessão
            }
          }
          if (modelRef) {
            const disp = getResolvedModelDisplay(modelRef, modelGroups);
            showModelToast(`Próximas mensagens usam ${disp.model.name}`);
          } else {
            showModelToast('Voltou ao modelo padrão');
          }
        }}
        onSelectEffort={async (effort) => {
          setThreadEffortPref(effort);
          if (activeSessionId) {
            try {
              await updateThreadModel(activeSessionId, threadModelPref || '', effort);
            } catch {
              // Ignora erro transitório
            }
          }
        }}
        onManageProviders={openManageProviders}
      />
    </div>
  );
};
