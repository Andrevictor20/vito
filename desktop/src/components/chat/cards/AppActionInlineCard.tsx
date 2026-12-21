import React, { useState } from 'react';
import { Download, Palette, Settings, SunMoon } from 'lucide-react';
import { ChatCardPayload } from '../../../types';
import { useTheme } from '../../../context/ThemeContext';
import { useMascotSkin } from '../../../context/MascotSkinContext';
import { parseBotSkin } from '../../mascot/mascotPalettes';
import { api } from '../../../services/api';

interface AppActionInlineCardProps {
  card: ChatCardPayload & { data?: Record<string, unknown> };
  onNavigate?: (target: string) => void;
}

export const AppActionInlineCard: React.FC<AppActionInlineCardProps> = ({ card, onNavigate }) => {
  const { setThemeMode } = useTheme();
  const { setSkin } = useMascotSkin();
  const [applied, setApplied] = useState(false);

  const data = (card.data ?? {}) as Record<string, unknown>;
  const action = String(data.action ?? '');

  const handleClick = async () => {
    if (action === 'set_theme') {
      const next = String(data.value ?? 'system') as 'light' | 'dark' | 'system';
      setThemeMode(next);
      setApplied(true);
      return;
    }
    if (action === 'set_mascot_skin') {
      const skinJson = typeof data.skin_json === 'string' ? data.skin_json : '';
      if (skinJson) {
        await setSkin(parseBotSkin({ skin_json: skinJson }));
      }
      setApplied(true);
      return;
    }
    if (action === 'export_data') {
      try {
        const res = await api.store.exportAccountData();
        if (res?.data) {
          const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          const stamp = new Date().toISOString().slice(0, 10);
          a.href = url;
          a.download = `vito-dados-${stamp}.json`;
          a.click();
          URL.revokeObjectURL(url);
          setApplied(true);
        }
      } catch {
        onNavigate?.('settings');
      }
      return;
    }
    if (action === 'open_integration') {
      onNavigate?.('integrations');
      return;
    }
    if (action === 'open_screen') {
      onNavigate?.(String(data.screen ?? 'settings'));
    }
  };

  return (
    <div className="flex items-center gap-3 p-3 rounded-2xl border border-[var(--line)] bg-[var(--surf)] mt-2">
      <div className="w-9 h-9 rounded-xl bg-[var(--bg)] flex items-center justify-center shrink-0">
        {action === 'set_theme' ? (
          <SunMoon size={18} />
        ) : action === 'set_mascot_skin' ? (
          <Palette size={18} />
        ) : action === 'export_data' ? (
          <Download size={18} />
        ) : (
          <Settings size={18} />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold truncate">{card.title}</div>
        {card.subtitle && (
          <div className="text-xs text-[var(--muted)] truncate">{card.subtitle}</div>
        )}
      </div>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 transition shrink-0"
      >
        {applied ? 'Aplicado' : card.action_label || 'Abrir'}
      </button>
    </div>
  );
};
