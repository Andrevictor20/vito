package p2p

import (
	"context"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// CancelInvite cancela um convite pendente por parte do criador.
func (s *P2PMeetingService) CancelInvite(ctx context.Context, inviteID, requestingUserID string) error {
	invite, err := s.p2pRepo.GetByID(ctx, inviteID)
	if err != nil {
		return err
	}
	if invite == nil {
		return domain.ErrP2PInviteNotFound
	}

	if invite.FromUserID != requestingUserID {
		return domain.ErrP2PInviteUnauthorized
	}

	if invite.Status != domain.P2PInviteStatusPending {
		return domain.ErrP2PInviteNotPending
	}

	return s.p2pRepo.UpdateStatus(ctx, inviteID, domain.P2PInviteStatusCancelled, nil, nil)
}

// ListPendingInvites lista os convites pendentes recebidos pelo usuário.
func (s *P2PMeetingService) ListPendingInvites(ctx context.Context, userID string) ([]domain.P2PMeetingInvite, error) {
	return s.p2pRepo.ListPendingForUser(ctx, userID)
}

// ListUserInvites lista o histórico de convites enviados e recebidos pelo usuário.
func (s *P2PMeetingService) ListUserInvites(ctx context.Context, userID string) ([]domain.P2PMeetingInvite, error) {
	return s.p2pRepo.ListUserInvites(ctx, userID)
}
