package composio

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

func TestCuratedCatalog_Integrity(t *testing.T) {
	if len(CuratedCatalog) != 43 {
		t.Fatalf("esperava 43 toolkits curados, encontrei %d", len(CuratedCatalog))
	}
	seen := make(map[string]bool, len(CuratedCatalog))
	for _, tk := range CuratedCatalog {
		if tk.Slug == "" || tk.AuthConfigID == "" || !strings.HasPrefix(tk.AuthConfigID, "ac_") || tk.Category == "" || tk.DisplayName == "" {
			t.Fatalf("toolkit incompleto: %#v", tk)
		}
		if seen[tk.Slug] {
			t.Fatalf("slug duplicado: %s", tk.Slug)
		}
		seen[tk.Slug] = true
	}
	if _, ok := FindCuratedToolkit("FATHOM"); !ok {
		t.Fatal("esperava encontrar fathom (case-insensitive)")
	}
	if _, ok := FindCuratedToolkit("nonexistent_app"); ok {
		t.Fatal("não deveria encontrar toolkit fora da allowlist")
	}
}

func withAuthUser(req *http.Request, userID string) *http.Request {
	return req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, userID))
}

func TestComposioHandlers_EndToEnd(t *testing.T) {
	var capturedSessionBody map[string]any
	var capturedLinkBody map[string]any
	mockAPI := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != "test-composio-key" {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/api/v3/connected_accounts":
			_, _ = w.Write([]byte(`{"items":[{"id":"ca_123","user_id":"user-1","alias":"Pessoal","status":"ACTIVE","toolkit":{"slug":"fathom"}},{"id":"ca_456","user_id":"user-1","alias":"Trabalho","status":"ACTIVE","toolkit":{"slug":"fathom"}}]}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/v3/toolkits":
			if r.URL.Query().Get("cursor") == "page2" {
				_, _ = w.Write([]byte(`{"items":[{"slug":"fathom","meta":{"logo":"https://cdn.example/fathom.png"}}],"next_cursor":""}`))
			} else {
				_, _ = w.Write([]byte(`{"items":[{"slug":"notion","meta":{"logo":"https://cdn.example/notion.png"}}],"next_cursor":"page2"}`))
			}
		case r.Method == http.MethodPost && r.URL.Path == "/api/v3/connected_accounts/link":
			_ = json.NewDecoder(r.Body).Decode(&capturedLinkBody)
			_, _ = w.Write([]byte(`{"link_token":"lt_1","redirect_url":"https://connect.composio.dev/link/ln_1","expires_at":"2026-12-21T00:00:00Z","connected_account_id":"ca_new"}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/v3/connected_accounts/ca_123":
			_, _ = w.Write([]byte(`{"id":"ca_123","user_id":"user-1","status":"ACTIVE","toolkit":{"slug":"fathom"}}`))
		case r.Method == http.MethodGet && r.URL.Path == "/api/v3/connected_accounts/ca_other":
			_, _ = w.Write([]byte(`{"id":"ca_other","user_id":"user-2","status":"ACTIVE","toolkit":{"slug":"slack"}}`))
		case r.Method == http.MethodDelete && r.URL.Path == "/api/v3/connected_accounts/ca_123":
			if r.URL.Query().Get("revoke_on_delete") != "true" {
				t.Errorf("esperava revoke_on_delete=true")
			}
			_, _ = w.Write([]byte(`{"success":true}`))
		case r.Method == http.MethodPost && r.URL.Path == "/api/v3.1/tool_router/session":
			_ = json.NewDecoder(r.Body).Decode(&capturedSessionBody)
			_, _ = w.Write([]byte(`{"session_id":"trs_abc","mcp":{"type":"http","url":"https://backend.composio.dev/tool_router/v3/trs_abc/mcp"}}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer mockAPI.Close()

	client := NewClient("test-composio-key", mockAPI.Client())
	client.SetBaseURL(mockAPI.URL)

	var triggered TriggerWebhookEvent
	h := NewHandler(client, "https://vito.rasppi.cloud", "sign-secret-key-32-bytes-minimum", "wh-secret-test", func(_ context.Context, evt TriggerWebhookEvent) {
		triggered = evt
	})

	r := chi.NewRouter()
	h.RegisterPublicRoutes(r)
	h.RegisterProtectedRoutes(r)

	// 1. GET /catalog
	req := withAuthUser(httptest.NewRequest(http.MethodGet, "/integrations/composio/catalog", nil), "user-1")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("catalog retornou %d: %s", rec.Code, rec.Body.String())
	}
	var catResp struct {
		Configured bool          `json:"configured"`
		Categories []string      `json:"categories"`
		Items      []CatalogItem `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &catResp); err != nil {
		t.Fatal(err)
	}
	if !catResp.Configured || len(catResp.Categories) != 5 || len(catResp.Items) != 43 {
		t.Fatalf("resposta catálogo inesperada: configured=%v cats=%d items=%d", catResp.Configured, len(catResp.Categories), len(catResp.Items))
	}
	var fathomFound bool
	for _, it := range catResp.Items {
		if it.Slug == "fathom" {
			fathomFound = true
			if !it.Connected || it.ConnectedAccountID != "ca_123" || it.AccountCount != 2 || len(it.Accounts) != 2 || it.Logo != "https://cdn.example/fathom.png" {
				t.Fatalf("fathom inesperado: %#v", it)
			}
		}
	}
	if !fathomFound {
		t.Fatal("fathom não encontrado no catálogo")
	}

	// 2. POST /connect (sucesso com alias e slug inválido)
	req = withAuthUser(httptest.NewRequest(http.MethodPost, "/integrations/composio/connect", strings.NewReader(`{"slug":"gmail","alias":"Trabalho"}`)), "user-1")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), "connect.composio.dev/link/ln_1") {
		t.Fatalf("connect falhou: %d %s", rec.Code, rec.Body.String())
	}
	if capturedLinkBody["alias"] != "Trabalho" {
		t.Fatalf("esperava alias=Trabalho no link body, veio %#v", capturedLinkBody)
	}

	req = withAuthUser(httptest.NewRequest(http.MethodPost, "/integrations/composio/connect", strings.NewReader(`{"slug":"unauthorized_app"}`)), "user-1")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("esperava 400 para slug inválido, veio %d", rec.Code)
	}

	// 3. GET /callback (state válido vs adulterado)
	validState, err := h.signState("user-1", "fathom")
	if err != nil {
		t.Fatal(err)
	}
	cbReq := httptest.NewRequest(http.MethodGet, "/integrations/composio/callback?state="+url.QueryEscape(validState)+"&status=success&connected_account_id=ca_123", nil)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, cbReq)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Fathom conectado!") {
		t.Fatalf("callback válido falhou: %d %s", rec.Code, rec.Body.String())
	}

	badCb := httptest.NewRequest(http.MethodGet, "/integrations/composio/callback?state=tampered.state&status=success&connected_account_id=ca_123", nil)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, badCb)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("esperava 400 para state adulterado, veio %d", rec.Code)
	}

	// 4. DELETE /accounts/{id} (dono 200 vs outro usuário 403)
	delOther := withAuthUser(httptest.NewRequest(http.MethodDelete, "/integrations/composio/accounts/ca_other", nil), "user-1")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, delOther)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("esperava 403 ao tentar desconectar conta de outro usuário, veio %d", rec.Code)
	}

	delOwn := withAuthUser(httptest.NewRequest(http.MethodDelete, "/integrations/composio/accounts/ca_123", nil), "user-1")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, delOwn)
	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200 ao desconectar própria conta, veio %d: %s", rec.Code, rec.Body.String())
	}

	// 5. POST /webhooks/composio (assinatura válida vs inválida)
	whBody := []byte(`{"type":"composio.trigger.message","metadata":{"trigger_slug":"FATHOM_NEW_MEETING","user_id":"user-1"},"data":{"id":"m1"}}`)
	mac := hmac.New(sha256.New, []byte("wh-secret-test"))
	mac.Write([]byte("msg_1.1700000000."))
	mac.Write(whBody)
	sig := "v1," + base64.StdEncoding.EncodeToString(mac.Sum(nil))

	whBad := httptest.NewRequest(http.MethodPost, "/webhooks/composio", bytes.NewReader(whBody))
	whBad.Header.Set("webhook-id", "msg_1")
	whBad.Header.Set("webhook-timestamp", "1700000000")
	whBad.Header.Set("webhook-signature", "v1,invalida")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, whBad)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("esperava 401 para assinatura inválida, veio %d", rec.Code)
	}

	whOK := httptest.NewRequest(http.MethodPost, "/webhooks/composio", bytes.NewReader(whBody))
	whOK.Header.Set("webhook-id", "msg_1")
	whOK.Header.Set("webhook-timestamp", "1700000000")
	whOK.Header.Set("webhook-signature", sig)
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, whOK)
	if rec.Code != http.StatusOK || triggered.Type != "composio.trigger.message" {
		t.Fatalf("webhook válido falhou: %d evt=%#v", rec.Code, triggered)
	}

	// 6. CreateToolRouterSession (verifica mcp.url e ausência de instant)
	sess, err := client.CreateToolRouterSession(context.Background(), "user-1", []string{"fathom", "notion"}, "https://vito.rasppi.cloud/api/v1/integrations/composio/callback")
	if err != nil {
		t.Fatalf("CreateToolRouterSession falhou: %v", err)
	}
	if sess.SessionID != "trs_abc" || !strings.Contains(sess.MCP.URL, "trs_abc/mcp") {
		t.Fatalf("sessão inesperada: %#v", sess)
	}
	if _, hasInstant := capturedSessionBody["instant"]; hasInstant {
		t.Fatalf("payload da sessão não deveria habilitar instant: %#v", capturedSessionBody)
	}
	tkCfg, _ := capturedSessionBody["toolkits"].(map[string]any)
	if tkCfg == nil || tkCfg["enable"] == nil || tkCfg["enabled"] != nil {
		t.Fatalf("payload toolkits deve usar 'enable' (API v3.1), veio: %#v", capturedSessionBody["toolkits"])
	}
	mcCfg, _ := capturedSessionBody["manage_connections"].(map[string]any)
	if mcCfg == nil || mcCfg["enable"] != true || mcCfg["enabled"] != nil {
		t.Fatalf("payload manage_connections deve usar 'enable' (API v3.1), veio: %#v", capturedSessionBody["manage_connections"])
	}
	acCfg, _ := capturedSessionBody["auth_configs"].(map[string]any)
	if acCfg == nil || acCfg["fathom"] != "ac_pUFUolTZdEhh" || acCfg["notion"] != "ac_wvubUJqO-Ca8" {
		t.Fatalf("payload deve vincular auth_configs explícitos do catálogo curado, veio: %#v", capturedSessionBody["auth_configs"])
	}
	maCfg, _ := capturedSessionBody["multi_account"].(map[string]any)
	if maCfg == nil || maCfg["enable"] != true {
		t.Fatalf("payload deve habilitar multi_account, veio: %#v", capturedSessionBody["multi_account"])
	}
}

