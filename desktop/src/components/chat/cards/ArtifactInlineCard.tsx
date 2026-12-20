import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, Maximize2, X } from 'lucide-react';
import type { ChatCardPayload } from '../../../types';

interface ArtifactInlineCardProps {
  card: ChatCardPayload;
}

function buildArtifactHTML(kind: string, code: string, title: string): string {
  const trimmed = code.trim();
  if (kind === 'html') {
    if (/<html[\s>]/i.test(trimmed) || /<!doctype html/i.test(trimmed)) {
      return trimmed;
    }
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#fff;color:#0f172a}</style></head><body>${trimmed}</body></html>`;
  }
  if (kind === 'svg') {
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%;max-height:100%}</style></head><body>${trimmed}</body></html>`;
  }
  const escaped = trimmed.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:ui-monospace,monospace;margin:0;padding:16px;background:#f8fafc;color:#0f172a;white-space:pre-wrap;font-size:13px}</style></head><body>${escaped}</body></html>`;
}

export const ArtifactInlineCard: React.FC<ArtifactInlineCardProps> = ({ card }) => {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const data = (card.data || {}) as Record<string, unknown>;
  const title = String(data.title || card.title || 'Artefato');
  const kind = String(data.kind || 'html').toLowerCase();
  const code = String(data.code || '');
  const version = Number(data.version || 1);

  const htmlDoc = useMemo(() => buildArtifactHTML(kind, code, title), [kind, code, title]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignora erro de clipboard
    }
  };

  const handleDownload = () => {
    const ext = kind === 'svg' ? 'svg' : kind === 'markdown' ? 'md' : 'html';
    const content = kind === 'svg' || kind === 'markdown' ? code : htmlDoc;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'artefato'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderContent = (heightClass: string) =>
    tab === 'preview' ? (
      <iframe
        title={title}
        sandbox="allow-scripts"
        srcDoc={htmlDoc}
        className={`w-full ${heightClass} bg-white border-0 block`}
      />
    ) : (
      <pre className={`w-full ${heightClass} overflow-auto p-3 text-xs font-mono bg-[var(--surf)] text-[var(--ink)] m-0`}>
        <code>{code}</code>
      </pre>
    );

  const header = (isFull: boolean) => (
    <div className="px-3.5 py-2.5 border-b border-[var(--line)] bg-[var(--bg)] flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <Code2 size={16} className="text-[var(--blue)] shrink-0" />
        <b className="text-sm truncate">{title}</b>
        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[var(--surf)] text-[var(--muted)] shrink-0">
          {kind} · v{version}
        </span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setTab(tab === 'preview' ? 'code' : 'preview')}
          className="h-7 px-2 rounded-lg text-xs font-semibold flex items-center gap-1 bg-[var(--surf)] hover:opacity-80 cursor-pointer"
          title={tab === 'preview' ? 'Ver código' : 'Ver preview'}
        >
          {tab === 'preview' ? <Code2 size={13} /> : <Eye size={13} />}
          <span>{tab === 'preview' ? 'Código' : 'Preview'}</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="h-7 w-7 rounded-lg flex items-center justify-center bg-[var(--surf)] hover:opacity-80 cursor-pointer"
          title="Copiar código"
        >
          {copied ? <Check size={13} className="text-[var(--acc)]" /> : <Copy size={13} />}
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="h-7 w-7 rounded-lg flex items-center justify-center bg-[var(--surf)] hover:opacity-80 cursor-pointer"
          title="Baixar arquivo"
        >
          <Download size={13} />
        </button>
        {isFull ? (
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="h-7 w-7 rounded-lg flex items-center justify-center bg-[var(--surf)] hover:opacity-80 cursor-pointer"
            title="Fechar tela cheia"
          >
            <X size={14} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="h-7 w-7 rounded-lg flex items-center justify-center bg-[var(--surf)] hover:opacity-80 cursor-pointer"
            title="Expandir"
          >
            <Maximize2 size={13} />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] overflow-hidden">
        {header(false)}
        {renderContent('h-[360px]')}
      </div>
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-[90vw] h-[85vh] rounded-2xl border border-[var(--line)] bg-[var(--bg)] overflow-hidden flex flex-col">
            {header(true)}
            <div className="flex-1 min-h-0">{renderContent('h-full')}</div>
          </div>
        </div>
      )}
    </>
  );
};
