package meeting

import (
	"context"
	"fmt"
	"net/url"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// GenerateWhatsAppShare cria a mensagem executiva formatada e os links deep/web para o WhatsApp.
func (s *MeetingService) GenerateWhatsAppShare(ctx context.Context, userID, meetingID string) (*WhatsAppShare, error) {
	m, err := s.meetingRepo.GetByIDAndUser(ctx, meetingID, userID)
	if err != nil {
		return nil, err
	}

	link := m.ShortURL
	if link == "" {
		link = fmt.Sprintf("%s/meet/%s", s.publicBaseURL, m.ID)
	}

	var msg string
	if m.Mode == domain.MeetingModeOneOnOne {
		msg = fmt.Sprintf("Oi! Separei alguns horários livres pra nossa conversa sobre '%s'. É só tocar no link e escolher o que fica melhor pra você:\n%s", m.Title, link)
	} else {
		msg = fmt.Sprintf("Oi pessoal! Separei algumas opções de horários pra nossa reunião sobre '%s'. Toquem no link e votem nos que funcionam pra vocês pra acharmos o melhor consenso:\n%s", m.Title, link)
	}

	encodedMsg := url.QueryEscape(msg)
	return &WhatsAppShare{
		MessageText:      msg,
		WhatsAppDeepLink: fmt.Sprintf("whatsapp://send?text=%s", encodedMsg),
		WhatsAppWebURL:   fmt.Sprintf("https://wa.me/?text=%s", encodedMsg),
	}, nil
}