func TestConnectedAccount_IdentityExtraction(t *testing.T) {
	// 1. Extração de state.val.email e ignorar valores redigidos
	var acc1 ConnectedAccount
	raw1 := `{"id":"ca_1","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"gmail"},"state":{"authScheme":"OAUTH2","val":{"email":"andre@vito.app","access_token":"REDACTED","displayName":"André"}}}`
	if err := json.Unmarshal([]byte(raw1), &acc1); err != nil {
		t.Fatalf("unmarshal falhou: %v", err)
	}
	if acc1.Email != "andre@vito.app" || acc1.AccountLabel != "andre@vito.app" {
		t.Fatalf("esperava email andre@vito.app, veio email=%q label=%q", acc1.Email, acc1.AccountLabel)
	}

	// 2. Extração de JWT id_token quando email direto não vem
	jwtPayload := base64.RawURLEncoding.EncodeToString([]byte(`{"email":"jwt@vito.app"}`))
	var acc2 ConnectedAccount
	raw2 := `{"id":"ca_2","user_id":"u1","status":"ACTIVE","toolkit":"circleback_mcp","data":{"id_token":"hdr.` + jwtPayload + `.sig","display_name":"ANDRE's workspace"}}`
	if err := json.Unmarshal([]byte(raw2), &acc2); err != nil {
		t.Fatalf("unmarshal jwt falhou: %v", err)
	}
	if acc2.Email != "jwt@vito.app" || acc2.AccountLabel != "jwt@vito.app" {
		t.Fatalf("esperava email do id_token jwt@vito.app, veio email=%q label=%q", acc2.Email, acc2.AccountLabel)
	}

	// 3. Fallback para label legível quando não há email e ignora REDACTED / ***
	var acc3 ConnectedAccount
	raw3 := `{"id":"ca_3","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"github"},"state":{"val":{"email":"REDACTED","login":"andrevmp"}}}`
	if err := json.Unmarshal([]byte(raw3), &acc3); err != nil {
		t.Fatalf("unmarshal label falhou: %v", err)
	}
	if acc3.Email != "" || acc3.AccountLabel != "andrevmp" {
		t.Fatalf("esperava fallback para label andrevmp, veio email=%q label=%q", acc3.Email, acc3.AccountLabel)
	}

	// 4. HandleCatalog expõe email e account_label no JSON
	mockAPI := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/v3/connected_accounts":
			_, _ = w.Write([]byte(`{"items":[{"id":"ca_em","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"gmail"},"state":{"val":{"email":"victor@example.com"}}}]}`))
		case "/api/v3/toolkits":
			_, _ = w.Write([]byte(`{"items":[],"next_cursor":""}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer mockAPI.Close()
	client := NewClient("test-key", mockAPI.Client())
	client.SetBaseURL(mockAPI.URL)
	h := NewHandler(client, "https://vito.rasppi.cloud", "sign-secret-key-32-bytes-minimum", "wh", nil)
	r := chi.NewRouter()
	h.RegisterProtectedRoutes(r)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, withAuthUser(httptest.NewRequest(http.MethodGet, "/integrations/composio/catalog", nil), "u1"))
	if rec.Code != http.StatusOK {
		t.Fatalf("catalog retornou %d", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"email":"victor@example.com"`) || !strings.Contains(rec.Body.String(), `"account_label":"victor@example.com"`) {
		t.Fatalf("esperava email e account_label no catálogo, veio %s", rec.Body.String())
	}
}

func TestListConnectedAccounts_PaginationAndCatalogFailure(t *testing.T) {
	var seenLimits []string
	var seenCursors []string
	mockAPI := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path != "/api/v3/connected_accounts" {
			http.NotFound(w, r)
			return
		}
		seenLimits = append(seenLimits, r.URL.Query().Get("limit"))
		cur := r.URL.Query().Get("cursor")
		seenCursors = append(seenCursors, cur)
		switch cur {
		case "":
			_, _ = w.Write([]byte(`{"items":[{"id":"ca_1","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"notion"}},{"id":"ca_2","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"github"}}],"next_cursor":"p2"}`))
		case "p2":
			// ca_2 duplicado de propósito para garantir deduplicação entre páginas
			_, _ = w.Write([]byte(`{"items":[{"id":"ca_2","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"github"}},{"id":"ca_3","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"canva"}}],"next_cursor":"p3"}`))
		case "p3":
			// cursor repetido de propósito para garantir parada contra loop infinito
			_, _ = w.Write([]byte(`{"items":[{"id":"ca_4","user_id":"u1","status":"ACTIVE","toolkit":{"slug":"miro"}}],"next_cursor":"p3"}`))
		default:
			t.Fatalf("cursor inesperado: %q", cur)
		}
	}))
	defer mockAPI.Close()

	client := NewClient("test-key", mockAPI.Client())
	client.SetBaseURL(mockAPI.URL)

	accounts, err := client.ListConnectedAccounts(context.Background(), "u1")
	if err != nil {
		t.Fatalf("ListConnectedAccounts falhou: %v", err)
	}
	if len(accounts) != 4 {
		t.Fatalf("esperava 4 contas únicas paginadas, veio %d: %#v", len(accounts), accounts)
	}
	for i, lim := range seenLimits {
		if lim != "100" {
			t.Fatalf("chamada %d deveria enviar limit=100, enviou %q", i, lim)
		}
	}
	if len(seenCursors) != 3 || seenCursors[0] != "" || seenCursors[1] != "p2" || seenCursors[2] != "p3" {
		t.Fatalf("sequência de cursores inesperada: %#v", seenCursors)
	}

	// Quando Composio falha ao listar contas, /catalog deve retornar 502 (nunca 200 com tudo desconectado).
	errAPI := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "upstream down", http.StatusInternalServerError)
	}))
	defer errAPI.Close()

	errClient := NewClient("test-key", errAPI.Client())
	errClient.SetBaseURL(errAPI.URL)
	h := NewHandler(errClient, "https://vito.rasppi.cloud", "sign-secret-key-32-bytes-minimum", "wh", nil)
	r := chi.NewRouter()
	h.RegisterProtectedRoutes(r)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, withAuthUser(httptest.NewRequest(http.MethodGet, "/integrations/composio/catalog", nil), "u1"))
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("esperava 502 quando Composio falha, veio %d: %s", rec.Code, rec.Body.String())
	}
}
