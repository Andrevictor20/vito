import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { api } from '../../../services/api';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TextInput,
} from '../../../components/ui';
import {
  formatSummarySubtitle,
  type CollabSummary,
  type ConnectionTier,
  type ConnectionView,
  type Negotiation,
  type NetworkProfile,
  type Space,
} from '../types/collaboration';
import { ActiveSpacesTab } from './ActiveSpacesTab';
import { NetworkConnectionsTab } from './NetworkConnectionsTab';

type TabKey = 'ativas' | 'rede';

const SPACE_KINDS: Array<{ value: Space['kind']; label: string }> = [
  { value: 'poll', label: 'Votação' },
  { value: 'trip', label: 'Viagem' },
  { value: 'goal', label: 'Meta' },
  { value: 'booking', label: 'Agendamento' },
  { value: 'custom_artifact', label: 'Artefato' },
];

const VISIBILITIES: Array<{ value: Space['visibility']; label: string }> = [
  { value: 'private', label: 'Privado' },
  { value: 'link_guest', label: 'Convidados por link' },
  { value: 'public', label: 'Público' },
];

export const CollaborationsView: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('ativas');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<CollabSummary | null>(null);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [negotiations, setNegotiations] = useState<Negotiation[]>([]);
  const [profile, setProfile] = useState<NetworkProfile | null>(null);
  const [connections, setConnections] = useState<ConnectionView[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newKind, setNewKind] = useState<Space['kind']>('poll');
  const [newVisibility, setNewVisibility] = useState<Space['visibility']>('link_guest');
  const [creating, setCreating] = useState(false);

  const loadAll = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const [sumRes, spacesRes, negsRes, profRes, connsRes] = await Promise.all([
        api.collaborations.fetchCollabSummary(),
        api.collaborations.fetchSpaces(),
        api.collaborations.fetchNegotiations(),
        api.collaborations.fetchNetworkProfile(),
        api.collaborations.fetchConnections(),
      ]);
      setSummary(sumRes);
      setSpaces(spacesRes);
      setNegotiations(negsRes);
      setProfile(profRes);
      setConnections(connsRes);
    } catch {
      setError('Não foi possível carregar as colaborações.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    setCreating(true);
    try {
      await api.collaborations.createSpace({
        kind: newKind,
        title,
        visibility: newVisibility,
      });
      setNewTitle('');
      setCreateOpen(false);
      await loadAll();
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteSpace = async (slug: string) => {
    await api.collaborations.deleteSpace(slug);
    await loadAll();
  };

  const handleApproveNegotiation = async (id: string) => {
    await api.collaborations.approveNegotiation(id, 'app');
    await loadAll();
  };

  const handleDeclineNegotiation = async (id: string) => {
    await api.collaborations.declineNegotiation(id);
    await loadAll();
  };

  const handleUpdateProfile = async (
    payload: Partial<Pick<NetworkProfile, 'handle' | 'display_name'>>
  ) => {
    const updated = await api.collaborations.updateNetworkProfile(payload);
    setProfile(updated);
  };

  const handleRequestConnection = async (handle: string, tier: ConnectionTier) => {
    await api.collaborations.requestConnection(handle, tier);
    await loadAll();
  };

  const handleRespondConnection = async (
    id: string,
    action: 'accept' | 'decline',
    tier: ConnectionTier = 'friend'
  ) => {
    await api.collaborations.respondConnection(id, action, tier);
    await loadAll();
  };

  const handleUpdateConnectionTier = async (id: string, tier: ConnectionTier) => {
    await api.collaborations.updateConnectionTier(id, tier);
    await loadAll();
  };

  const handleRemoveConnection = async (id: string) => {
    await api.collaborations.removeConnection(id);
    await loadAll();
  };

  const activeSpacesCount = summary?.active_spaces ?? spaces.length;
  const connectionsCount =
    summary?.connections_count ?? connections.filter((c) => c.status === 'accepted').length;

  return (
    <div className="flex-1 overflow-y-auto px-6 lg:px-8 py-5 bg-[var(--bg-surface)]">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-5">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="vito-seg-tabs" role="tablist" aria-label="Colaborações">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'ativas'}
                onClick={() => setTab('ativas')}
                className={tab === 'ativas' ? 'on' : ''}
              >
                Ativas ({activeSpacesCount})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'rede'}
                onClick={() => setTab('rede')}
                className={tab === 'rede' ? 'on' : ''}
              >
                Rede ({connectionsCount})
              </button>
            </div>
            <p className="text-xs font-medium text-[var(--text-muted)]">
              {formatSummarySubtitle(summary)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="gh"
              size="sm"
              pill
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void loadAll()}
            >
              Atualizar
            </Button>
            <Button
              variant="pri"
              size="sm"
              pill
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setCreateOpen(true)}
            >
              Novo espaço
            </Button>
          </div>
        </header>

        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <div className="vito-card px-4 py-3">
            <p className="text-xs text-[var(--text-secondary)]">Espaços ativos</p>
            <p className="mt-1 text-xl font-bold text-[var(--text-primary)]">{activeSpacesCount}</p>
          </div>
          <div className="vito-card px-4 py-3">
            <p className="text-xs text-[var(--text-secondary)]">Conexões</p>
            <p className="mt-1 text-xl font-bold text-[var(--text-primary)]">{connectionsCount}</p>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-[var(--coral)] bg-[var(--coral-bg)] px-4 py-3 text-sm text-[var(--coral)]">
            {error}
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="w-full space-y-4">

        <TabsContent value="ativas">
          <ActiveSpacesTab
            spaces={spaces}
            negotiations={negotiations}
            loading={loading}
            onOpenCreate={() => setCreateOpen(true)}
            onDeleteSpace={handleDeleteSpace}
            onApproveNegotiation={handleApproveNegotiation}
            onDeclineNegotiation={handleDeclineNegotiation}
          />
        </TabsContent>

        <TabsContent value="rede">
          <NetworkConnectionsTab
            profile={profile}
            connections={connections}
            loading={loading}
            onUpdateProfile={handleUpdateProfile}
            onSearchHandle={(h) => api.collaborations.searchHandle(h)}
            onRequestConnection={handleRequestConnection}
            onRespondConnection={handleRespondConnection}
            onUpdateConnectionTier={handleUpdateConnectionTier}
            onRemoveConnection={handleRemoveConnection}
            onCreateInvite={(tier) => api.collaborations.createFriendInvite(tier)}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <form onSubmit={handleCreateSpace} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Novo espaço</DialogTitle>
              <DialogDescription>
                Crie um espaço colaborativo para votar, planejar viagens ou acompanhar metas.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Título</label>
                <TextInput
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ex.: Viagem de fim de semana"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">Tipo</label>
                  <select
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as Space['kind'])}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sky)]"
                  >
                    {SPACE_KINDS.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Visibilidade
                  </label>
                  <select
                    value={newVisibility}
                    onChange={(e) => setNewVisibility(e.target.value as Space['visibility'])}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sky)]"
                  >
                    {VISIBILITIES.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="gh" onClick={() => setCreateOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="pri" loading={creating}>
                Criar espaço
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
};
