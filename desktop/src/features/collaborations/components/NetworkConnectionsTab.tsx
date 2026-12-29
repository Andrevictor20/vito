import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Save,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Badge, Button, TextInput } from '../../../components/ui';
import {
  TIER_LABELS,
  type ConnectionTier,
  type ConnectionView,
  type NetworkProfile,
  type PublicProfile,
} from '../types/collaboration';

const TIERS: ConnectionTier[] = ['work', 'friend', 'inner_circle'];

export interface NetworkConnectionsTabProps {
  profile: NetworkProfile | null;
  connections: ConnectionView[];
  loading: boolean;
  onUpdateProfile: (payload: Partial<Pick<NetworkProfile, 'handle' | 'display_name'>>) => Promise<void>;
  onSearchHandle: (handle: string) => Promise<{ found: boolean; profile?: PublicProfile }>;
  onRequestConnection: (handle: string, tier: ConnectionTier) => Promise<void>;
  onRespondConnection: (id: string, action: 'accept' | 'decline', tier?: ConnectionTier) => Promise<void>;
  onUpdateConnectionTier: (id: string, tier: ConnectionTier) => Promise<void>;
  onRemoveConnection: (id: string) => Promise<void>;
  onCreateInvite: (tier: ConnectionTier) => Promise<{ token: string; expires_at: string }>;
}

