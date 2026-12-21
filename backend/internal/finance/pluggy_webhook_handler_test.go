package finance_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
)

type recordingSilentPush struct {
	calls []struct {
		userID   string
		priority string
		data     map[string]interface{}
	}
}

func (r *recordingSilentPush) SendPushToUser(userID, title, body, priority string, data map[string]interface{}) (int, error) {
	r.calls = append(r.calls, struct {
		userID   string
		priority string
		data     map[string]interface{}
	}{userID: userID, priority: priority, data: data})
	return 1, nil
}

func TestPluggyWebhookHandler_AuthAndSilentPush(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "pluggy_webhook.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	userID := "user-wh-1"
	userRepo := repository.NewUserRepository(db)
	if err := userRepo.Create(&domain.User{
		ID:        userID,
		Name:      "Webhook User",
		Email:     "wh@test.com",
		CreatedAt: time.Now().UTC(),
		UpdatedAt: time.Now().UTC(),
	}); err != nil {
		t.Fatal(err)
	}

	repo := finance.NewFinanceRepository(db)
	if err := repo.UpsertConnection(t.Context(), &domain.FinanceConnection{
		ID:              "conn-wh-1",
		UserID:          userID,
		PluggyItemID:    "item-wh-123",
		ConnectorID:     212,
		InstitutionName: "Nubank",
		Status:          domain.ConnectionStatusUpdating,
	}); err != nil {
		t.Fatal(err)
	}

	push := &recordingSilentPush{}
	h := finance.NewPluggyWebhookHandler(repo, push, "segredo-super-forte", "https://vito.rasppi.cloud")

	// 1. Segredo inválido -> 401
	badReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy", bytes.NewReader([]byte(`{"event":"item/updated","itemId":"item-wh-123"}`)))
	badReq.Header.Set("X-Pluggy-Webhook-Secret", "errado")
	badRec := httptest.NewRecorder()
	h.HandleWebhook(badRec, badReq)
	if badRec.Code != http.StatusUnauthorized {
		t.Fatalf("esperava 401 com segredo inválido, obteve %d", badRec.Code)
	}

	// 2. Segredo válido -> 200, atualiza last_webhook_at / pluggy_last_updated_at e dispara silent push
	goodBody, _ := json.Marshal(domain.PluggyWebhookEvent{
		Event:  "item/updated",
		ItemID: "item-wh-123",
	})
	goodReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy", bytes.NewReader(goodBody))
	goodReq.Header.Set("X-Pluggy-Webhook-Secret", "segredo-super-forte")
	goodRec := httptest.NewRecorder()
	h.HandleWebhook(goodRec, goodReq)
	if goodRec.Code != http.StatusOK {
		t.Fatalf("esperava 200 no webhook válido, obteve %d: %s", goodRec.Code, goodRec.Body.String())
	}

	if len(push.calls) != 1 {
		t.Fatalf("esperava 1 silent push, obteve %d", len(push.calls))
	}
	if push.calls[0].userID != userID || push.calls[0].priority != "silent" || push.calls[0].data["type"] != "finance_pluggy_sync" {
		t.Fatalf("silent push inesperado: %+v", push.calls[0])
	}

	conn, err := repo.GetConnection(t.Context(), userID, "conn-wh-1")
	if err != nil {
		t.Fatal(err)
	}
	if conn.Status != domain.ConnectionStatusUpdated || conn.LastWebhookAt == nil || conn.PluggyLastUpdatedAt == nil {
		t.Fatalf("telemetria de webhook não persistida: %+v", conn)
	}

	// 3. Item desconhecido -> 200 idempotente sem push
	unknownReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy?secret=segredo-super-forte", bytes.NewReader([]byte(`{"event":"transactions/created","itemId":"nao-existe"}`)))
	unknownRec := httptest.NewRecorder()
	h.HandleWebhook(unknownRec, unknownReq)
	if unknownRec.Code != http.StatusOK || len(push.calls) != 1 {
		t.Fatalf("item desconhecido não deveria disparar push: code=%d calls=%d", unknownRec.Code, len(push.calls))
	}
}

func withWebhookAuthUser(req *http.Request, userID string) *http.Request {
	return req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, userID))
}

