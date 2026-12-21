package meow

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// FindContacts lista todos os contatos armazenados localmente pelo whatsmeow para a sessão.
func (m *Manager) FindContacts(ctx context.Context, instanceName string) ([]domain.WhatsAppContact, error) {
	cli, err := m.requireClient(instanceName)
	if err != nil {
		return nil, err
	}
	dev := cli.Device()
	if dev == nil || dev.Contacts == nil {
		return []domain.WhatsAppContact{}, nil
	}

	rawContacts, err := dev.Contacts.GetAllContacts(ctx)
	if err != nil {
		return nil, fmt.Errorf("whatsmeow GetAllContacts falhou: %w", err)
	}

	out := make([]domain.WhatsAppContact, 0, len(rawContacts))
	for jid, info := range rawContacts {
		if jid.IsEmpty() {
			continue
		}
		resolved := jid.ToNonAD()
		number := ""
		if resolved.Server == types.DefaultUserServer {
			number = resolved.User
		} else if resolved.Server == types.HiddenUserServer && dev.LIDs != nil {
			if pn, lidErr := dev.LIDs.GetPNForLID(ctx, resolved); lidErr == nil && !pn.IsEmpty() {
				number = pn.User
			}
		}
		savedName := firstNonEmpty(info.FullName, info.FirstName, info.BusinessName)
		out = append(out, domain.WhatsAppContact{
			ID:       resolved.String(),
			Name:     savedName,
			PushName: strings.TrimSpace(info.PushName),
			Number:   number,
		})
	}
	return out, nil
}

// FindContactsByID consulta um contato específico no ContactStore do whatsmeow (inclui resolução @lid -> PN).
func (m *Manager) FindContactsByID(ctx context.Context, instanceName, id string) ([]domain.WhatsAppContact, error) {
	cli, err := m.requireClient(instanceName)
	if err != nil {
		return nil, err
	}
	dev := cli.Device()
	if dev == nil || dev.Contacts == nil {
		return []domain.WhatsAppContact{}, nil
	}

	parsed, err := types.ParseJID(strings.TrimSpace(id))
	if err != nil {
		return nil, fmt.Errorf("JID de contato inválido %q: %w", id, err)
	}
	info, err := dev.Contacts.GetContact(ctx, parsed)
	if err != nil {
		return nil, err
	}
	number := ""
	if parsed.Server == types.DefaultUserServer {
		number = parsed.User
	} else if parsed.Server == types.HiddenUserServer && dev.LIDs != nil {
		if pn, lidErr := dev.LIDs.GetPNForLID(ctx, parsed); lidErr == nil && !pn.IsEmpty() {
			number = pn.User
		}
	}
	if !info.Found && number == "" {
		return []domain.WhatsAppContact{}, nil
	}
	return []domain.WhatsAppContact{{
		ID:       parsed.ToNonAD().String(),
		Name:     firstNonEmpty(info.FullName, info.FirstName, info.BusinessName),
		PushName: strings.TrimSpace(info.PushName),
		Number:   number,
	}}, nil
}

// FindGroups lista os grupos em que a sessão participa via whatsmeow.
func (m *Manager) FindGroups(ctx context.Context, instanceName string) ([]domain.WhatsAppGroup, error) {
	cli, err := m.requireClient(instanceName)
	if err != nil {
		return nil, err
	}
	groups, err := cli.GetJoinedGroups(ctx)
	if err != nil {
		return nil, fmt.Errorf("whatsmeow GetJoinedGroups falhou: %w", err)
	}

	out := make([]domain.WhatsAppGroup, 0, len(groups))
	for _, g := range groups {
		if g == nil {
			continue
		}
		size := len(g.Participants)
		if size == 0 {
			size = g.ParticipantCount
		}
		out = append(out, domain.WhatsAppGroup{
			ID:      g.JID.String(),
			Subject: strings.TrimSpace(g.Name),
			Size:    size,
		})
	}
	return out, nil
}

// FindParticipants retorna os JIDs dos participantes de um grupo (resolvendo PN quando disponível).
func (m *Manager) FindParticipants(ctx context.Context, instanceName, groupJID string) ([]string, error) {
	cli, err := m.requireClient(instanceName)
	if err != nil {
		return nil, err
	}
	parsed, err := types.ParseJID(strings.TrimSpace(groupJID))
	if err != nil {
		return nil, fmt.Errorf("groupJID inválido %q: %w", groupJID, err)
	}
	info, err := cli.GetGroupInfo(ctx, parsed)
	if err != nil {
		return nil, fmt.Errorf("whatsmeow GetGroupInfo falhou: %w", err)
	}
	if info == nil {
		return []string{}, nil
	}

	participants := make([]string, 0, len(info.Participants))
	for _, p := range info.Participants {
		jid := p.JID
		if !p.PhoneNumber.IsEmpty() {
			jid = p.PhoneNumber
		}
		if jid.IsEmpty() {
			continue
		}
		participants = append(participants, jid.ToNonAD().String())
	}
	return participants, nil
}

// GetProfilePictureURL consulta a miniatura (preview) da foto de perfil de um contato ou grupo via whatsmeow.
// Contatos sem foto ou com restrição de privacidade retornam URL vazia sem erro.
func (m *Manager) GetProfilePictureURL(ctx context.Context, instanceName, jid string) (string, error) {
	trimmed := strings.TrimSpace(jid)
	if trimmed == "" {
		return "", nil
	}
	cli, err := m.requireClient(instanceName)
	if err != nil {
		return "", err
	}
	parsed, err := types.ParseJID(trimmed)
	if err != nil {
		return "", fmt.Errorf("JID inválido para foto de perfil %q: %w", jid, err)
	}
	target := parsed.ToNonAD()
	if target.Server == types.HiddenUserServer {
		if dev := cli.Device(); dev != nil && dev.LIDs != nil {
			if pn, lidErr := dev.LIDs.GetPNForLID(ctx, target); lidErr == nil && !pn.IsEmpty() {
				target = pn.ToNonAD()
			}
		}
	}
	info, err := cli.GetProfilePictureInfo(ctx, target, &whatsmeow.GetProfilePictureParams{Preview: true})
	if err != nil {
		if errors.Is(err, whatsmeow.ErrProfilePictureNotSet) || errors.Is(err, whatsmeow.ErrProfilePictureUnauthorized) {
			return "", nil
		}
		return "", fmt.Errorf("whatsmeow GetProfilePictureInfo falhou para %s: %w", target.String(), err)
	}
	if info == nil {
		return "", nil
	}
	return strings.TrimSpace(info.URL), nil
}

// FindMessages é mantido como no-op compatível: no whatsmeow o histórico chega via HistorySync in-process.
func (m *Manager) FindMessages(_ context.Context, _ domain.WhatsAppFindMessagesInput) ([]domain.WhatsAppChatMessage, error) {
	return nil, nil
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
