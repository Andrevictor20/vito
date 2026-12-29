import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { isResetConfirmationValid } from '@/services/api/chat/memoriesApi';

interface ResetMemoriesConfirmProps {
  onConfirm: (confirmation: string) => Promise<void>;
  onCancel: () => void;
}

export const ResetMemoriesConfirm: React.FC<ResetMemoriesConfirmProps> = ({
  onConfirm,
  onCancel,
}) => {
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isValid = isResetConfirmationValid(confirmation);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(confirmation.trim());
    } catch {
      setError('Não foi possível resetar as memórias. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-4 rounded-2xl border border-red-300 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 space-y-3"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle size={16} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs">
          <p className="font-semibold text-red-700 dark:text-red-300">
            Esta ação apaga permanentemente suas memórias pessoais.
          </p>
          <p className="text-zinc-700 dark:text-zinc-300">
            <strong>Será apagado:</strong> fatos, preferências, episódios, resumos temáticos, embeddings e entidades pessoais.
          </p>
          <p className="text-zinc-600 dark:text-zinc-400">
            <strong>Será preservado:</strong> conversas, agenda, tarefas, finanças, rotinas e memórias de bots.
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
          Digite <span className="font-mono font-bold">RESETAR</span> para confirmar:
        </label>
        <input
          type="text"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          placeholder="RESETAR"
          autoComplete="off"
          className="w-full h-9 px-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#12151A] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-500/40"
        />
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400 font-medium">{error}</p>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="px-3.5 h-8 rounded-lg text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={!isValid || submitting}
          className="px-3.5 h-8 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {submitting ? 'Apagando...' : 'Apagar todas as memórias'}
        </button>
      </div>
    </form>
  );
};