func TestPluggyWebhookHandler_PerUserBYOKAndFailClosed(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "pluggy_webhook_byok.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	userRepo := repository.NewUserRepository(db)
	for _, u := range []struct{ id, email string }{
		{"user-byok-a", "a@test.com"},
		{"user-byok-b", "b@test.com"},
	} {
		if err := userRepo.Create(&domain.User{
			ID:        u.id,
			Name:      u.id,
			Email:     u.email,
			CreatedAt: time.Now().UTC(),
			UpdatedAt: time.Now().UTC(),
		}); err != nil {
			t.Fatal(err)
		}
	}

	repo := finance.NewFinanceRepository(db)
	if err := repo.UpsertConnection(t.Context(), &domain.FinanceConnection{
		ID:              "conn-a",
		UserID:          "user-byok-a",
		PluggyItemID:    "item-owner-a",
		ConnectorID:     212,
		InstitutionName: "Nubank",
		Status:          domain.ConnectionStatusUpdated,
	}); err != nil {
		t.Fatal(err)
	}

	push := &recordingSilentPush{}
	// Sem secret global no .env -> deve operar 100% fail-closed com segredo por usuário
	h := finance.NewPluggyWebhookHandler(repo, push, "", "https://vito.rasppi.cloud")

	// 1. Fail-closed sem segredo -> 401
	noSecretReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy", bytes.NewReader([]byte(`{"event":"item/updated","itemId":"item-owner-a"}`)))
	noSecretRec := httptest.NewRecorder()
	h.HandleWebhook(noSecretRec, noSecretReq)
	if noSecretRec.Code != http.StatusUnauthorized {
		t.Fatalf("esperava 401 fail-closed sem segredo, obteve %d", noSecretRec.Code)
	}

	// 2. GetWebhookConfig cria segredo único por usuário (inativo por padrão)
	getRecA := httptest.NewRecorder()
	h.GetWebhookConfig(getRecA, withWebhookAuthUser(httptest.NewRequest(http.MethodGet, "/api/v1/finance/webhook-config", nil), "user-byok-a"))
	if getRecA.Code != http.StatusOK {
		t.Fatalf("GetWebhookConfig A falhou: %d %s", getRecA.Code, getRecA.Body.String())
	}
	var cfgA struct {
		Enabled         bool    `json:"enabled"`
		Secret          string  `json:"secret"`
		WebhookURL      string  `json:"webhook_url"`
		PluggyWebhookID string  `json:"pluggy_webhook_id"`
		LastTriggeredAt *string `json:"last_triggered_at"`
	}
	if err := json.Unmarshal(getRecA.Body.Bytes(), &cfgA); err != nil {
		t.Fatal(err)
	}
	if cfgA.Enabled || cfgA.Secret == "" {
		t.Fatalf("config inicial inesperada: %+v", cfgA)
	}

	// Segredo ainda desabilitado -> 401
	disabledReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy?secret="+cfgA.Secret, bytes.NewReader([]byte(`{"event":"item/updated","itemId":"item-owner-a"}`)))
	disabledRec := httptest.NewRecorder()
	h.HandleWebhook(disabledRec, disabledReq)
	if disabledRec.Code != http.StatusUnauthorized {
		t.Fatalf("esperava 401 com webhook desabilitado, obteve %d", disabledRec.Code)
	}

	// 3. Habilitar webhook do usuário A -> webhook passa a autenticar e disparar push
	putRecA := httptest.NewRecorder()
	putReqA := withWebhookAuthUser(httptest.NewRequest(http.MethodPut, "/api/v1/finance/webhook-config", bytes.NewReader([]byte(`{"enabled":true,"pluggy_webhook_id":"wh-pluggy-1"}`))), "user-byok-a")
	h.UpdateWebhookConfig(putRecA, putReqA)
	if putRecA.Code != http.StatusOK {
		t.Fatalf("UpdateWebhookConfig A falhou: %d %s", putRecA.Code, putRecA.Body.String())
	}

	validReqA := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy?secret="+cfgA.Secret, bytes.NewReader([]byte(`{"event":"transactions/created","itemId":"item-owner-a"}`)))
	validRecA := httptest.NewRecorder()
	h.HandleWebhook(validRecA, validReqA)
	if validRecA.Code != http.StatusOK || len(push.calls) != 1 || push.calls[0].userID != "user-byok-a" {
		t.Fatalf("esperava 200 e 1 push para user-byok-a: code=%d body=%s calls=%+v", validRecA.Code, validRecA.Body.String(), push.calls)
	}

	getAfterRec := httptest.NewRecorder()
	h.GetWebhookConfig(getAfterRec, withWebhookAuthUser(httptest.NewRequest(http.MethodGet, "/api/v1/finance/webhook-config", nil), "user-byok-a"))
	var cfgAAfter struct {
		LastTriggeredAt *string `json:"last_triggered_at"`
	}
	_ = json.Unmarshal(getAfterRec.Body.Bytes(), &cfgAAfter)
	if cfgAAfter.LastTriggeredAt == nil || *cfgAAfter.LastTriggeredAt == "" {
		t.Fatalf("esperava last_triggered_at preenchido após disparo válido")
	}

	// 4. Isolamento cross-user: usuário B habilitado tentando acionar item do usuário A -> matched:false e 0 pushes
	getRecB := httptest.NewRecorder()
	h.GetWebhookConfig(getRecB, withWebhookAuthUser(httptest.NewRequest(http.MethodGet, "/api/v1/finance/webhook-config", nil), "user-byok-b"))
	var cfgB struct {
		Secret string `json:"secret"`
	}
	_ = json.Unmarshal(getRecB.Body.Bytes(), &cfgB)
	h.UpdateWebhookConfig(httptest.NewRecorder(), withWebhookAuthUser(httptest.NewRequest(http.MethodPut, "/api/v1/finance/webhook-config", bytes.NewReader([]byte(`{"enabled":true}`))), "user-byok-b"))

	crossReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy?secret="+cfgB.Secret, bytes.NewReader([]byte(`{"event":"item/updated","itemId":"item-owner-a"}`)))
	crossRec := httptest.NewRecorder()
	h.HandleWebhook(crossRec, crossReq)
	var crossBody map[string]any
	_ = json.Unmarshal(crossRec.Body.Bytes(), &crossBody)
	if crossRec.Code != http.StatusOK || crossBody["matched"] != false || len(push.calls) != 1 {
		t.Fatalf("isolamento cross-user violado: code=%d body=%v calls=%d", crossRec.Code, crossBody, len(push.calls))
	}

	// 5. Rotação de segredo invalida o segredo anterior (401) e aceita o novo (200)
	rotRec := httptest.NewRecorder()
	h.RotateWebhookSecret(rotRec, withWebhookAuthUser(httptest.NewRequest(http.MethodPost, "/api/v1/finance/webhook-config/rotate", nil), "user-byok-a"))
	if rotRec.Code != http.StatusOK {
		t.Fatalf("RotateWebhookSecret falhou: %d", rotRec.Code)
	}
	var rotated struct {
		Secret string `json:"secret"`
	}
	_ = json.Unmarshal(rotRec.Body.Bytes(), &rotated)
	if rotated.Secret == "" || rotated.Secret == cfgA.Secret {
		t.Fatalf("segredo não rotacionou: antigo=%s novo=%s", cfgA.Secret, rotated.Secret)
	}

	oldReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy?secret="+cfgA.Secret, bytes.NewReader([]byte(`{"event":"item/updated","itemId":"item-owner-a"}`)))
	oldRec := httptest.NewRecorder()
	h.HandleWebhook(oldRec, oldReq)
	if oldRec.Code != http.StatusUnauthorized {
		t.Fatalf("segredo antigo deveria retornar 401 após rotação, obteve %d", oldRec.Code)
	}

	newReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/pluggy?secret="+rotated.Secret, bytes.NewReader([]byte(`{"event":"item/updated","itemId":"item-owner-a"}`)))
	newRec := httptest.NewRecorder()
	h.HandleWebhook(newRec, newReq)
	if newRec.Code != http.StatusOK || len(push.calls) != 2 {
		t.Fatalf("novo segredo deveria funcionar e disparar push: code=%d calls=%d", newRec.Code, len(push.calls))
	}
}

