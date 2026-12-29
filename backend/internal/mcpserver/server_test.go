package mcpserver

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	_ "modernc.org/sqlite"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
)

type stubEngine struct{}

func (stubEngine) Run(_ context.Context, req domain.UnifiedAssistantRequest) (*domain.UnifiedAssistantResponse, error) {
	return &domain.UnifiedAssistantResponse{
		ThreadID:             "th-test",
		TurnID:               "tu-test-1",
		Reply:                "Bora, dei uma olhada na sua agenda — você quer ver o café com o Carlos ou o orçamento?",
		Text:                 "Bora, dei uma olhada na sua agenda — você quer ver o café com o Carlos ou o orçamento?",
		RequiresConfirmation: strings.Contains(strings.ToLower(req.Message), "pix"),
		Cards: []domain.ChatCard{
			{ID: "choice_1", Type: "choice_prompt", Title: "Qual assunto com o Carlos?"},
		},
		ModelUsed: "stub-v2",
	}, nil
}

func (stubEngine) RunStream(ctx context.Context, req domain.UnifiedAssistantRequest, _ func(ai.StreamDelta) error) (*domain.UnifiedAssistantResponse, error) {
	return stubEngine{}.Run(ctx, req)
}

func setupTestMCPServer(t *testing.T) (*Server, *chi.Mux, *sql.DB) {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	schema := `
	CREATE TABLE mcp_oauth_clients (client_id TEXT PRIMARY KEY, client_name TEXT NOT NULL, redirect_uris_json TEXT NOT NULL, grant_types_json TEXT NOT NULL, created_at TEXT NOT NULL);
	CREATE TABLE mcp_oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, scopes_json TEXT NOT NULL, code_challenge TEXT NOT NULL, code_challenge_method TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL);
	CREATE TABLE mcp_access_tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, client_id TEXT NOT NULL, client_name TEXT NOT NULL, token_prefix TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, scopes_json TEXT NOT NULL, expires_at TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT, created_at TEXT NOT NULL);
	CREATE TABLE mcp_oauth_refresh_tokens (token_hash TEXT PRIMARY KEY, access_token_id TEXT NOT NULL, user_id TEXT NOT NULL, client_id TEXT NOT NULL, scopes_json TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, created_at TEXT NOT NULL);
	CREATE TABLE autonomous_action_log (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, action_type TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, source_toolkit TEXT, source_routine_id TEXT, undo_supported INTEGER NOT NULL DEFAULT 0, undo_payload_json TEXT NOT NULL DEFAULT '{}', undo_expires_at TEXT, undone_at TEXT, created_at TEXT NOT NULL);
	CREATE TABLE todos (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0, due_date TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
	`
	if _, err := db.Exec(schema); err != nil {
		t.Fatalf("schema: %v", err)
	}
	srv := NewServer(Config{ReadDB: db, WriteDB: db, Engine: stubEngine{}})
	r := chi.NewRouter()
	srv.RegisterPublicRoutes(r)
	return srv, r, db
}

