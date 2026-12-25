package gworkspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	_ "modernc.org/sqlite"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type staticTokenProvider string

func (s staticTokenProvider) GetAccessToken(ctx context.Context, userID string) (string, error) {
	return string(s), nil
}

func TestMarkdownToDocsRequests(t *testing.T) {
	md := "# Título\n\n- Item **importante**\nTexto final"
	reqs := MarkdownToDocsRequests(md, 1)
	if len(reqs) < 5 {
		t.Fatalf("esperava requests de insertText, heading, bullet e bold, obteve %d", len(reqs))
	}
}

func TestGoogleWorkspaceToolset_DriveDocsSheetsAndGuards(t *testing.T) {
	var docsBatchCalled bool
	var sheetsUpdateCalled bool

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/drive/v3/files"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"files": []DriveFile{{ID: "doc1", Name: "Ata Reunião", MimeType: mimeGoogleDoc, WebViewLink: "https://docs.google.com/document/d/doc1/edit", Shared: true}},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/docs/v1/documents":
			_ = json.NewEncoder(w).Encode(map[string]string{"documentId": "doc_new", "title": "Dossiê"})
		case r.Method == http.MethodPost && strings.Contains(r.URL.Path, "/docs/v1/documents/doc_new:batchUpdate"):
			docsBatchCalled = true
			_ = json.NewEncoder(w).Encode(map[string]any{})
		case r.Method == http.MethodPost && r.URL.Path == "/sheets/v4/spreadsheets":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"spreadsheetId":  "sh_new",
				"spreadsheetUrl": "https://docs.google.com/spreadsheets/d/sh_new/edit",
				"properties":     map[string]string{"title": "Gastos 2026"},
			})
		case r.Method == http.MethodPost && strings.Contains(r.URL.Path, ":append"):
			_ = json.NewEncoder(w).Encode(map[string]any{})
		case r.Method == http.MethodPut && strings.Contains(r.URL.Path, "/sheets/v4/spreadsheets/"):
			sheetsUpdateCalled = true
			_ = json.NewEncoder(w).Encode(map[string]any{})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := NewClient(srv.Client())
	client.driveBaseURL = srv.URL + "/drive/v3"
	client.docsBaseURL = srv.URL + "/docs/v1"
	client.sheetsBaseURL = srv.URL + "/sheets/v4"

	ts := NewGoogleWorkspaceToolset(staticTokenProvider("tok-123"), client)

	// 1. WhatsApp de terceiros bloqueado
	_, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{
		UserID:               "u1",
		Channel:              "whatsapp",
		WhatsAppPrivateScope: false,
	}, "gdrive_search", json.RawMessage(`{"query":"ata"}`))
	if err == nil {
		t.Fatalf("esperava bloqueio quando WhatsAppPrivateScope=false")
	}

	// 2. HITL obrigatório em gsheets_update_range
	if isW, isD, _ := ts.IsWriteOperation("gsheets_update_range", json.RawMessage(`{"range":"A1:B2"}`)); !isW || !isD {
		t.Fatalf("gsheets_update_range deve exigir HITL obrigatório")
	}

	// 3. Drive search compartilhado marca tainted
	execCtx := &domain.ToolExecutionContext{UserID: "u1", Channel: "app_desktop"}
	resSearch, err := ts.Execute(context.Background(), execCtx, "gdrive_search", json.RawMessage(`{"query":"Ata"}`))
	if err != nil || !resSearch.MarksContextAsTainted {
		t.Fatalf("esperava busca Drive marcada como tainted, err=%v", err)
	}

	// 4. Criar Google Doc retorna ChatCard clicável
	resDoc, err := ts.Execute(context.Background(), execCtx, "gdocs_create", json.RawMessage(`{"title":"Dossiê","markdown_content":"# Resumo\n\n- **OK**"}`))
	if err != nil || !docsBatchCalled || len(resDoc.Cards) != 1 || resDoc.Cards[0].Type != "gdocs" {
		t.Fatalf("gdocs_create inesperado: err=%v batch=%v cards=%+v", err, docsBatchCalled, resDoc.Cards)
	}

	// 5. Criar planilha + update_range
	resSheet, err := ts.Execute(context.Background(), execCtx, "gsheets_create", json.RawMessage(`{"title":"Gastos 2026","headers":["Item","Valor"]}`))
	if err != nil || len(resSheet.Cards) != 1 || resSheet.Cards[0].Type != "gsheets" {
		t.Fatalf("gsheets_create inesperado: err=%v cards=%+v", err, resSheet.Cards)
	}
	if _, err := ts.Execute(context.Background(), execCtx, "gsheets_update_range", json.RawMessage(`{"spreadsheet_id":"sh_new","range":"Dados!A2:B2","values":[["Café",12]]}`)); err != nil || !sheetsUpdateCalled {
		t.Fatalf("gsheets_update_range falhou: err=%v called=%v", err, sheetsUpdateCalled)
	}
}

func TestTokenStore_ZeroMigrationPersistence(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	_, err = db.Exec(`CREATE TABLE calendar_integrations (
		id TEXT PRIMARY KEY, user_id TEXT NOT NULL, provider TEXT NOT NULL,
		account_email TEXT NOT NULL, encrypted_credentials TEXT NOT NULL,
		calendar_id TEXT NOT NULL DEFAULT 'primary', calendar_name TEXT,
		sync_token TEXT, channel_id TEXT, channel_expiration DATETIME,
		status TEXT NOT NULL DEFAULT 'active', last_synced_at DATETIME,
		created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
	);
	CREATE UNIQUE INDEX idx_cal_integrations_user_prov ON calendar_integrations(user_id, provider, account_email);`)
	if err != nil {
		t.Fatal(err)
	}

	store := NewTokenStore(db, "12345678901234567890123456789012", "", "")
	if err := store.SaveWorkspaceTokens(context.Background(), "u1", "andre@gmail.com", "acc-1", "ref-1", 3600); err != nil {
		t.Fatalf("SaveWorkspaceTokens falhou: %v", err)
	}

	st, err := store.GetStatus(context.Background(), "u1")
	if err != nil || !st.Connected || st.Email != "andre@gmail.com" {
		t.Fatalf("GetStatus inesperado: %+v err=%v", st, err)
	}
	tok, err := store.GetAccessToken(context.Background(), "u1")
	if err != nil || tok != "acc-1" {
		t.Fatalf("GetAccessToken inesperado: %q err=%v", tok, err)
	}
	if err := store.Disconnect(context.Background(), "u1"); err != nil {
		t.Fatal(err)
	}
	st2, _ := store.GetStatus(context.Background(), "u1")
	if st2.Connected {
		t.Fatalf("esperava desconectado após Disconnect")
	}
}
