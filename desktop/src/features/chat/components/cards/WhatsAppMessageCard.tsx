import React, { useEffect, useState } from 'react';
import { ChatWhatsAppMessage } from '@/types';
import { WhatsAppGlyph } from '../ChatCardIcons';
import { formatBRPhoneDisplay } from '@/utils/phoneFormat';

export interface WhatsAppMessageCardProps {
  messageData: ChatWhatsAppMessage;
  onConfirmSend?: (updated: ChatWhatsAppMessage) => void;
  disabled?: boolean;
}

const getInitials = (name?: string): string => {
  if (!name?.trim()) return '?';
  const stopWords = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => !stopWords.has(p.toLowerCase()));
  if (parts.length === 0) return name.trim().slice(0, 1).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

export const WhatsAppMessageCard: React.FC<WhatsAppMessageCardProps> = ({
  messageData,
  onConfirmSend,
  disabled = false,
}) => {
  const [photoError, setPhotoError] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [text, setText] = useState(messageData.message);
  const [status, setStatus] = useState<'draft' | 'ready' | 'sent' | 'cancelled'>(
    messageData.status || 'ready'
  );

  useEffect(() => {
    setPhotoError(false);
  }, [messageData.recipient_photo]);

  const handleSend = () => {
    if (disabled || status === 'sent') return;
    setStatus('sent');
    onConfirmSend?.({ ...messageData, message: text, status: 'sent' });
  };

  const hasPhoto = Boolean(messageData.recipient_photo && !photoError);
  const formattedPhone = formatBRPhoneDisplay(messageData.recipient_phone) || 'WhatsApp';

  return (
    <div className="mt-3 p-4 rounded-2xl bg-white dark:bg-[#12151A] border border-zinc-200 dark:border-[#222730] shadow-sm max-w-lg transition-[color,background-color,border-color,opacity]">
      <div className="flex items-center gap-3">
        <div className="relative w-11 h-11 shrink-0">
          {hasPhoto ? (
            <img
              src={messageData.recipient_photo}
              alt={messageData.recipient_name || 'Contato WhatsApp'}
              onError={() => setPhotoError(true)}
              className="w-11 h-11 rounded-full object-cover ring-1 ring-emerald-500/20"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 font-semibold text-sm flex items-center justify-center ring-1 ring-emerald-500/20">
              {getInitials(messageData.recipient_name)}
            </div>
          )}
          <span className="absolute -bottom-0.5 -right-0.5 w-4.5 h-4.5 rounded-full bg-[#25D366] flex items-center justify-center ring-2 ring-white dark:ring-[#12151A]">
            <WhatsAppGlyph color="#ffffff" size={10} />
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {messageData.recipient_name || 'Contato WhatsApp'}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
            {formattedPhone}
          </div>
        </div>
        {status === 'sent' && (
          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full">
            Enviado
          </span>
        )}
      </div>

      <div className="mt-3">
        {isEditing ? (
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={disabled}
            className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
            rows={3}
          />
        ) : (
          <p className="text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/60 p-2.5 rounded-lg border border-zinc-100 dark:border-zinc-800 select-text">
            {text}
          </p>
        )}
      </div>

      {status !== 'sent' && (
        <div className="mt-3 flex items-center justify-end gap-2">
          {isEditing ? (
            <button
              onClick={() => setIsEditing(false)}
              disabled={disabled}
              className="text-xs px-3 py-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Salvar
            </button>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              disabled={disabled}
              className="text-xs px-3 py-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Editar
            </button>
          )}
          <button
            onClick={handleSend}
            disabled={disabled}
            className="text-xs px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium transition-colors shadow-2xs"
          >
            Enviar Mensagem
          </button>
        </div>
      )}
    </div>
  );
};
