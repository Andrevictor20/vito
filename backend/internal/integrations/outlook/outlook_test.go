package outlook

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/catalog/connectors"
	"github.com/andrevmp/vito/backend/internal/integrations/restengine"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestOutlook_DeltaSyncAndDeclarativeToolset(t *testing.T) {
	manifests, err := restengine.LoadManifests(connectors.ConnectorFS)
	if err != nil {
		t.Fatal(err)
	}
	var outlookManifest *restengine.ConnectorManifest
	for _, m := range manifests {
		if m.ProviderKey == "microsoft" {
			outlookManifest = m
			break
		}
	}
	if outlookManifest == nil {
		t.Fatal("manifesto outlook.json não encontrado")
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer ms_tok_123" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/me/calendarView/delta":
			_, _ = w.Write([]byte(`{"value":[{"id":"ev-1","subject":"Review Teams","isOnlineMeeting":true,"start":{"dateTime":"2026-12-14T14:00:00Z"},"end":{"dateTime":"2026-12-14T15:00:00Z"},"onlineMeeting":{"joinUrl":"https://teams.microsoft.com/l/1"}}],"@odata.deltaLink":"https://graph.microsoft.com/v1.0/me/calendarView/delta?$deltatoken=abc"}`))
		case "/me/messages":
			_, _ = w.Write([]byte(`{"value":[{"id":"msg-1","subject":"Fatura Cloud"}]}`))
		case "/me/sendMail":
			w.WriteHeader(http.StatusAccepted)
		}
	}))
	defer srv.Close()
	outlookManifest.BaseURL = srv.URL

	db, err := database.Open(filepath.Join(t.TempDir(), "outlook.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-ms', 'MS', 'ms@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	vaultSvc := vault.NewVaultService(vault.NewVaultRepository(db), vault.NewProviderRegistry(), "test-secret-key-at-least-32-bytes-long")
	_, err = vaultSvc.SaveSecretAccount(context.Background(), "u-ms", vault.SaveSecretAccountInput{
		ProviderKey: "microsoft",
		AuthMethod:  vault.AuthMethodOAuth2,
		Secrets:     map[string]string{"access_token": "ms_tok_123"},
	})
	if err != nil {
		t.Fatal(err)
	}

	// 1. Delta Sync
	prov := NewOutlookCalendarProvider(vaultSvc, srv.Client())
	prov.SetBaseURL(srv.URL)
	syncRes, err := prov.DeltaSync(context.Background(), "u-ms", "", time.Now(), time.Now().Add(24*time.Hour))
	if err != nil {
		t.Fatalf("DeltaSync falhou: %v", err)
	}
	if len(syncRes.Events) != 1 || !syncRes.Events[0].Online || syncRes.NextDeltaLink == "" {
		t.Fatalf("DeltaSync inesperado: %#v", syncRes)
	}

	// 2. Declarative Toolset: list_messages é leitura; send_mail é always_ask
	ts := NewOutlookToolset(outlookManifest, vaultSvc, srv.Client())
	isWMsg, _, _ := ts.IsWriteOperation("list_messages", nil)
	isWSend, _, prevSend := ts.IsWriteOperation("send_mail", json.RawMessage(`{"to":"a@b.com","subject":"Oi","body":"Teste"}`))
	if isWMsg || !isWSend || prevSend["always_ask"] != true {
		t.Fatalf("classificação Outlook inesperada: read=%v send=%v prev=%v", isWMsg, isWSend, prevSend)
	}

	msgRes, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-ms"}, "list_messages", json.RawMessage(`{"limit":"5"}`))
	if err != nil || msgRes.Status != "COMPLETED" {
		t.Fatalf("list_messages falhou: res=%#v err=%v", msgRes, err)
	}
}
