import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import { api } from '@/services/api';
import type { IntegrationProviderSpec } from '@/types';

export interface GenericConnectSheetProps {
  provider: IntegrationProviderSpec | null;
  open: boolean;
  onClose: () => void;
  onConnected?: () => void;
}

type TelegramStatusState = {
  connected: boolean;
  paired: boolean;
  bot_username?: string;
  bot_name?: string;
  webhook_url?: string;
  webhook_ok?: boolean;
  webhook_error?: string;
  deep_link?: string;
  account_id?: string;
};

export const GenericConnectSheet: React.FC<GenericConnectSheetProps> = ({
  provider,
  open,
  onClose,
  onConnected,
}) => {
  const [label, setLabel] = useState('Padrão');
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'connect' | 'test' | 'disconnect' | 'verify' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [tgStatus, setTgStatus] = useState<TelegramStatusState | null>(null);

  const isTelegram = provider?.provider_key === 'telegram';

  useEffect(() => {
    if (!provider) return;
    setLabel(provider.account_label || 'Padrão');
    const init: Record<string, string> = {};
    for (const f of provider.fields || []) {
      init[f.key] = '';
    }
    setValues(init);
    setFeedback(null);
    setTgStatus(null);

    if (open && provider.provider_key === 'telegram' && provider.connected) {
      let active = true;
      api.getTelegramStatus()
        .then((res) => {
          if (active && res?.connected) {
            setTgStatus(res);
          }
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
  }, [provider, open]);

  if (!open || !provider) return null;

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (provider.auth_method === 'oauth2') {
      setBusy('connect');
      try {
        const redirect = `${window.location.origin}/oauth/callback`;
        const res = await api.startIntegrationOAuth(provider.provider_key, redirect);
        if (res?.url) {
          window.open(res.url, '_blank', 'noopener,noreferrer');
          setFeedback({ kind: 'ok', text: 'Autorização aberta em nova aba.' });
        }
      } catch (err: unknown) {
        setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Falha ao iniciar OAuth.' });
      } finally {
        setBusy(null);
      }
      return;
    }

    for (const f of provider.fields || []) {
      if (f.required && !String(values[f.key] || '').trim()) {
        setFeedback({ kind: 'err', text: `Preencha o campo obrigatório: ${f.label}` });
        return;
      }
    }

    setBusy('connect');
    try {
      if (isTelegram) {
        const res = await api.connectTelegram((values.bot_token || '').trim());
        setTgStatus({
          connected: true,
          paired: res.paired,
          bot_username: res.bot_username,
          bot_name: res.bot_name,
          webhook_url: res.webhook_url,
          webhook_ok: true,
          deep_link: res.deep_link,
          account_id: res.account_id,
        });
        if (!res.paired && res.deep_link) {
          setFeedback({
            kind: 'ok',
            text: `Bot @${res.bot_username} validado e webhook ativado. Clique em "Abrir bot no Telegram" para concluir o pareamento.`,
          });
        } else {
          setFeedback({ kind: 'ok', text: `${provider.display_name} conectado com segurança.` });
        }
        onConnected?.();
        return;
      }
      if (provider.auth_method === 'mcp_remote') {
        const displayName = (values.display_name || provider.display_name).trim();
        const slug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mcp-custom';
        await api.registerMCPServer({
          slug,
          display_name: displayName,
          url: (values.url || '').trim(),
          auth_header: (values.auth_header || '').trim() || undefined,
        });
      } else {
        await api.connectIntegrationAccount({
          provider_key: provider.provider_key,
          label: label.trim() || 'Padrão',
          secrets: values,
        });
      }
      setFeedback({ kind: 'ok', text: `${provider.display_name} conectado com segurança.` });
      onConnected?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível salvar a conexão.';
      setFeedback({ kind: 'err', text: msg });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    const accId = provider.account_id || tgStatus?.account_id;
    if (!accId) return;
    setFeedback(null);
    setBusy('test');
    try {
      const res = await api.testIntegrationAccount(accId);
      setFeedback({
        kind: res?.status === 'active' ? 'ok' : 'err',
        text: res?.status === 'active' ? 'Conexão verificada e ativa.' : `Status: ${res?.status || 'erro'}`,
      });
    } catch (err: unknown) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Falha no teste de conexão.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    const accId = provider.account_id || tgStatus?.account_id;
    if (!accId) return;
    setFeedback(null);
    setBusy('disconnect');
    try {
      await api.disconnectIntegrationAccount(accId);
      setFeedback({ kind: 'ok', text: `${provider.display_name} desconectado.` });
      onConnected?.();
      onClose();
    } catch (err: unknown) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Falha ao desconectar.' });
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyPairing = async () => {
    setFeedback(null);
    setBusy('verify');
    try {
      const res = await api.getTelegramStatus();
      setTgStatus(res);
      if (res.paired) {
        setFeedback({ kind: 'ok', text: `Telegram @${res.bot_username || 'bot'} pareado e ativo.` });
        onConnected?.();
      } else {
        setFeedback({
          kind: 'err',
          text: res.webhook_error || 'Pareamento ainda não concluído. Abra o bot e toque em Começar.',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao verificar status do Telegram.';
      setFeedback({ kind: 'err', text: msg });
    } finally {
      setBusy(null);
    }
  };

  const effectiveAccountId = provider.account_id || tgStatus?.account_id;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg)] border border-[var(--line)] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--line)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--surf)] border border-[var(--line)] flex items-center justify-center">
              <KeyRound size={17} className="text-[var(--ink)]" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--ink)]">{provider.display_name}</h3>
              <p className="text-[11px] text-[var(--muted)]">{provider.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surf)] text-[var(--muted)]"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleConnect} className="p-5 space-y-4">
          {provider.instructions && provider.instructions.length > 0 && (
            <div className="rounded-xl bg-[var(--surf)] border border-[var(--line)] p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ink)]">
                <ShieldCheck size={13} />
                <span>Como configurar (cifrado com AES-256-GCM)</span>
              </div>
              {provider.instructions.map((step, i) => (
                <p key={i} className="text-xs text-[var(--muted)] leading-relaxed">
                  {i + 1}. {step}
                </p>
              ))}
            </div>
          )}

          {isTelegram && tgStatus?.connected && (
            <div className="rounded-xl bg-[var(--surf)] border border-[var(--line)] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ink)]">
                  {tgStatus.bot_username ? `@${tgStatus.bot_username}` : 'Bot Telegram'}
                </span>
                <span className="text-[var(--muted)]">
                  {tgStatus.paired ? 'Pareado' : 'Aguardando /start'}
                </span>
              </div>
              <p className={`text-[11px] ${tgStatus.webhook_error ? 'text-red-500' : 'text-[var(--muted)]'}`}>
                {tgStatus.webhook_error
                  ? `Webhook: ${tgStatus.webhook_error}`
                  : tgStatus.webhook_ok
                    ? 'Webhook ativo e verificado'
                    : 'Verificando webhook...'}
              </p>
              {!tgStatus.paired && tgStatus.deep_link && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => window.open(tgStatus.deep_link, '_blank', 'noopener,noreferrer')}
                    className="flex-1 h-9 rounded-xl bg-[var(--ink)] text-[var(--bg)] text-xs font-semibold"
                  >
                    Abrir bot no Telegram
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyPairing}
                    disabled={busy !== null}
                    className="px-3 h-9 rounded-xl border border-[var(--line)] bg-[var(--bg)] text-xs font-semibold text-[var(--ink)] disabled:opacity-50"
                  >
                    {busy === 'verify' ? 'Verificando...' : 'Verificar pareamento'}
                  </button>
                </div>
              )}
            </div>
          )}

          {provider.auth_method !== 'oauth2' && provider.auth_method !== 'mcp_remote' && !isTelegram && (
            <div>
              <label className="block text-xs font-medium text-[var(--ink)] mb-1">Rótulo da conta</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[var(--line)] bg-[var(--surf)] text-sm text-[var(--ink)]"
              />
            </div>
          )}

          {(provider.fields || []).map((field) => (
            <div key={field.key}>
              <label className="block text-xs font-medium text-[var(--ink)] mb-1">
                {field.label} {field.required && <span className="text-red-500">*</span>}
              </label>
              {field.type === 'select' && field.options?.length ? (
                <select
                  value={values[field.key] || ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  className="w-full h-10 px-3 rounded-xl border border-[var(--line)] bg-[var(--surf)] text-sm text-[var(--ink)]"
                >
                  <option value="">Selecione...</option>
                  {field.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={field.type === 'password' ? 'password' : field.type === 'url' ? 'url' : 'text'}
                  value={values[field.key] || ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  placeholder={field.placeholder || ''}
                  className="w-full h-10 px-3 rounded-xl border border-[var(--line)] bg-[var(--surf)] text-sm text-[var(--ink)]"
                />
              )}
              {field.help && <p className="text-[11px] text-[var(--muted)] mt-1">{field.help}</p>}
            </div>
          ))}

          {feedback && (
            <div
              className={`px-3 py-2 rounded-xl text-xs flex items-center gap-2 ${
                feedback.kind === 'ok' ? 'bg-[var(--green-bg)] text-[var(--acc)]' : 'bg-red-500/10 text-red-500'
              }`}
            >
              {feedback.kind === 'ok' && <CheckCircle2 size={14} />}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            {effectiveAccountId && (provider.connected || tgStatus?.connected) && (
              <>
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={busy !== null}
                  className="px-3 h-10 rounded-xl border border-[var(--line)] bg-[var(--surf)] text-xs font-semibold text-[var(--ink)] disabled:opacity-50"
                >
                  {busy === 'test' ? 'Testando...' : 'Testar conexão'}
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={busy !== null}
                  className="px-3 h-10 rounded-xl border border-red-500/40 text-xs font-semibold text-red-500 disabled:opacity-50"
                >
                  Desconectar
                </button>
              </>
            )}
            <button
              type="submit"
              disabled={busy !== null}
              className="flex-1 h-10 rounded-xl bg-[var(--ink)] text-[var(--bg)] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {busy === 'connect' && <Loader2 size={14} className="animate-spin" />}
              <span>{provider.auth_method === 'oauth2' ? 'Autorizar OAuth' : 'Conectar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
