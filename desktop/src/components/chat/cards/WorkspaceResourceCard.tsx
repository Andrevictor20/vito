import React from 'react';
import { ExternalLink, FileText, Image as ImageIcon, Table2 } from 'lucide-react';
import type { ChatCardPayload } from '../../../types';

interface WorkspaceResourceCardProps {
  card: ChatCardPayload;
}

function isSafeExternalURL(raw?: string): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function isSafeImageSrc(raw?: string): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('data:image/');
}

export const WorkspaceResourceCard: React.FC<WorkspaceResourceCardProps> = ({ card }) => {
  const isSheets = card.type === 'gsheets';
  const isImage = card.type === 'image';
  const targetUrl = card.action_value;

  const badge = isImage ? 'IMAGEM BYOK' : isSheets ? 'GOOGLE SHEETS' : 'GOOGLE DOCS';
  const Icon = isImage ? ImageIcon : isSheets ? Table2 : FileText;
  const iconColor = isImage ? 'text-purple-500' : isSheets ? 'text-emerald-600' : 'text-blue-600';

  return (
    <div className="mt-3 rounded-[20px] bg-white dark:bg-[#12151A] border border-zinc-200 dark:border-[#222730] p-4 shadow-sm space-y-3">
      {isImage && isSafeImageSrc(targetUrl) && (
        <img
          src={targetUrl}
          alt={card.title || 'Imagem gerada pelo Vito'}
          className="w-full max-h-72 object-cover rounded-xl border border-zinc-200 dark:border-[#222730]"
        />
      )}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-[#181C22] flex items-center justify-center shrink-0">
            <Icon size={20} className={iconColor} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
              {badge}
            </span>
            <h4 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
              {card.title || badge}
            </h4>
            {card.subtitle && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">{card.subtitle}</p>
            )}
          </div>
        </div>
        {isSafeExternalURL(targetUrl) && (
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold shrink-0 hover:opacity-90"
          >
            <span>{card.action_label || 'Abrir'}</span>
            <ExternalLink size={13} />
          </a>
        )}
      </div>
    </div>
  );
};
