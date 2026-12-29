import React from 'react';
import { X } from 'lucide-react';
import { useInspectorStore } from '@/store/inspectorStore';

export const InspectorPane: React.FC = () => {
  const { open, kind, title, subtitle, payload, closeInspector } = useInspectorStore();

  if (!open) return null;

  const entries = payload ? Object.entries(payload).filter(([, v]) => v !== undefined && v !== null) : [];

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-black/25 xl:hidden"
        onClick={closeInspector}
        aria-hidden="true"
      />
      <aside
        aria-label="Inspetor de detalhes"
        className="fixed right-0 top-0 bottom-0 z-40 w-[340px] max-w-[92vw] xl:static xl:z-auto xl:h-full bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] flex flex-col shrink-0"
      >
        <div className="h-12 px-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {title || 'Detalhes'}
            </h2>
            {subtitle && (
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={closeInspector}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] shrink-0"
            aria-label="Fechar inspetor"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
            {kind}
          </div>

          {entries.length > 0 ? (
            <dl className="space-y-3">
              {entries.map(([key, value]) => (
                <div
                  key={key}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-3 py-2"
                >
                  <dt className="text-[11px] font-mono text-[var(--text-secondary)]">
                    {key}
                  </dt>
                  <dd className="text-xs text-[var(--text-primary)] mt-0.5 break-words">
                    {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              Nenhum detalhe adicional disponível para este item.
            </p>
          )}
        </div>
      </aside>
    </>
  );
};
