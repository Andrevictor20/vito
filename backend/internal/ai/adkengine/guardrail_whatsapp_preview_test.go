package adkengine_test

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
)

func TestFormatSuspendedAction_WhatsAppPhoneAndPhoto(t *testing.T) {
	answer, card, wa, _ := adkengine.FormatSuspendedAction(
		"send_message",
		"pend-wa-1",
		"Confirmação necessária",
		map[string]any{
			"recipient":       "5511987654321",
			"recipient_name":  "Maria Silva",
			"recipient_phone": "(11) 98765-4321",
			"recipient_photo": "https://pps.whatsapp.net/maria.jpg",
			"message":         "Tudo bem?",
		},
	)

	if answer == "" {
		t.Fatalf("answer não deveria estar vazio")
	}
	if wa == nil {
		t.Fatalf("esperava wa != nil")
	}
	if wa.RecipientName != "Maria Silva" {
		t.Fatalf("RecipientName = %q, want Maria Silva", wa.RecipientName)
	}
	if wa.RecipientPhone != "(11) 98765-4321" {
		t.Fatalf("RecipientPhone = %q, want (11) 98765-4321", wa.RecipientPhone)
	}
	if wa.RecipientPhoto != "https://pps.whatsapp.net/maria.jpg" {
		t.Fatalf("RecipientPhoto = %q, want URL da foto", wa.RecipientPhoto)
	}
	if card.Data == nil || card.Data["recipient_phone"] != "(11) 98765-4321" || card.Data["recipient_photo"] != "https://pps.whatsapp.net/maria.jpg" {
		t.Fatalf("card.Data inesperado: %+v", card.Data)
	}
}

func TestFormatSuspendedAction_WhatsAppFormatsRawRecipientPhone(t *testing.T) {
	_, _, wa, _ := adkengine.FormatSuspendedAction(
		"send_message",
		"pend-wa-2",
		"Confirmação necessária",
		map[string]any{
			"recipient": "5521998887777",
			"message":   "Chegando!",
		},
	)
	if wa == nil {
		t.Fatalf("esperava wa != nil")
	}
	if wa.RecipientPhone != "(21) 99888-7777" {
		t.Fatalf("RecipientPhone = %q, want (21) 99888-7777", wa.RecipientPhone)
	}
}
