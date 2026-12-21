package whatsapp

import (
	"context"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

const profilePicLookupTimeout = 2 * time.Second

// WhatsAppRecipientPreview carrega os dados enriquecidos para exibir no card de envio no chat.
type WhatsAppRecipientPreview struct {
	Name     string
	Phone    string
	PhotoURL string
	JID      string
}

// RecipientPreviewResolver é a interface opcional implementada por adaptadores capazes de
// resolver nome, número formatado e foto de perfil do destinatário no WhatsApp.
type RecipientPreviewResolver interface {
	ResolveRecipientPreview(ctx context.Context, userID, rawRecipient string) *WhatsAppRecipientPreview
}

// GetProfilePictureURL busca a miniatura (preview) da foto de perfil de um JID em modo best-effort.
func (s *WhatsAppService) GetProfilePictureURL(ctx context.Context, userID, jid string) (string, error) {
	if s == nil || s.client == nil || strings.TrimSpace(jid) == "" {
		return "", nil
	}
	fetcher, ok := s.client.(domain.ProfilePictureWhatsAppTransport)
	if !ok {
		return "", nil
	}
	instanceName, err := s.InstanceNameOf(ctx, userID)
	if err != nil || instanceName == "" {
		return "", err
	}
	picCtx, cancel := context.WithTimeout(ctx, profilePicLookupTimeout)
	defer cancel()
	return fetcher.GetProfilePictureURL(picCtx, instanceName, jid)
}

// FindContactByID consulta um contato específico no transporte (incluindo resolução @lid -> PN).
func (s *WhatsAppService) FindContactByID(ctx context.Context, userID, jid string) (*domain.WhatsAppContact, error) {
	if s == nil || s.client == nil || strings.TrimSpace(jid) == "" {
		return nil, nil
	}
	byID, ok := s.client.(interface {
		FindContactsByID(ctx context.Context, instanceName, id string) ([]domain.WhatsAppContact, error)
	})
	if !ok {
		return nil, nil
	}
	instanceName, err := s.InstanceNameOf(ctx, userID)
	if err != nil || instanceName == "" {
		return nil, err
	}
	contacts, err := byID.FindContactsByID(ctx, instanceName, jid)
	if err != nil || len(contacts) == 0 {
		return nil, err
	}
	return &contacts[0], nil
}

// ResolveRecipientPreview resolve JID, nome, telefone brasileiro formatado e URL da foto de perfil.
func (a *whatsAppServiceAdapter) ResolveRecipientPreview(ctx context.Context, userID, rawRecipient string) *WhatsAppRecipientPreview {
	if a == nil {
		return nil
	}
	target := strings.TrimSpace(rawRecipient)
	if target == "" {
		return nil
	}

	out := &WhatsAppRecipientPreview{}
	var chatJID string

	switch {
	case strings.Contains(target, "@s.whatsapp.net") || strings.Contains(target, "@g.us") || strings.Contains(target, "@lid"):
		chatJID = NormalizeJIDForSend(target)
	case len(domain.PhoneDigits(target)) >= 8:
		if normalized := domain.NormalizePhone(target); normalized != "" {
			cleanDigits := strings.TrimPrefix(normalized, "+")
			chatJID = cleanDigits + "@s.whatsapp.net"
		} else {
			out.Phone = domain.FormatBRPhone(target)
		}
	}

	if chatJID == "" && a.dir != nil {
		if chat, err := a.dir.ResolveChat(ctx, userID, target); err == nil && chat != nil {
			chatJID = NormalizeJIDForSend(chat.ChatJID)
			if label := strings.TrimSpace(chat.ChatLabel); label != "" && label != "Contato" {
				out.Name = label
			}
		}
	}

	if chatJID == "" {
		if out.Phone == "" && out.Name == "" {
			return nil
		}
		return out
	}

	out.JID = chatJID
	isGroup := strings.HasSuffix(chatJID, "@g.us")

	if !isGroup {
		if strings.HasSuffix(chatJID, "@s.whatsapp.net") {
			out.Phone = domain.FormatBRPhone(strings.TrimSuffix(chatJID, "@s.whatsapp.net"))
		}
		// Se o nome ainda é vazio (ou o target era um número/JID), tenta o diretório e o store de contatos.
		if a.dir != nil && out.Name == "" {
			if chat, err := a.dir.ResolveChat(ctx, userID, chatJID); err == nil && chat != nil {
				if label := strings.TrimSpace(chat.ChatLabel); label != "" && label != "Contato" {
					out.Name = label
				}
			}
		}
		if a.svc != nil && (out.Phone == "" || out.Name == "") {
			if contact, err := a.svc.FindContactByID(ctx, userID, chatJID); err == nil && contact != nil {
				if out.Phone == "" && strings.TrimSpace(contact.Number) != "" {
					out.Phone = domain.FormatBRPhone(contact.Number)
				}
				if out.Name == "" {
					if name := strings.TrimSpace(contact.Name); name != "" {
						out.Name = name
					} else if push := strings.TrimSpace(contact.PushName); push != "" {
						out.Name = push
					}
				}
			}
		}
	} else if out.Name == "" && a.dir != nil {
		if chat, err := a.dir.ResolveChat(ctx, userID, chatJID); err == nil && chat != nil {
			if label := strings.TrimSpace(chat.ChatLabel); label != "" && label != "Contato" {
				out.Name = label
			}
		}
	}

	if a.svc != nil {
		if photoURL, err := a.svc.GetProfilePictureURL(ctx, userID, chatJID); err == nil && photoURL != "" {
			out.PhotoURL = photoURL
		}
	}

	return out
}