func TestPluggyWebhookHandler_TestWebhook(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "pluggy_webhook_test_endpoint.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	userID := "user-wh-test"
	userRepo := repository.NewUserRepository(db)
	if err := userRepo.Create(&domain.User{
		ID:        userID,
		Name:      "Webhook Tester",
		Email:     "whtest@test.com",
		CreatedAt: time.Now().UTC(),
		UpdatedAt: time.Now().UTC(),
	}); err != nil {
		t.Fatal(err)
	}

	repo := finance.NewFinanceRepository(db)
	push := &recordingSilentPush{}
	h := finance.NewPluggyWebhookHandler(repo, push, "", "https://vito.rasppi.cloud")

	rec := httptest.NewRecorder()
	req := withWebhookAuthUser(httptest.NewRequest(http.MethodPost, "/api/v1/finance/webhook-config/test", nil), userID)
	h.TestWebhook(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200 no TestWebhook, obteve %d: %s", rec.Code, rec.Body.String())
	}

	var resp struct {
		OK             bool   `json:"ok"`
		WebhookURL     string `json:"webhook_url"`
		Enabled        bool   `json:"enabled"`
		HealthStatus   string `json:"health_status"`
		PushDispatched int    `json:"push_dispatched"`
		TestedAt       string `json:"tested_at"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if !resp.OK || resp.PushDispatched != 1 || resp.TestedAt == "" || resp.HealthStatus != "disabled" {
		t.Fatalf("resposta inesperada no TestWebhook: %+v", resp)
	}
	if len(push.calls) != 1 || push.calls[0].data["test"] != true || push.calls[0].data["type"] != "finance_pluggy_sync" {
		t.Fatalf("silent push de teste inesperado: %+v", push.calls)
	}
}
