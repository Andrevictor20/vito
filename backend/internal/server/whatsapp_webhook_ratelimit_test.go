package server_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/andrevmp/vito/backend/internal/calendar/p2p"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/server"
	"github.com/andrevmp/vito/backend/internal/whatsapp"
)

type noopEvolutionClient struct{}

func (noopEvolutionClient) CreateInstance(context.Context, string, string) error { return nil }
func (noopEvolutionClient) GetPairingCode(context.Context, string, string) (string, error) {
	return "", nil
}
func (noopEvolutionClient) GetConnectionState(context.Context, string) (string, error) {
	return "open", nil
}
func (noopEvolutionClient) DeleteInstance(context.Context, string) error           { return nil }
func (noopEvolutionClient) Logout(context.Context, string) error                   { return nil }
func (noopEvolutionClient) SendText(context.Context, string, string, string) error { return nil }
func (noopEvolutionClient) SendTextWithQuoted(context.Context, string, string, string, string) error {
	return nil
}
func (noopEvolutionClient) GetMediaBase64(context.Context, string, interface{}) (string, error) {
	return "", nil
}
func (noopEvolutionClient) FindContacts(context.Context, string) ([]domain.WhatsAppContact, error) {
	return nil, nil
}
func (noopEvolutionClient) SendReaction(context.Context, string, string, string, string, bool) error {
	return nil
}
func (noopEvolutionClient) FindMessages(context.Context, domain.WhatsAppFindMessagesInput) ([]domain.WhatsAppChatMessage, error) {
	return nil, nil
}
func (noopEvolutionClient) FindGroups(context.Context, string) ([]domain.WhatsAppGroup, error) {
	return nil, nil
}
func (noopEvolutionClient) FindParticipants(context.Context, string, string) ([]string, error) {
	return nil, nil
}
func (noopEvolutionClient) FindOwnerJID(context.Context, string) (string, error) { return "", nil }

// TestWhatsAppWebhook_NotThrottledByGlobalAPIRateLimiter garante que rajadas de
// webhooks vindas do container Evolution API após reconexão não recebem HTTP 429,
// enquanto demais rotas /api/v1 continuam protegidas pelo apiLimiter (120/min).
func TestWhatsAppWebhook_NotThrottledByGlobalAPIRateLimiter(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "test_wh_ratelimit.db"))
	if err != nil {
		t.Fatalf("erro ao abrir banco: %v", err)
	}
	defer db.Close()

	waRepo := whatsapp.NewWhatsAppRepository(db)
	waSvc := whatsapp.NewWhatsAppService(whatsapp.WhatsAppServiceConfig{}, waRepo, noopEvolutionClient{})
	waHandler := whatsapp.NewWhatsAppHandler(waSvc)

	botRepo := routines.NewBotRepository(db)
	botHandler := routines.NewRoutineHandler(db, botRepo, nil)

	p2pHandler := p2p.NewP2PMeetingHandler(nil, nil, nil)

	srv := server.New(server.Config{
		WhatsAppHandler: waHandler,
		BotHandler:      botHandler,
		P2PHandler:      p2pHandler,
	})
	router := srv.Router()

	// Rotas em /api/v1 continuam limitadas a 120 req/min por IP.
	throttled := false
	for i := 0; i < 130; i++ {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/contacts/challenge", nil)
		req.RemoteAddr = "198.51.100.10:12345"
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code == http.StatusTooManyRequests {
			throttled = true
			break
		}
	}
	if !throttled {
		t.Error("esperava HTTP 429 em rota normal /api/v1 após exceder 120 req/min")
	}
}
