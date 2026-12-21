package whatsapp_test

import (
	"context"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/whatsapp"
)

type fakePreviewWAService struct {
	preview *whatsapp.WhatsAppRecipientPreview
	sentTo  string
}

func (f *fakePreviewWAService) SendMessage(_ context.Context, _, phone, _ string) error {
	f.sentTo = phone
	return nil
}

func (f *fakePreviewWAService) SearchMessages(_ context.Context, _, _ string, _ int) ([]domain.WhatsAppConversationMessage, error) {
	return nil, nil
}

func (f *fakePreviewWAService) RecentChats(_ context.Context, _ string) ([]ai.ChatContactSummary, error) {
	return nil, nil
}

func (f *fakePreviewWAService) ResolveRecipientPreview(_ context.Context, _, _ string) *whatsapp.WhatsAppRecipientPreview {
	return f.preview
}

func TestWhatsAppToolset_EnrichPreview(t *testing.T) {
	svc := &fakePreviewWAService{
		preview: &whatsapp.WhatsAppRecipientPreview{
			Name:     "Maria Silva",
			Phone:    "(11) 98765-4321",
			PhotoURL: "https://pps.whatsapp.net/maria.jpg",
			JID:      "5511987654321@s.whatsapp.net",
		},
	}
	ts := whatsapp.NewWhatsAppToolset(svc)

	enriched := ts.EnrichPreview(
		context.Background(),
		&domain.ToolExecutionContext{UserID: "u1"},
		"send_message",
		map[string]any{"recipient": "Maria", "message": "Oi!"},
	)

	if enriched["recipient_name"] != "Maria Silva" {
		t.Fatalf("recipient_name = %v, want Maria Silva", enriched["recipient_name"])
	}
	if enriched["recipient_phone"] != "(11) 98765-4321" {
		t.Fatalf("recipient_phone = %v, want (11) 98765-4321", enriched["recipient_phone"])
	}
	if enriched["recipient_photo"] != "https://pps.whatsapp.net/maria.jpg" {
		t.Fatalf("recipient_photo = %v, want https://pps.whatsapp.net/maria.jpg", enriched["recipient_photo"])
	}
}

func TestWhatsAppToolset_EnrichPreviewFallbackPhone(t *testing.T) {
	ts := whatsapp.NewWhatsAppToolset(nil)

	enriched := ts.EnrichPreview(
		context.Background(),
		&domain.ToolExecutionContext{UserID: "u1"},
		"send_message",
		map[string]any{"recipient": "5511987654321", "message": "Oi!"},
	)

	if enriched["recipient_phone"] != "(11) 98765-4321" {
		t.Fatalf("recipient_phone = %v, want (11) 98765-4321", enriched["recipient_phone"])
	}
	if _, hasName := enriched["recipient_name"]; hasName {
		t.Fatalf("não deveria duplicar telefone como recipient_name: %v", enriched["recipient_name"])
	}
}
