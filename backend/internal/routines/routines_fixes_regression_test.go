package routines

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestCompileRoutine_LocalToolkitsAndMirrorToBotRepo(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "compile_mirror.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	// Cria usuário para satisfazer FK em proactive_triggers se aplicável.
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-cat', 'Ana', 'ana@example.com', 'hash', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`); err != nil {
		t.Fatalf("seed user: %v", err)
	}

	r2Repo := NewRoutines2Repo(db)
	botRepo := NewBotRepository(db)
	h := NewRoutines2Handler(r2Repo, func(_ *http.Request) string { return "u-cat" })
	h.SetBotRepository(botRepo)
	// Mesmo com mapa vazio, toolkits nativos locais (vito, web) não devem bloquear.
	h.SetConnectedToolkitsResolver(func(_ context.Context, _ string) map[string]bool {
		return map[string]bool{}
	})

	body := `{
		"title": "Monitor Poco X8 Pro",
		"goal_text": "Avisar se Poco X8 Pro cair abaixo de R$ 2.500,00",
		"archetype": "agent",
		"bound_toolkits": ["vito", "web"],
		"schedule_label": "A cada 1h",
		"confirm_persist": true
	}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/routines/compile", bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	rr := httptest.NewRecorder()
	h.Compile(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("esperado 200, obteve %d: %s", rr.Code, rr.Body.String())
	}
	var res CompileResult
	if err := json.Unmarshal(rr.Body.Bytes(), &res); err != nil {
		t.Fatalf("decode CompileResult: %v", err)
	}
	if res.NeedsClarify || res.PersistedRoutine == nil || res.PersistedRoutine.ID == "" {
		t.Fatalf("esperado rotina persistida sem clarificação, obteve %+v", res)
	}
	if res.PersistedRoutine.Archetype != "agent_routine" {
		t.Fatalf("archetype esperado agent_routine, obteve %q", res.PersistedRoutine.Archetype)
	}
	if res.PersistedRoutine.ScheduleMode != "interval" || res.PersistedRoutine.IntervalMinutes != 60 {
		t.Fatalf("schedule esperado interval/60, obteve %s/%d", res.PersistedRoutine.ScheduleMode, res.PersistedRoutine.IntervalMinutes)
	}

	bot, err := botRepo.GetByID(context.Background(), res.PersistedRoutine.ID, "u-cat")
	if err != nil || bot == nil {
		t.Fatalf("esperado espelho no BotRepositorySQLite: bot=%+v err=%v", bot, err)
	}
	if bot.Frequency != domain.FrequencyHourly {
		t.Fatalf("frequência esperada hourly, obteve %s", bot.Frequency)
	}
}

func TestBotTriggerToolset_StructuredCreationInference(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "chat_create.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-chat', 'Bia', 'bia@example.com', 'hash', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`); err != nil {
		t.Fatalf("seed user: %v", err)
	}

	botRepo := NewBotRepository(db)
	r2Repo := NewRoutines2Repo(db)
	ts := NewBotTriggerToolset()
	ts.SetBotRepository(botRepo, nil)
	ts.SetRoutines2Repo(r2Repo)

	raw := json.RawMessage(`{
		"title": "Monitorar Poco X8 Pro",
		"goal": "Avisar se Poco X8 Pro cair abaixo de R$ 2.500,00",
		"archetype": "monitor",
		"schedule_mode": "interval",
		"interval_minutes": 60
	}`)
	res, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u-chat"}, "create_bot", raw)
	if err != nil {
		t.Fatalf("create_bot: %v", err)
	}
	if !strings.Contains(res.SummaryForLLM, "Rotina") {
		t.Fatalf("esperado copy com 'Rotina', obteve %q", res.SummaryForLLM)
	}
	if len(res.Cards) == 0 || res.Cards[0].Type != "bot" || res.Cards[0].ActionLabel != "Ver rotina" {
		t.Fatalf("card inesperado: %+v", res.Cards)
	}

	bot, err := botRepo.GetByID(context.Background(), res.Cards[0].ID, "u-chat")
	if err != nil {
		t.Fatalf("GetByID: %v", err)
	}
	if bot.Frequency != domain.FrequencyHourly {
		t.Fatalf("frequência esperada hourly, obteve %s", bot.Frequency)
	}
	if bot.ConditionType != string(domain.ConditionPriceBelow) {
		t.Fatalf("condition_type esperado price_below, obteve %q", bot.ConditionType)
	}
	if bot.TargetValue != "R$ 2.500,00" {
		t.Fatalf("target_value esperado 'R$ 2.500,00', obteve %q", bot.TargetValue)
	}
}

