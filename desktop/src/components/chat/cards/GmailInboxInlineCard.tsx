import React from 'react';
import { ChatCardPayload } from '../../../types';
import { MailIcon } from '../ChatCardIcons';

export interface GmailInboxEmailItem {
  from?: string;
  subject?: string;
  snippet?: string;
  date?: string;
}

export interface GmailInboxCardProps {
  card: ChatCardPayload;
}

function parseEmailItems(raw: unknown): GmailInboxEmailItem[] {
  if (!Array.isArray(raw)) return [];
  const out: GmailInboxEmailItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    out.push({
      from: typeof rec.from === 'string' ? rec.from.trim() : undefined,
      subject: typeof rec.subject === 'string' ? rec.subject.trim() : undefined,
      snippet: typeof rec.snippet === 'string' ? rec.snippet.trim() : undefined,
      date: typeof rec.date === 'string' ? rec.date.trim() : undefined,
    });
    if (out.length >= 5) break;
  }
  return out;
}

export const GmailInboxCard: React.FC<GmailInboxCardProps> = ({ card }) => {
  const emails = parseEmailItems(card.data?.emails);
  const count = typeof card.data?.count === 'number' ? card.data.count : emails.length;

  return (
    <div className="mt-3 p-4 rounded-2xl bg-white dark:bg-[#12151A] border border-zinc-200 dark:border-[#222730] shadow-sm max-w-lg">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/40 flex items-center justify-center shrink-0">
          <MailIcon color="#ef4444" size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[10px] font-bold tracking-wider text-red-600 dark:text-red-400">
            GMAIL · CAIXA DE ENTRADA
          </div>
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {card.title || 'Últimos e-mails'}
          </div>
        </div>
        {count > 0 && (
          <span className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-2.5 py-0.5 rounded-full tabular-nums">
            {count}
          </span>
        )}
      </div>

      {emails.length > 0 ? (
        <div className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
          {emails.map((email, idx) => (
            <div key={`${email.from || 'mail'}-${email.subject || idx}-${idx}`} className="py-2.5 first:pt-1 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {email.from || 'Remetente desconhecido'}
                </span>
                {email.date && (
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0 tabular-nums">
                    {email.date}
                  </span>
                )}
              </div>
              <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate mt-0.5">
                {email.subject || 'Sem assunto'}
              </div>
              {email.snippet && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-0.5">
                  {email.snippet}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        card.subtitle && (
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{card.subtitle}</p>
        )
      )}
    </div>
  );
};
