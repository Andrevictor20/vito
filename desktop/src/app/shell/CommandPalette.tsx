import React, { useMemo, useState } from 'react';
import { Command } from 'cmdk';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Calendar,
  Keyboard,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Puzzle,
  Search,
  Sparkles,
  Sun,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/Dialog';
import { useUIStore } from '@/store/uiStore';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import { triggerCircularThemeReveal, useReduceMotion } from '@/theme/motion';

interface PaletteAction {
  id: string;
  group: 'Navegação' | 'Ações rápidas' | 'Aparência' | 'Conta';
  label: string;
  description: string;
  shortcut?: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  onSelect: () => void;
}

export const CommandPalette: React.FC = () => {
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();
  const { logout } = useAuth();
  const reduceMotion = useReduceMotion();

  const open = useUIStore((s) => s.commandPaletteOpen);
  const setOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const queueChatPrompt = useUIStore((s) => s.queueChatPrompt);
  const selectSession = useUIStore((s) => s.selectSession);
  const toggleMiniChat = useUIStore((s) => s.toggleMiniChat);
  const setShortcutsOpen = useUIStore((s) => s.setShortcutsOpen);

  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('nav-conversa');

  const closeAndRun = (fn: () => void) => {
    setOpen(false);
    setQuery('');
    fn();
  };

  const askVito = (prompt: string) => {
    const clean = prompt.trim();
    if (!clean) return;
    closeAndRun(() => {
      queueChatPrompt(clean);
      navigate('/conversa');
    });
  };

  const actions = useMemo<PaletteAction[]>(
    () => [
      { id: 'nav-conversa', group: 'Navegação', label: 'Vito', description: 'Abrir conversa principal com o Vito.', shortcut: 'G H', icon: MessageSquare, onSelect: () => navigate('/conversa') },
      { id: 'nav-planos', group: 'Navegação', label: 'Planos', description: 'Ver agenda, tarefas, booking e resumos.', shortcut: 'G P', icon: Calendar, onSelect: () => navigate('/planos') },
      { id: 'nav-colaboracoes', group: 'Navegação', label: 'Colaborações', description: 'Acompanhar convites, votações e espaços compartilhados.', shortcut: 'G C', icon: Users, onSelect: () => navigate('/colaboracoes') },
      { id: 'nav-rotinas', group: 'Navegação', label: 'Rotinas', description: 'Gerenciar automações e aprovações pendentes.', shortcut: 'G R', icon: Sparkles, onSelect: () => navigate('/rotinas') },
      { id: 'nav-financas', group: 'Navegação', label: 'Finanças', description: 'Consultar saldo, cartões, faturas e metas.', shortcut: 'G F', icon: Wallet, onSelect: () => navigate('/financas') },
      { id: 'nav-integracoes', group: 'Navegação', label: 'Integrações', description: 'Conectar contas e serviços externos.', shortcut: 'G I', icon: Puzzle, onSelect: () => navigate('/integracoes') },
      { id: 'nav-voce', group: 'Navegação', label: 'Você', description: 'Preferências, perfil e segurança da conta.', shortcut: 'G V', icon: User, onSelect: () => navigate('/voce') },
      { id: 'nav-resumos', group: 'Navegação', label: 'Resumos da semana', description: 'Abrir resumos executivos dentro de Planos.', shortcut: 'G S', icon: BarChart3, onSelect: () => navigate('/planos?tab=resumos') },
      { id: 'nav-notifs', group: 'Navegação', label: 'Notificações', description: 'Ver alertas, aprovações e atualizações recentes.', shortcut: 'G N', icon: Bell, onSelect: () => navigate('/notificacoes') },
      { id: 'act-new-chat', group: 'Ações rápidas', label: 'Nova conversa', description: 'Iniciar uma conversa limpa com o Vito.', shortcut: '⌘ N', icon: Plus, onSelect: () => { selectSession(null); navigate('/conversa'); window.dispatchEvent(new CustomEvent('vito:new-chat')); } },
      { id: 'act-mini-chat', group: 'Ações rápidas', label: 'Abrir Mini Chat', description: 'Alternar painel flutuante rápido do Vito.', shortcut: '⌘ J', icon: MessageSquare, onSelect: () => toggleMiniChat() },
      { id: 'act-shortcuts', group: 'Ações rápidas', label: 'Atalhos de teclado', description: 'Exibir guia rápido de atalhos.', shortcut: '?', icon: Keyboard, onSelect: () => setShortcutsOpen(true) },
      { id: 'app-theme', group: 'Aparência', label: isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro', description: 'Alternar aparência visual do aplicativo.', icon: isDark ? Sun : Moon, onSelect: () => triggerCircularThemeReveal({ clientX: window.innerWidth / 2, clientY: window.innerHeight / 2, applyTheme: toggleTheme, reduceMotion }) },
      { id: 'acc-logout', group: 'Conta', label: 'Sair da conta', description: 'Encerrar a sessão atual neste dispositivo.', icon: LogOut, onSelect: () => { void logout(); } },
    ],
    [isDark, logout, navigate, reduceMotion, selectSession, setShortcutsOpen, toggleMiniChat, toggleTheme]
  );

  const selected = actions.find((a) => a.id === selectedId) || actions[0];
  const groups: Array<PaletteAction['group']> = ['Navegação', 'Ações rápidas', 'Aparência', 'Conta'];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <DialogContent
        hideCloseButton
        className="max-w-2xl p-0 gap-0 overflow-hidden rounded-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
      >
        <DialogTitle className="sr-only">Paleta de comandos</DialogTitle>
        <Command
          value={selectedId}
          onValueChange={setSelectedId}
          className="flex flex-col"
          onKeyDown={(e) => {
            if (e.key === 'Tab' && query.trim()) {
              e.preventDefault();
              askVito(query);
            }
          }}
        >
          <div className="flex items-center gap-2.5 px-4 h-12 border-b border-[var(--border-hairline)]">
            <Search size={16} className="text-[var(--text-secondary)] shrink-0" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder="Buscar comandos, telas ou perguntar ao Vito..."
              className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => askVito(query)}
              disabled={!query.trim()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] text-[11px] font-medium text-[var(--text-primary)] disabled:opacity-40 shrink-0"
            >
              <span>Perguntar ao Vito</span>
              <kbd className="font-mono text-[10px] text-[var(--text-secondary)]">Tab</kbd>
            </button>
          </div>

          <div className="grid md:grid-cols-[1.2fr_0.8fr] min-h-[280px] max-h-[380px]">
            <Command.List className="overflow-y-auto p-2 border-r border-[var(--border-hairline)]">
              <Command.Empty className="py-8 text-center text-xs text-[var(--text-secondary)]">
                Nenhum comando encontrado. Pressione Tab para perguntar ao Vito.
              </Command.Empty>
              {groups.map((group) => (
                <Command.Group
                  key={group}
                  heading={group}
                  className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-[var(--text-secondary)]"
                >
                  {actions
                    .filter((a) => a.group === group)
                    .map((item) => {
                      const Icon = item.icon;
                      return (
                        <Command.Item
                          key={item.id}
                          value={item.id}
                          keywords={[item.label, item.description, item.group]}
                          onSelect={() => closeAndRun(item.onSelect)}
                          className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-[var(--text-primary)] cursor-pointer data-[selected=true]:bg-[var(--bg-surface-alt)]"
                        >
                          <Icon size={15} className="text-[var(--text-secondary)] shrink-0" />
                          <span className="flex-1 truncate font-medium">{item.label}</span>
                          {item.shortcut && (
                            <kbd className="text-[10px] font-mono text-[var(--text-secondary)]">
                              {item.shortcut}
                            </kbd>
                          )}
                        </Command.Item>
                      );
                    })}
                </Command.Group>
              ))}
            </Command.List>

            <div className="hidden md:flex flex-col justify-between p-5 bg-[var(--bg-surface-alt)]">
              {selected && (
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-primary)]">
                    <selected.icon size={18} />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                      {selected.group}
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {selected.label}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {selected.description}
                    </p>
                  </div>
                </div>
              )}
              {selected?.shortcut && (
                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]">
                  <span>Atalho</span>
                  <kbd className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-[10px] text-[var(--text-primary)]">
                    {selected.shortcut}
                  </kbd>
                </div>
              )}
            </div>
          </div>

          <div className="px-4 h-9 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] flex items-center gap-3 text-[11px] font-mono text-[var(--text-secondary)]">
            <span>↑↓ Navegar</span>
            <span>↵ Executar</span>
            <span>Tab Perguntar ao Vito</span>
            <span>Esc Fechar</span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
};
