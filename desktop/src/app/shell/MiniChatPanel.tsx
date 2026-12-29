import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Maximize2, Send, X } from 'lucide-react';
import { api } from '@/services/api';
import type { ChatMessage } from '@/types';
import { useUIStore } from '@/store/uiStore';
import { VitoMascot } from '@/components/common/VitoMascot';
import { FormattedChatMessageText } from '@/features/chat/components/FormattedChatMessageText';
import { ChatThinkingIndicator } from '@/features/chat/components/ChatThinkingIndicator';
import { buildDesktopAssistantMessage } from '@/utils/chatCardExtractors';
import { handleAssistantSideEffects } from '@/hooks/chatMessageEffects';

export const MiniChatPanel: React.FC = () => {
  const navigate = useNavigate();
  const open = useUIStore((s) => s.miniChatOpen);
  const setOpen = useUIStore((s) => s.setMiniChatOpen);
  const queueChatPrompt = useUIStore((s) => s.queueChatPrompt);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && messages.length > 0) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages, loading]);

  if (!open) return null;

  const handleSend = async (raw: string) => {
    const text = raw.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setLoading(true);

    try {
      const res = await api.askAssistant(text, {
        history: messages.slice(-6).map((m) => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          content: m.text,
        })),
      });
      const vitoMsg = buildDesktopAssistantMessage(res, 'Instrução recebida.', text);
      setMessages((prev) => [...prev, vitoMsg]);
      handleAssistantSideEffects(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verifique sua conexão.';
      setMessages((prev) => [
        ...prev,
        {
          id: `vito-error-${Date.now()}`,
          sender: 'vito',
          text: `Erro ao conectar: ${msg}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleExpand = () => {
    const draft = inputValue.trim();
    if (draft) queueChatPrompt(draft);
    setOpen(false);
    navigate('/conversa');
  };

  return (
    <section
      aria-label="Mini chat do Vito"
      className="fixed bottom-12 right-5 z-50 w-[400px] max-w-[calc(100vw-2rem)] h-[520px] max-h-[calc(100vh-6rem)] rounded-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-floating)] flex flex-col overflow-hidden"
    >
      <header className="h-12 px-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <VitoMascot size={24} animated={false} />
          <span className="text-sm font-semibold text-[var(--text-primary)] lowercase">vito</span>
          <span className="w-2 h-2 rounded-full bg-[var(--emerald)]" aria-hidden="true" />
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleExpand}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            title="Expandir para /conversa"
            aria-label="Expandir para conversa completa"
          >
            <Maximize2 size={15} />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            title="Fechar (Esc)"
            aria-label="Fechar mini chat"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-[var(--text-secondary)]">
            <VitoMascot size={40} animated={false} />
            <p className="text-xs max-w-[240px]">
              Pergunte rápido ao Vito ou pressione <kbd className="font-mono">⌘J</kbd> para fechar.
            </p>
          </div>
        ) : (
          messages.map((m) =>
            m.sender === 'user' ? (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl px-3 py-2 text-xs bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-[var(--text-primary)] whitespace-pre-wrap">
                  {m.text}
                </div>
              </div>
            ) : (
              <div key={m.id} className="text-xs leading-relaxed text-[var(--text-primary)]">
                <FormattedChatMessageText text={m.text} isUser={false} />
              </div>
            )
          )
        )}
        {loading && <ChatThinkingIndicator />}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend(inputValue);
        }}
        className="p-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] flex items-end gap-2 shrink-0"
      >
        <textarea
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend(inputValue);
            }
          }}
          rows={1}
          placeholder="Pergunte ao Vito..."
          disabled={loading}
          className="flex-1 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none resize-none"
        />
        <button
          type="submit"
          disabled={!inputValue.trim() || loading}
          className="w-8 h-8 rounded-full bg-[var(--text-primary)] text-[var(--bg-surface)] flex items-center justify-center disabled:opacity-40 shrink-0"
          aria-label="Enviar mensagem"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
        </button>
      </form>
    </section>
  );
};