func pkceChallenge(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func TestPlano65_OAuth21PKCE_And_RefreshReuseRevokesAll(t *testing.T) {
	srv, r, _ := setupTestMCPServer(t)

	// 1. /mcp sem token -> 401 com WWW-Authenticate resource_metadata
	req := httptest.NewRequest(http.MethodPost, "/mcp", bytes.NewBufferString(`{"jsonrpc":"2.0","id":1,"method":"ping"}`))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("esperava 401 sem token, obteve %d", rec.Code)
	}
	if !strings.Contains(rec.Header().Get("WWW-Authenticate"), "oauth-protected-resource") {
		t.Fatalf("esperava header WWW-Authenticate com resource_metadata, obteve %q", rec.Header().Get("WWW-Authenticate"))
	}

	// 2. Discovery RFC 9728 / RFC 8414
	recMeta := httptest.NewRecorder()
	r.ServeHTTP(recMeta, httptest.NewRequest(http.MethodGet, "/.well-known/oauth-authorization-server", nil))
	if recMeta.Code != http.StatusOK || !strings.Contains(recMeta.Body.String(), "S256") {
		t.Fatalf("metadata OAuth inválido: %d %s", recMeta.Code, recMeta.Body.String())
	}

	// 3. Registro dinâmico + código PKCE S256
	client, err := srv.OAuth().RegisterClient("Antigravity", []string{"http://127.0.0.1:9999/cb"}, nil)
	if err != nil {
		t.Fatalf("register client: %v", err)
	}
	verifier := "super-secret-pkce-verifier-1234567890"
	code, err := srv.OAuth().CreateAuthCode(client.ClientID, "user-1", "http://127.0.0.1:9999/cb", []string{"chat", "inspect:ai", "read"}, pkceChallenge(verifier), "S256")
	if err != nil {
		t.Fatalf("create code: %v", err)
	}

	// 4. Verifier inválido deve falhar
	if _, err := srv.OAuth().ExchangeAuthCode(code, client.ClientID, "http://127.0.0.1:9999/cb", "wrong-verifier"); err == nil {
		t.Fatal("esperava erro para code_verifier inválido")
	}

	// 5. Troca válida via /oauth/token
	form := url.Values{
		"grant_type":    {"authorization_code"},
		"code":          {code},
		"client_id":     {client.ClientID},
		"redirect_uri":  {"http://127.0.0.1:9999/cb"},
		"code_verifier": {verifier},
	}
	recTok := httptest.NewRecorder()
	tokReq := httptest.NewRequest(http.MethodPost, "/oauth/token", strings.NewReader(form.Encode()))
	tokReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	r.ServeHTTP(recTok, tokReq)
	if recTok.Code != http.StatusOK {
		t.Fatalf("exchange code falhou: %d %s", recTok.Code, recTok.Body.String())
	}
	var pair TokenPair
	_ = json.Unmarshal(recTok.Body.Bytes(), &pair)
	if pair.AccessToken == "" || pair.RefreshToken == "" {
		t.Fatalf("par de tokens vazio: %+v", pair)
	}

	// 6. Rotação de refresh token funciona; reuso do antigo revoga toda a conexão
	pair2, err := srv.OAuth().RotateRefreshToken(pair.RefreshToken, client.ClientID)
	if err != nil || pair2.AccessToken == pair.AccessToken {
		t.Fatalf("rotação refresh falhou: %v", err)
	}
	if _, err := srv.OAuth().RotateRefreshToken(pair.RefreshToken, client.ClientID); err != ErrTokenReuse {
		t.Fatalf("esperava ErrTokenReuse no reuso, obteve %v", err)
	}
	if _, err := srv.OAuth().ValidateAccessToken(pair2.AccessToken); err == nil {
		t.Fatal("access token ativo deveria ter sido revogado após reuso do refresh token")
	}
}

func TestPlano65_MCPTools_Scopes_Chat_Inspect_And_Revoke(t *testing.T) {
	srv, r, _ := setupTestMCPServer(t)
	client, _ := srv.OAuth().RegisterClient("Antigravity", []string{"http://127.0.0.1:8888/cb"}, nil)
	pair, err := srv.OAuth().issueTokenPair("user-1", client.ClientID, client.ClientName, []string{"chat", "inspect:ai", "read"})
	if err != nil {
		t.Fatalf("issue token: %v", err)
	}

	callRPC := func(body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/mcp", bytes.NewBufferString(body))
		req.Header.Set("Authorization", "Bearer "+pair.AccessToken)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Escopo negado para escrita (write:reversible ausente)
	recDeny := callRPC(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"vito_task_create","arguments":{"title":"Teste"}}}`)
	if !strings.Contains(recDeny.Body.String(), `"isError":true`) || !strings.Contains(recDeny.Body.String(), "write:reversible") {
		t.Fatalf("esperava erro de escopo write:reversible, obteve %s", recDeny.Body.String())
	}

	// 2. vito_chat + vito_inspect_turn
	recChat := callRPC(`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"vito_chat","arguments":{"message":"mano, vê aquele esquema com o Carlos"}}}`)
	if recChat.Code != http.StatusOK || !strings.Contains(recChat.Body.String(), "choice_prompt") {
		t.Fatalf("vito_chat falhou: %d %s", recChat.Code, recChat.Body.String())
	}
	recInspect := callRPC(`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"vito_inspect_turn","arguments":{"turn_id":"tu-test-1"}}}`)
	if !strings.Contains(recInspect.Body.String(), "senso_v5") {
		t.Fatalf("vito_inspect_turn não retornou senso_v5: %s", recInspect.Body.String())
	}

	// 3. ConfirmationGate intacto via MCP
	recPix := callRPC(`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"vito_chat","arguments":{"message":"faz um pix de 500 pro João"}}}`)
	if !strings.Contains(recPix.Body.String(), `\"requires_confirmation\":true`) && !strings.Contains(recPix.Body.String(), `"requires_confirmation":true`) {
		t.Fatalf("pedido de pix via MCP deve exigir confirmação: %s", recPix.Body.String())
	}

	// 4. Revogação instantânea -> 401 imediato
	conns, _ := srv.OAuth().ListConnections("user-1")
	if len(conns) != 1 {
		t.Fatalf("esperava 1 conexão ativa, obteve %d", len(conns))
	}
	if ok, _ := srv.OAuth().RevokeConnection("user-1", conns[0].ID); !ok {
		t.Fatal("revogação retornou false")
	}
	recAfter := callRPC(`{"jsonrpc":"2.0","id":5,"method":"ping"}`)
	if recAfter.Code != http.StatusUnauthorized {
		t.Fatalf("esperava 401 imediato após revogação, obteve %d", recAfter.Code)
	}
}