export const NetworkConnectionsTab: React.FC<NetworkConnectionsTabProps> = ({
  profile,
  connections,
  loading,
  onUpdateProfile,
  onSearchHandle,
  onRequestConnection,
  onRespondConnection,
  onUpdateConnectionTier,
  onRemoveConnection,
  onCreateInvite,
}) => {
  const [handleDraft, setHandleDraft] = useState(profile?.handle ?? '');
  const [savingHandle, setSavingHandle] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<{ found: boolean; profile?: PublicProfile } | null>(null);

  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setHandleDraft(profile?.handle ?? '');
  }, [profile?.handle]);

  const pendingConnections = connections.filter((c) => c.status === 'pending');
  const acceptedConnections = connections.filter((c) => c.status === 'accepted');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = handleDraft.trim().replace(/^@/, '');
    if (!cleaned) return;
    setSavingHandle(true);
    try {
      await onUpdateProfile({ handle: cleaned });
    } finally {
      setSavingHandle(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchQuery.trim().replace(/^@/, '');
    if (!cleaned) return;
    setSearching(true);
    try {
      const res = await onSearchHandle(cleaned);
      setSearchResult(res);
    } finally {
      setSearching(false);
    }
  };

  const handleConnect = async (handle: string) => {
    setBusyId(`connect:${handle}`);
    try {
      await onRequestConnection(handle, 'friend');
      setSearchResult(null);
      setSearchQuery('');
    } finally {
      setBusyId(null);
    }
  };

  const handleRespond = async (id: string, action: 'accept' | 'decline') => {
    setBusyId(id);
    try {
      await onRespondConnection(id, action, 'friend');
    } finally {
      setBusyId(null);
    }
  };

  const handleTierChange = async (id: string, tier: ConnectionTier) => {
    setBusyId(id);
    try {
      await onUpdateConnectionTier(id, tier);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (id: string) => {
    setBusyId(id);
    try {
      await onRemoveConnection(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerateInvite = async () => {
    setCreatingInvite(true);
    try {
      const res = await onCreateInvite('friend');
      setInviteToken(res.token);
      setCopiedInvite(false);
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!inviteToken) return;
    await navigator.clipboard.writeText(inviteToken);
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]" />
        <div className="h-40 animate-pulse rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={handleSaveProfile}
          className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Meu @handle</h2>
            <Badge variant="info" size="sm">
              Rede Vito
            </Badge>
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextInput
                value={handleDraft}
                onChange={(e) => setHandleDraft(e.target.value)}
                placeholder="seu_handle"
                aria-label="Meu handle"
              />
            </div>
            <Button
              type="submit"
              variant="pri"
              size="sm"
              loading={savingHandle}
              leftIcon={<Save className="h-3.5 w-3.5" />}
            >
              Salvar
            </Button>
          </div>
        </form>

        <div className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Convite rápido</h2>
            <Button
              variant="sm"
              loading={creatingInvite}
              leftIcon={<Link2 className="h-3.5 w-3.5 text-[var(--sky)]" />}
              onClick={handleGenerateInvite}
            >
              Gerar convite
            </Button>
          </div>
          {inviteToken ? (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-3 py-2">
              <code className="flex-1 truncate text-xs text-[var(--text-primary)]">{inviteToken}</code>
              <Button
                variant="gh"
                size="sm"
                leftIcon={
                  copiedInvite ? (
                    <Check className="h-3.5 w-3.5 text-[var(--emerald)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )
                }
                onClick={handleCopyInvite}
              >
                {copiedInvite ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              Gere um token de convite para adicionar amigos diretamente ao seu círculo.
            </p>
          )}
        </div>
      </div>

      <section className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Buscar por @handle</h2>
        <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex-1">
            <TextInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="@amigo"
              aria-label="Buscar por handle"
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            loading={searching}
            leftIcon={<Search className="h-3.5 w-3.5" />}
          >
            Buscar
          </Button>
        </form>
        {searchResult && (
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-3 py-2.5">
            {searchResult.found && searchResult.profile ? (
              <>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {searchResult.profile.display_name}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">@{searchResult.profile.handle}</p>
                </div>
                <Button
                  variant="pri"
                  size="sm"
                  loading={busyId === `connect:${searchResult.profile.handle}`}
                  leftIcon={<UserPlus className="h-3.5 w-3.5" />}
                  onClick={() => handleConnect(searchResult.profile!.handle)}
                >
                  Conectar
                </Button>
              </>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">Nenhum perfil encontrado com este @handle.</p>
            )}
          </div>
        )}
      </section>

      {pendingConnections.length > 0 && (
        <section className="space-y-3" aria-label="Solicitações pendentes">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Pendentes</h2>
            <Badge variant="warning" size="sm">
              {pendingConnections.length}
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {pendingConnections.map((conn) => {
              const isBusy = busyId === conn.id;
              return (
                <div
                  key={conn.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {conn.peer_name}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      @{conn.peer_handle} · {conn.initiated_by_me ? 'Enviado' : 'Recebido'}
                    </p>
                  </div>
                  {!conn.initiated_by_me && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        variant="sm"
                        disabled={isBusy}
                        loading={isBusy}
                        leftIcon={<Check className="h-3.5 w-3.5 text-[var(--emerald)]" />}
                        onClick={() => handleRespond(conn.id, 'accept')}
                      >
                        Aceitar
                      </Button>
                      <Button
                        variant="gh"
                        size="sm"
                        disabled={isBusy}
                        leftIcon={<X className="h-3.5 w-3.5 text-[var(--coral)]" />}
                        onClick={() => handleRespond(conn.id, 'decline')}
                      >
                        Recusar
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-3" aria-label="Conexões aceitas">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Conexões</h2>
          <span className="text-xs text-[var(--text-secondary)]">{acceptedConnections.length}</span>
        </div>
        {acceptedConnections.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-6 py-8 text-center text-xs text-[var(--text-secondary)]">
            Nenhuma conexão aceita ainda. Busque por um @handle ou gere um convite acima.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {acceptedConnections.map((conn) => {
              const isBusy = busyId === conn.id;
              return (
                <div
                  key={conn.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {conn.peer_name}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">@{conn.peer_handle}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <select
                      aria-label={`Círculo de ${conn.peer_name}`}
                      value={conn.my_tier}
                      disabled={isBusy}
                      onChange={(e) => handleTierChange(conn.id, e.target.value as ConnectionTier)}
                      className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sky)]"
                    >
                      {TIERS.map((tier) => (
                        <option key={tier} value={tier}>
                          {TIER_LABELS[tier]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemove(conn.id)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--coral-bg)] hover:text-[var(--coral)]"
                      aria-label={`Remover conexão ${conn.peer_name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
