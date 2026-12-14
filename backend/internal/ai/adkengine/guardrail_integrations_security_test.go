package adkengine

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestWhatsAppPublicDirectGuard_BlocksPrivateIntegrations(t *testing.T) {
	blockedToolsets := []domain.ToolsetName{
		domain.ToolsetConnectedAppsHub,
		domain.ToolsetTelegram,
		domain.ToolsetNotion,
		domain.ToolsetLinear,
		domain.ToolsetSlack,
		domain.ToolsetMapsCommute,
		domain.ToolsetOutlook,
		domain.ToolsetTrello,
		domain.ToolsetGoogleWorkspace,
	}

	publicCtx := &domain.ToolExecutionContext{
		UserID:               "u1",
		Channel:              "whatsapp",
		WhatsAppPrivateScope: false,
	}
	for _, ts := range blockedToolsets {
		if !isBlockedInWhatsAppPublicDirect(publicCtx, ts) {
			t.Fatalf("esperava bloqueio de %s quando WhatsAppPrivateScope=false", ts)
		}
	}

	privateCtx := &domain.ToolExecutionContext{
		UserID:               "u1",
		Channel:              "whatsapp",
		WhatsAppPrivateScope: true,
	}
	for _, ts := range blockedToolsets {
		if isBlockedInWhatsAppPublicDirect(privateCtx, ts) {
			t.Fatalf("não deveria bloquear %s quando WhatsAppPrivateScope=true", ts)
		}
	}

	if isBlockedInWhatsAppPublicDirect(publicCtx, domain.ToolsetWebSearch) {
		t.Fatal("pesquisa web pública não deveria ser bloqueada por WhatsAppPrivateScope")
	}
}
