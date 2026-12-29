import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { useUIStore } from '@/store/uiStore';

interface ShortcutGroup {
  title: string;
  items: Array<{ label: string; keys: string[] }>;
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Geral',
    items: [
      { label: 'Abrir paleta de comandos', keys: ['⌘/Ctrl', 'K'] },
      { label: 'Recolher / expandir sidebar', keys: ['⌘/Ctrl', 'B'] },
      { label: 'Abrir mini chat do Vito', keys: ['⌘/Ctrl', 'J'] },
      { label: 'Nova conversa', keys: ['⌘/Ctrl', 'N'] },
      { label: 'Abrir Você / configurações', keys: ['⌘/Ctrl', ','] },
      { label: 'Mostrar atalhos', keys: ['?'] },
      { label: 'Fechar overlay ativo', keys: ['Esc'] },
    ],
  },
  {
    title: 'Navegação (sequência G)',
    items: [
      { label: 'Vito (Conversa)', keys: ['G', 'H'] },
      { label: 'Planos', keys: ['G', 'P'] },
      { label: 'Colaborações', keys: ['G', 'C'] },
      { label: 'Rotinas', keys: ['G', 'R'] },
      { label: 'Finanças', keys: ['G', 'F'] },
      { label: 'Integrações', keys: ['G', 'I'] },
      { label: 'Você', keys: ['G', 'V'] },
      { label: 'Resumos da semana', keys: ['G', 'S'] },
      { label: 'Notificações', keys: ['G', 'N'] },
    ],
  },
];

export const ShortcutsDialog: React.FC = () => {
  const open = useUIStore((s) => s.shortcutsOpen);
  const setOpen = useUIStore((s) => s.setShortcutsOpen);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Atalhos de teclado</DialogTitle>
          <DialogDescription>
            Navegue pelo Vito sem tirar as mãos do teclado.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 sm:grid-cols-2 pt-2">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
                {group.title}
              </h3>
              <ul className="space-y-1.5">
                {group.items.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-2 text-xs text-[var(--text-primary)]"
                  >
                    <span className="truncate">{item.label}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-1.5 py-0.5 rounded bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] font-mono text-[10px] text-[var(--text-secondary)]"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
};