func TestOfferURLSanitizationAndResolution(t *testing.T) {
	cases := []struct {
		url     string
		generic bool
	}{
		{"", true},
		{"https://www.mercadolivre.com.br", true},
		{"https://www.mercadolivre.com.br/", true},
		{"https://www.amazon.com.br/ofertas", true},
		{"https://produto.mercadolivre.com.br/MLB-12345-poco-x8-pro", false},
		{"https://www.amazon.com.br/dp/B0DT123456", false},
		{"https://www.amazon.com.br/?k=poco+x8+pro", false},
	}
	for _, tc := range cases {
		if got := IsGenericStoreHomepageURL(tc.url); got != tc.generic {
			t.Errorf("IsGenericStoreHomepageURL(%q) = %v, esperado %v", tc.url, got, tc.generic)
		}
	}

	offers := []domain.BotPriceOffer{
		{
			Store:   "Mercado Livre",
			Price:   2790,
			Display: "R$ 2.790,00",
			URL:     "https://www.mercadolivre.com.br/",
		},
		{
			Store:   "KaBuM",
			Price:   3299.9,
			Display: "R$ 3.299,90",
			URL:     "https://www.kabum.com.br/",
		},
	}
	sources := []domain.SearchSource{
		{Title: "ML Home", URL: "https://www.mercadolivre.com.br/"},
		{Title: "Poco X8 Pro ML", URL: "https://produto.mercadolivre.com.br/MLB-12345-poco-x8-pro"},
	}

	sanitized := SanitizeAndResolveOfferURLs(offers, sources)
	if sanitized[0].URL != "https://produto.mercadolivre.com.br/MLB-12345-poco-x8-pro" {
		t.Fatalf("esperado resolução para link direto do ML, obteve %q", sanitized[0].URL)
	}
	if sanitized[1].URL != "" {
		t.Fatalf("esperado URL vazia para KaBuM sem fonte direta, obteve %q", sanitized[1].URL)
	}
}

func TestRoutineRunner_ResolvesUnifiedRoutineWithoutLegacyBot(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "runner_unified.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-uni', 'Carlos', 'carlos@example.com', 'hash', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`); err != nil {
		t.Fatalf("seed user: %v", err)
	}

	r2Repo := NewRoutines2Repo(db)
	botRepo := NewBotRepository(db)
	rt, err := r2Repo.UpsertRoutine(context.Background(), Routine2{
		UserID:        "u-uni",
		Title:         "Monitor Unificado",
		Category:      "Compras",
		Enabled:       true,
		GoalText:      "Acompanhar preço do Kindle",
		ScheduleLabel: "08:30",
		Archetype:     "monitor",
	})
	if err != nil {
		t.Fatalf("UpsertRoutine: %v", err)
	}

	// Garante que NÃO existe na tabela legada antes da execução.
	if existing, _ := botRepo.GetByID(context.Background(), rt.ID, "u-uni"); existing != nil {
		t.Fatalf("não deveria existir na tabela legada antes do runner")
	}

	runner := NewRoutineRunner(botRepo, nil, nil, nil, &stubBotRuntimeForFallback{}, nil, nil)
	runner.SetRoutines2Repo(r2Repo)
	rep, err := runner.RunBotNow(context.Background(), "u-uni", rt.ID)
	if err != nil {
		t.Fatalf("RunBotNow deveria resolver via Routines2Repo sem retornar 'bot não encontrado': %v", err)
	}
	if rep == nil || rep.Summary == "" {
		t.Fatalf("relatório inesperado: %+v", rep)
	}
}

type stubBotRuntimeForFallback struct{}

func (s *stubBotRuntimeForFallback) ExecuteBotTurn(_ context.Context, _ BotRuntimeRequest) (*BotRuntimeResult, error) {
	return &BotRuntimeResult{Text: "Verificado com sucesso"}, nil
}

func (s *stubBotRuntimeForFallback) EnsureBotSession(_ context.Context, _, _, threadID string) (string, error) {
	return threadID, nil
}

func TestRoutineHandler_ListAndGetIncludeUnifiedRoutines(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "handler_unified.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-hl', 'Davi', 'davi@example.com', 'hash', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`); err != nil {
		t.Fatalf("seed user: %v", err)
	}

	r2Repo := NewRoutines2Repo(db)
	botRepo := NewBotRepository(db)
	rt, err := r2Repo.UpsertRoutine(context.Background(), Routine2{
		UserID:        "u-hl",
		Title:         "Monitor Unificado HTTP",
		Category:      "Compras",
		Enabled:       true,
		GoalText:      "Acompanhar preço do Kindle",
		ScheduleLabel: "08:30",
		Archetype:     "monitor",
	})
	if err != nil {
		t.Fatalf("UpsertRoutine: %v", err)
	}

	h := NewRoutineHandler(db, botRepo, nil)
	h.SetRoutines2Repo(r2Repo)
	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		h.RegisterRoutes(api)
	})

	doReq := func(method, path string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, nil)
		req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, "u-hl"))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	rrList := doReq(http.MethodGet, "/api/v1/routines/")
	if rrList.Code != http.StatusOK {
		t.Fatalf("GET /api/v1/routines/ = %d: %s", rrList.Code, rrList.Body.String())
	}
	var listPayload struct {
		Routines []BotResponse `json:"routines"`
	}
	if err := json.Unmarshal(rrList.Body.Bytes(), &listPayload); err != nil {
		t.Fatalf("unmarshal list: %v", err)
	}
	if len(listPayload.Routines) != 1 || listPayload.Routines[0].ID != rt.ID {
		t.Fatalf("esperado rotina unificada em 'routines', obteve %+v", listPayload.Routines)
	}

	rrGet := doReq(http.MethodGet, "/api/v1/routines/"+rt.ID)
	if rrGet.Code != http.StatusOK {
		t.Fatalf("GET /api/v1/routines/{id} = %d: %s", rrGet.Code, rrGet.Body.String())
	}

	rrLegacy := doReq(http.MethodGet, "/api/v1/bots")
	if rrLegacy.Code != http.StatusNotFound {
		t.Fatalf("esperado 404 em /api/v1/bots extinto, obteve %d", rrLegacy.Code)
	}
}