func TestTurnTracePersistsAcrossServerRestart(t *testing.T) {
	srv1, _, db := setupTestMCPServer(t)
	srv1.recordTrace(TurnTrace{
		TurnID:    "tu-persist-1",
		ThreadID:  "th-1",
		UserID:    "user-1",
		Channel:   "mcp",
		Message:   "oi vito",
		Reply:     "olá",
		ModelUsed: "stub-v2",
		CreatedAt: "2026-12-28T21:00:00Z",
	})

	// Simula reinício criando um novo Server sobre o mesmo banco SQLite (memória vazia)
	srv2 := NewServer(Config{ReadDB: db, WriteDB: db, Engine: stubEngine{}})
	got, ok := srv2.getTrace("user-1", "tu-persist-1")
	if !ok {
		t.Fatalf("esperava recuperar trace persistido após reinício")
	}
	if got.TurnID != "tu-persist-1" || got.Reply != "olá" {
		t.Fatalf("trace recuperado inesperado: %+v", got)
	}
	if _, ok := srv2.getTrace("other-user", "tu-persist-1"); ok {
		t.Fatalf("não deveria retornar trace de outro usuário")
	}
}

func TestMCPTools_RealSchemaQueries(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	schema := `
	CREATE TABLE mcp_oauth_clients (client_id TEXT PRIMARY KEY, client_name TEXT NOT NULL, redirect_uris_json TEXT NOT NULL, grant_types_json TEXT NOT NULL, created_at TEXT NOT NULL);
	CREATE TABLE mcp_oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, scopes_json TEXT NOT NULL, code_challenge TEXT NOT NULL, code_challenge_method TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL);
	CREATE TABLE mcp_access_tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, client_id TEXT NOT NULL, client_name TEXT NOT NULL, token_prefix TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, scopes_json TEXT NOT NULL, expires_at TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT, created_at TEXT NOT NULL);
	CREATE TABLE mcp_oauth_refresh_tokens (token_hash TEXT PRIMARY KEY, access_token_id TEXT NOT NULL, user_id TEXT NOT NULL, client_id TEXT NOT NULL, scopes_json TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, created_at TEXT NOT NULL);
	CREATE TABLE autonomous_action_log (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, action_type TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, source_toolkit TEXT, source_routine_id TEXT, undo_supported INTEGER NOT NULL DEFAULT 0, undo_payload_json TEXT NOT NULL DEFAULT '{}', undo_expires_at TEXT, undone_at TEXT, created_at TEXT NOT NULL);
	CREATE TABLE todos (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', due_date TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
	CREATE TABLE triggers (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL);
	CREATE TABLE feed_items (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, body_markdown TEXT NOT NULL DEFAULT '', feedback_state TEXT NOT NULL DEFAULT 'none', created_at TEXT NOT NULL);
	INSERT INTO triggers (id, user_id, title, status, created_at) VALUES ('tr-1', 'user-1', 'Radar Diário', 'active', '2026-12-28T10:00:00Z');
	INSERT INTO feed_items (id, user_id, title, body_markdown, feedback_state, created_at) VALUES ('fi-1', 'user-1', 'Resumo', '**Tudo certo**', 'none', '2026-12-28T11:00:00Z');
	`
	if _, err := db.Exec(schema); err != nil {
		t.Fatalf("schema: %v", err)
	}

	srv := NewServer(Config{ReadDB: db, WriteDB: db, Engine: stubEngine{}})
	tok := &AuthTokenInfo{
		ID:         "tok-1",
		UserID:     "user-1",
		ClientName: "TestClient",
		Scopes:     []string{"read", "write:reversible"},
	}
	ctx := context.Background()

	// 1. vito_task_create
	createRes, isErr := srv.callTool(ctx, tok, "vito_task_create", json.RawMessage(`{"title":"Comprar café","due_date":"2026-12-29"}`))
	if isErr {
		t.Fatalf("vito_task_create falhou: %+v", createRes)
	}
	taskID, _ := createRes["id"].(string)
	if taskID == "" {
		t.Fatalf("vito_task_create não retornou id: %+v", createRes)
	}

	// 2. vito_tasks_list
	tasksRes, isErr := srv.callTool(ctx, tok, "vito_tasks_list", nil)
	if isErr {
		t.Fatalf("vito_tasks_list falhou: %+v", tasksRes)
	}
	if note, ok := tasksRes["note"]; ok {
		t.Fatalf("vito_tasks_list retornou nota de erro SQL: %v", note)
	}
	taskItems, _ := tasksRes["items"].([]map[string]any)
	if len(taskItems) != 1 || taskItems[0]["status"] != "pending" {
		t.Fatalf("vito_tasks_list inesperado: %+v", tasksRes)
	}

	// 3. vito_task_complete
	compRes, isErr := srv.callTool(ctx, tok, "vito_task_complete", json.RawMessage(`{"id":"`+taskID+`"}`))
	if isErr || compRes["updated"] != true {
		t.Fatalf("vito_task_complete falhou: %+v (isErr=%v)", compRes, isErr)
	}

	// 4. vito_routines_list
	routinesRes, isErr := srv.callTool(ctx, tok, "vito_routines_list", nil)
	if isErr {
		t.Fatalf("vito_routines_list falhou: %+v", routinesRes)
	}
	if note, ok := routinesRes["note"]; ok {
		t.Fatalf("vito_routines_list retornou nota de erro SQL: %v", note)
	}
	routineItems, _ := routinesRes["items"].([]map[string]any)
	if len(routineItems) != 1 || routineItems[0]["title"] != "Radar Diário" {
		t.Fatalf("vito_routines_list inesperado: %+v", routinesRes)
	}

	// 5. vito_feed_list
	feedRes, isErr := srv.callTool(ctx, tok, "vito_feed_list", nil)
	if isErr {
		t.Fatalf("vito_feed_list falhou: %+v", feedRes)
	}
	if note, ok := feedRes["note"]; ok {
		t.Fatalf("vito_feed_list retornou nota de erro SQL: %v", note)
	}
	feedItems, _ := feedRes["items"].([]map[string]any)
	if len(feedItems) != 1 || feedItems[0]["body_markdown"] != "**Tudo certo**" || feedItems[0]["feedback_state"] != "none" {
		t.Fatalf("vito_feed_list inesperado: %+v", feedRes)
	}

	// 6. vito_feed_dismiss
	dismissRes, isErr := srv.callTool(ctx, tok, "vito_feed_dismiss", json.RawMessage(`{"id":"fi-1"}`))
	if isErr || dismissRes["dismissed"] != true {
		t.Fatalf("vito_feed_dismiss falhou: %+v (isErr=%v)", dismissRes, isErr)
	}
	var feedbackState string
	if err := db.QueryRow(`SELECT feedback_state FROM feed_items WHERE id = 'fi-1'`).Scan(&feedbackState); err != nil {
		t.Fatalf("query feedback_state: %v", err)
	}
	if feedbackState != "muted" {
		t.Fatalf("esperava feedback_state='muted', obteve %q", feedbackState)
	}

	// 7. resource vito://feed/active
	feedBody, err := srv.readResource(ctx, tok, "vito://feed/active")
	if err != nil {
		t.Fatalf("readResource vito://feed/active falhou: %v", err)
	}
	if strings.Contains(feedBody, "tabela ou consulta indisponível") || !strings.Contains(feedBody, "body_markdown") {
		t.Fatalf("resource vito://feed/active inesperado: %s", feedBody)
	}
}
