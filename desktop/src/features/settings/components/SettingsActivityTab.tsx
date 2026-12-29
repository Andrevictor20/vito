import React from 'react';
import { SessionDevice } from '@/types';
import { maskIpAddress } from './SettingsMyVitoTab';

interface ActivityEntry {
  id: string;
  dateLabel: string;
  title: string;
  detail: string;
  tag?: string;
}

interface SettingsActivityTabProps {
  sessions: SessionDevice[];
  autonomyMode: 'assisted' | 'proactive';
  preferredVoice: string;
  personaStyle: string;
}

function formatShortDate(raw?: string): string {
  if (!raw) return 'Ativo';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return 'Ativo';
  return parsed.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const SettingsActivityTab: React.FC<SettingsActivityTabProps> = ({
  sessions,
  autonomyMode,
  preferredVoice,
  personaStyle,
}) => {
  const entries: ActivityEntry[] = [];

  sessions.forEach((s) => {
    entries.push({
      id: `session-${s.id}`,
      dateLabel: formatShortDate(s.created_at),
      title: s.device_name || 'Sessão ativa',
      detail: `Endereço ${maskIpAddress(s.ip_address)}${s.is_current ? ' · sessão atual' : ''}`,
      tag: s.is_current ? 'Atual' : 'Dispositivo',
    });
  });

  entries.push({
    id: 'ai-config-current',
    dateLabel: 'Configuração',
    title: 'Preferências de IA e voz',
    detail: `Modo ${autonomyMode === 'proactive' ? 'Proativo' : 'Assistido'} · Voz ${preferredVoice} · Estilo ${personaStyle}`,
    tag: 'IA & Voz',
  });

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight">Atividade</h2>
        <p className="text-xs text-[var(--muted)]">
          Histórico de sessões ativas e configuração atual da sua conta
        </p>
      </div>

      {entries.length === 0 ? (
        <div className="py-12 text-center rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg)]">
          <p className="text-sm font-medium text-[var(--ink)]">Nenhuma atividade recente</p>
          <p className="text-xs text-[var(--muted)] mt-1">
            Novas sessões e alterações aparecerão aqui automaticamente.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg)] px-5">
          {entries.map((entry, idx) => (
            <div
              key={entry.id}
              className={`flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-6 py-4 ${
                idx < entries.length - 1 ? 'border-b border-[var(--border-hairline)]' : ''
              }`}
            >
              <div className="w-28 shrink-0 text-xs text-[var(--muted)] tabular-nums pt-0.5">
                {entry.dateLabel}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <b className="text-sm text-[var(--ink)]">{entry.title}</b>
                  {entry.tag && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--surf)] text-[var(--muted)] border border-[var(--border-hairline)]">
                      {entry.tag}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--muted)]">{entry.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
