import React from 'react';
import { Monitor, Moon, Smartphone, Sun } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { getInitials } from '@/utils/userInitials';
import { triggerCircularThemeReveal, useReduceMotion } from '@/theme/motion';
import { SessionDevice, WhatsAppStatus } from '@/types';

export function maskIpAddress(ip?: string | null): string {
  const value = (ip ?? '').trim();
  if (!value) return '•••.•••.•••.•••';
  if (value.includes(':')) {
    const parts = value.split(':');
    if (parts.length <= 2) return `${parts[0]}:••••`;
    const head = parts.slice(0, 2).join(':');
    const tail = parts[parts.length - 1];
    return `${head}:••••::${tail}`;
  }
  const octets = value.split('.');
  if (octets.length === 4) {
    return `${octets[0]}.${octets[1]}.•••.${octets[3]}`;
  }
  return '•••.•••.•••.•••';
}

interface SettingsMyVitoTabProps {
  userName?: string | null;
  userEmail?: string | null;
  waStatus: WhatsAppStatus | null;
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  sessions: SessionDevice[];
}

export const SettingsMyVitoTab: React.FC<SettingsMyVitoTabProps> = ({
  userName,
  userEmail,
  waStatus,
  themeMode,
  setThemeMode,
  sessions,
}) => {
  const reduceMotion = useReduceMotion();
  const initials = getInitials(userName);
  const waConnected = Boolean(waStatus?.connected);

  const handleThemeSelect = (
    event: React.MouseEvent<HTMLButtonElement>,
    mode: 'light' | 'dark' | 'system',
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    triggerCircularThemeReveal({
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      applyTheme: () => setThemeMode(mode),
      reduceMotion,
    });
  };

  return (
    <div className="space-y-6">
      <Card padding="lg" className="bg-[var(--bg)] border border-[var(--border-hairline)]">
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-[var(--ink)] text-[var(--bg)] flex items-center justify-center text-xl font-extrabold shrink-0">
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <b className="text-lg block truncate">{userName || 'André Victor'}</b>
            <span className="text-sm text-[var(--muted)] block truncate">
              {userEmail || 'Conta Vito'}
            </span>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold ${
              waConnected
                ? 'bg-[var(--green-bg)] text-[var(--acc)]'
                : 'bg-[var(--surf)] text-[var(--muted)] border border-[var(--border-hairline)]'
            }`}
          >
            {waConnected ? 'WhatsApp verificado' : 'WhatsApp desconectado'}
          </span>
        </div>
      </Card>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Aparência</h3>
          <p className="text-xs text-[var(--muted)]">Escolha como o Vito é exibido neste aparelho</p>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {(
            [
              { id: 'light', label: 'Claro', icon: Sun },
              { id: 'dark', label: 'Escuro', icon: Moon },
              { id: 'system', label: 'Sistema', icon: Monitor },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = themeMode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={(e) => handleThemeSelect(e, t.id)}
                className={`p-4 rounded-2xl border bg-[var(--bg)] flex flex-col items-center gap-2 transition-[color,background-color,border-color] ${
                  active
                    ? 'border-[var(--ink)] text-[var(--ink)]'
                    : 'border-[var(--border-hairline)] text-[var(--muted)] hover:border-[var(--line)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon size={20} />
                <b className="text-sm">{t.label}</b>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Smartphone size={16} className="text-[var(--muted)]" />
          <h3 className="text-sm font-semibold">
            Dispositivos conectados ({sessions.length})
          </h3>
        </div>
        {sessions.length === 0 ? (
          <Card padding="md" className="bg-[var(--bg)] border border-[var(--border-hairline)]">
            <p className="text-xs text-[var(--muted)]">
              Nenhuma sessão ativa registrada no servidor neste momento.
            </p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {sessions.map((s) => (
              <Card
                key={s.id}
                padding="md"
                className="bg-[var(--bg)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <b className="text-sm block truncate">{s.device_name}</b>
                  <span className="text-xs text-[var(--muted)] tabular-nums font-mono">
                    {maskIpAddress(s.ip_address)}
                  </span>
                </div>
                {s.is_current && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--green-bg)] text-[var(--acc)] shrink-0">
                    Este aparelho
                  </span>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
