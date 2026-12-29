import React, { useState } from 'react';
import {
  CalendarClock,
  Check,
  Compass,
  Eye,
  Globe,
  Link2,
  Lock,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { Badge, type BadgeVariant, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../components/ui';
import type { Negotiation, Space } from '../types/collaboration';

const SPACE_KIND_META: Record<
  Space['kind'],
  { label: string; variant: BadgeVariant; icon: React.ComponentType<{ className?: string }> }
> = {
  poll: { label: 'Votação', variant: 'info', icon: Vote },
  trip: { label: 'Viagem', variant: 'teal', icon: Compass },
  goal: { label: 'Meta', variant: 'success', icon: Target },
  booking: { label: 'Agendamento', variant: 'warning', icon: CalendarClock },
  custom_artifact: { label: 'Artefato', variant: 'purple', icon: Sparkles },
};

const VISIBILITY_META: Record<
  Space['visibility'],
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  private: { label: 'Privado', icon: Lock },
  link_guest: { label: 'Convidados por link', icon: Link2 },
  public: { label: 'Público', icon: Globe },
};

const NEGOTIATION_STATUS_META: Record<
  Negotiation['status'],
  { label: string; variant: BadgeVariant }
> = {
  open: { label: 'Em aberto', variant: 'info' },
  awaiting_approval: { label: 'Aguardando aprovação', variant: 'warning' },
  confirmed: { label: 'Confirmada', variant: 'success' },
  declined: { label: 'Recusada', variant: 'danger' },
  expired: { label: 'Expirada', variant: 'neutral' },
};

export interface ActiveSpacesTabProps {
  spaces: Space[];
  negotiations: Negotiation[];
  loading: boolean;
  onOpenCreate: () => void;
  onDeleteSpace: (slug: string) => Promise<void>;
  onApproveNegotiation: (id: string) => Promise<void>;
  onDeclineNegotiation: (id: string) => Promise<void>;
}

export const ActiveSpacesTab: React.FC<ActiveSpacesTabProps> = ({
  spaces,
  negotiations,
  loading,
  onOpenCreate,
  onDeleteSpace,
  onApproveNegotiation,
  onDeclineNegotiation,
}) => {
  const [selectedSpace, setSelectedSpace] = useState<Space | null>(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeNegotiations = negotiations.filter(
    (n) => n.status === 'open' || n.status === 'awaiting_approval'
  );

  const handleConfirmDelete = async () => {
    if (!confirmDeleteSlug) return;
    setBusyId(confirmDeleteSlug);
    try {
      await onDeleteSpace(confirmDeleteSlug);
      setConfirmDeleteSlug(null);
      if (selectedSpace?.slug === confirmDeleteSlug) {
        setSelectedSpace(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleNegotiationAction = async (id: string, action: 'approve' | 'decline') => {
    setBusyId(id);
    try {
      if (action === 'approve') {
        await onApproveNegotiation(id);
      } else {
        await onDeclineNegotiation(id);
      }
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-36 animate-pulse rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {activeNegotiations.length > 0 && (
        <section className="space-y-3" aria-label="Negociações ativas">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Negociações ativas
            </h2>
            <Badge variant="warning" size="sm">
              {activeNegotiations.length}
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {activeNegotiations.map((neg) => {
              const statusMeta = NEGOTIATION_STATUS_META[neg.status];
              const isBusy = busyId === neg.id;
              return (
                <div
                  key={neg.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {neg.topic}
                      </p>
                      <Badge variant={statusMeta.variant} size="sm">
                        {statusMeta.label}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {neg.duration_min} min · Rodada {neg.round_count}
                      {neg.selected_slot
                        ? ` · Sugestão: ${new Date(neg.selected_slot.start).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="sm"
                      disabled={isBusy}
                      loading={isBusy}
                      leftIcon={<Check className="h-3.5 w-3.5 text-[var(--emerald)]" />}
                      onClick={() => handleNegotiationAction(neg.id, 'approve')}
                    >
                      Aprovar
                    </Button>
                    <Button
                      variant="gh"
                      size="sm"
                      disabled={isBusy}
                      leftIcon={<X className="h-3.5 w-3.5 text-[var(--coral)]" />}
                      onClick={() => handleNegotiationAction(neg.id, 'decline')}
                    >
                      Recusar
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-3" aria-label="Espaços ativos">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Espaços</h2>
          <span className="text-xs text-[var(--text-secondary)]">
            {spaces.length} {spaces.length === 1 ? 'espaço' : 'espaços'}
          </span>
        </div>

        {spaces.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--sky)]">
              <Users className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Nenhum espaço ativo ainda
              </p>
              <p className="max-w-sm text-xs text-[var(--text-secondary)]">
                Crie uma votação, viagem, meta compartilhada ou agendamento para colaborar em tempo real.
              </p>
            </div>
            <Button
              variant="pri"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={onOpenCreate}
            >
              Criar espaço
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {spaces.map((space) => {
              const kindMeta = SPACE_KIND_META[space.kind];
              const visMeta = VISIBILITY_META[space.visibility];
              const KindIcon = kindMeta.icon;
              const VisIcon = visMeta.icon;
              const membersCount = space.members?.length ?? 0;

              return (
                <article
                  key={space.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 transition-colors hover:bg-[var(--bg-surface-alt)]"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <Badge variant={kindMeta.variant} size="sm">
                        <KindIcon className="h-3 w-3" />
                        <span>{kindMeta.label}</span>
                      </Badge>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                        <VisIcon className="h-3 w-3" />
                        {visMeta.label}
                      </span>
                    </div>
                    <div>
                      <h3 className="line-clamp-1 text-sm font-semibold text-[var(--text-primary)]">
                        {space.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        v{space.state_version} · {membersCount}{' '}
                        {membersCount === 1 ? 'participante' : 'participantes'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
                    <Button
                      variant="sm"
                      leftIcon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() => setSelectedSpace(space)}
                    >
                      Detalhes
                    </Button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSlug(space.slug)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--coral-bg)] hover:text-[var(--coral)]"
                      aria-label={`Excluir espaço ${space.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Dialog open={Boolean(selectedSpace)} onOpenChange={(open) => !open && setSelectedSpace(null)}>
        <DialogContent>
          {selectedSpace && (
            <>
              <DialogHeader>
                <div className="mb-1 flex items-center gap-2">
                  <Badge variant={SPACE_KIND_META[selectedSpace.kind].variant} size="sm">
                    {SPACE_KIND_META[selectedSpace.kind].label}
                  </Badge>
                  <Badge variant="neutral" size="sm">
                    {VISIBILITY_META[selectedSpace.visibility].label}
                  </Badge>
                </div>
                <DialogTitle>{selectedSpace.title}</DialogTitle>
                <DialogDescription>
                  Slug: <code className="text-xs">{selectedSpace.slug}</code> · Versão {selectedSpace.state_version}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs text-[var(--text-secondary)]">
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] p-3">
                  <p className="font-semibold text-[var(--text-primary)]">Participantes</p>
                  {selectedSpace.members && selectedSpace.members.length > 0 ? (
                    <ul className="mt-2 space-y-1">
                      {selectedSpace.members.map((m) => (
                        <li key={m.id} className="flex items-center justify-between">
                          <span>{m.guest_name || m.guest_email || m.user_id || 'Membro'}</span>
                          <Badge variant="neutral" size="sm">
                            {m.role}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1">Apenas você neste espaço.</p>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="gh"
                  onClick={() => {
                    const slug = selectedSpace.slug;
                    setSelectedSpace(null);
                    setConfirmDeleteSlug(slug);
                  }}
                  leftIcon={<Trash2 className="h-3.5 w-3.5 text-[var(--coral)]" />}
                >
                  Excluir
                </Button>
                <Button variant="pri" onClick={() => setSelectedSpace(null)}>
                  Fechar
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(confirmDeleteSlug)}
        onOpenChange={(open) => !open && setConfirmDeleteSlug(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir espaço?</DialogTitle>
            <DialogDescription>
              Esta ação remove permanentemente o espaço e seus participantes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="gh" onClick={() => setConfirmDeleteSlug(null)}>
              Cancelar
            </Button>
            <Button
              variant="pri"
              loading={Boolean(confirmDeleteSlug && busyId === confirmDeleteSlug)}
              onClick={handleConfirmDelete}
              className="bg-[var(--coral)] border-[var(--coral)]"
            >
              Confirmar exclusão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
