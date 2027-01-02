package routines

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
)

type simEnv struct {
	t       *testing.T
	userID  string
	router  chi.Router
	r2Repo  *Routines2Repo
	botRepo *BotRepositorySQLite
	handler *RoutineHandler
	cat     *catalog.Catalog
	notif   *simPushCapture
}

type simPushCapture struct {
	titles []string
	bodies []string
}

func (p *simPushCapture) SendPushToUser(_, title, body, _ string, _ map[string]any) (int, error) {
	p.titles = append(p.titles, title)
	p.bodies = append(p.bodies, body)
	return 1, nil
}

func newSimEnv(t *testing.T) *simEnv {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "sim_scenarios.db"))
	if err != nil {
		t.Fatalf("database.Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	uid := "u-sim"
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, 'Andre Sim', 'sim@vito.test', 'hash', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`, uid); err != nil {
		t.Fatalf("seed user: %v", err)
	}
	cat, err := catalog.LoadDefaultCatalog()
	if err != nil {
		t.Fatalf("LoadDefaultCatalog: %v", err)
	}
	r2Repo := NewRoutines2Repo(db)
	botRepo := NewBotRepository(db)
	h := NewRoutineHandler(db, botRepo, cat)
	h.SetRoutines2Repo(r2Repo)

	h2 := NewRoutines2Handler(r2Repo, func(r *http.Request) string {
		id, _ := middleware.UserIDFromContext(r.Context())
		return id
	})
	h2.SetBotRepository(botRepo)
	h2.SetConnectedToolkitsResolver(func(_ context.Context, _ string) map[string]bool {
		return map[string]bool{}
	})

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		h2.RegisterRoutes(api)
		h.RegisterRoutes(api)
	})
	return &simEnv{
		t:       t,
		userID:  uid,
		router:  r,
		r2Repo:  r2Repo,
		botRepo: botRepo,
		handler: h,
		cat:     cat,
		notif:   &simPushCapture{},
	}
}

func (e *simEnv) do(method, path string, body any) *httptest.ResponseRecorder {
	e.t.Helper()
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, e.userID))
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, req)
	return rec
}

func TestSimulation_Scenario1_CatalogCreateAndLegacy404(t *testing.T) {
	env := newSimEnv(t)

	// Cria rotina a partir do template real deal_hunter do catálogo.
	rec := env.do(http.MethodPost, "/api/v1/routines/", map[string]any{
		"template_key": "deal_hunter",
		"goal":         "Acompanhar preço do Poco X8 Pro abaixo de R$ 2.200,00",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST /api/v1/routines/ = %d: %s", rec.Code, rec.Body.String())
	}
	var created BotResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode created: %v", err)
	}
	if created.ID == "" {
		t.Fatal("esperado ID não vazio")
	}

	// Confirma persistência na tabela unificada `routines`.
	rt, err := env.r2Repo.GetRoutine(context.Background(), env.userID, created.ID)
	if err != nil || rt == nil {
		t.Fatalf("rotina não sincronizada na tabela `routines`: rt=%+v err=%v", rt, err)
	}

	// Confirma listagem sob chave `"routines"`.
	listRec := env.do(http.MethodGet, "/api/v1/routines/", nil)
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /api/v1/routines/ = %d: %s", listRec.Code, listRec.Body.String())
	}
	var listPayload map[string]json.RawMessage
	_ = json.Unmarshal(listRec.Body.Bytes(), &listPayload)
	if _, ok := listPayload["routines"]; !ok {
		t.Fatalf("resposta deveria conter chave 'routines': %s", listRec.Body.String())
	}
	if _, legacyKey := listPayload["bots"]; legacyKey {
		t.Fatalf("resposta não deveria conter chave legada 'bots': %s", listRec.Body.String())
	}

	// Confirma extinção de /api/v1/bots e /api/v1/triggers.
	for _, legacy := range []string{"/api/v1/bots", "/api/v1/triggers"} {
		if lRec := env.do(http.MethodGet, legacy, nil); lRec.Code != http.StatusNotFound {
			t.Fatalf("esperado 404 em %s, obteve %d", legacy, lRec.Code)
		}
	}
}

func TestSimulation_Scenario2_CompileLocalToolkitsDryRunAndPersist(t *testing.T) {
	env := newSimEnv(t)

	// Dry-run
	dryRec := env.do(http.MethodPost, "/api/v1/routines/compile", map[string]any{
		"title":           "Monitor Kindle",
		"goal_text":       "Avisar se Kindle cair abaixo de R$ 650,00",
		"archetype":       "monitor",
		"bound_toolkits":  []string{"vito", "web"},
		"schedule_label":  "A cada 1h",
		"confirm_persist": false,
	})
	if dryRec.Code != http.StatusOK {
		t.Fatalf("dry-run compile = %d: %s", dryRec.Code, dryRec.Body.String())
	}
	var dry CompileResult
	_ = json.Unmarshal(dryRec.Body.Bytes(), &dry)
	if dry.Stage != 4 || dry.NeedsClarify {
		t.Fatalf("dry-run deveria estar em stage 4 sem clarificação: %+v", dry)
	}

	// Persistência real
	saveRec := env.do(http.MethodPost, "/api/v1/routines/compile", map[string]any{
		"title":           "Monitor Kindle",
		"goal_text":       "Avisar se Kindle cair abaixo de R$ 650,00",
		"archetype":       "monitor",
		"bound_toolkits":  []string{"vito", "web"},
		"schedule_label":  "A cada 1h",
		"confirm_persist": true,
	})
	if saveRec.Code != http.StatusOK {
		t.Fatalf("persist compile = %d: %s", saveRec.Code, saveRec.Body.String())
	}
	var saved CompileResult
	_ = json.Unmarshal(saveRec.Body.Bytes(), &saved)
	if saved.Stage != 5 || saved.PersistedRoutine == nil {
		t.Fatalf("esperado stage 5 com rotina persistida: %+v", saved)
	}

	// Confirma aparição imediata em GET /api/v1/routines/.
	listRec := env.do(http.MethodGet, "/api/v1/routines/", nil)
	if !strings.Contains(listRec.Body.String(), saved.PersistedRoutine.ID) {
		t.Fatalf("rotina compilada não apareceu em GET /api/v1/routines/: %s", listRec.Body.String())
	}
}

func TestSimulation_Scenario3_ChatCreationThreeArchetypes(t *testing.T) {
	env := newSimEnv(t)
	ts := NewBotTriggerToolset()
	ts.SetBotRepository(env.botRepo, env.cat)
	ts.SetRoutines2Repo(env.r2Repo)
	ctx := context.Background()
	execCtx := &domain.ToolExecutionContext{UserID: env.userID}

	// Monitor de preço
	resMon, err := ts.Execute(ctx, execCtx, "create_bot", json.RawMessage(`{
		"title": "Monitor Kindle",
		"goal": "Avisar se Kindle cair abaixo de R$ 650,00",
		"archetype": "monitor"
	}`))
	if err != nil {
		t.Fatalf("create monitor: %v", err)
	}
	if !strings.Contains(resMon.SummaryForLLM, "Rotina") {
		t.Fatalf("copy esperada com 'Rotina', obteve %q", resMon.SummaryForLLM)
	}
	monBot, _ := env.botRepo.GetByID(ctx, resMon.Cards[0].ID, env.userID)
	if monBot.ConditionType != string(domain.ConditionPriceBelow) || monBot.TargetValue != "R$ 650,00" {
		t.Fatalf("inferência de preço falhou: cond=%q target=%q", monBot.ConditionType, monBot.TargetValue)
	}

	// Hábito diário
	resHab, err := ts.Execute(ctx, execCtx, "create_bot", json.RawMessage(`{
		"title": "Beber água",
		"goal": "Lembrar de beber 8 copos de água",
		"archetype": "habit",
		"habit_target": 8
	}`))
	if err != nil {
		t.Fatalf("create habit: %v", err)
	}
	habRt, _ := env.r2Repo.GetRoutine(ctx, env.userID, resHab.Cards[0].ID)
	if habRt == nil || habRt.HabitTarget != 8 {
		t.Fatalf("hábito não salvo corretamente: %+v", habRt)
	}

	// Agente em intervalo
	resAg, err := ts.Execute(ctx, execCtx, "create_bot", json.RawMessage(`{
		"title": "Radar Tech",
		"goal": "Resumir novidades de IA",
		"archetype": "agent_routine",
		"schedule_mode": "interval",
		"interval_minutes": 60
	}`))
	if err != nil {
		t.Fatalf("create agent interval: %v", err)
	}
	agBot, _ := env.botRepo.GetByID(ctx, resAg.Cards[0].ID, env.userID)
	if agBot.Frequency != domain.FrequencyHourly {
		t.Fatalf("frequência esperada hourly, obteve %s", agBot.Frequency)
	}
}

func TestSimulation_Scenario4_PriceOffersSanitizeAndResolve(t *testing.T) {
	bot := &domain.Bot{Title: "Monitor Poco X8 Pro", Category: "Compras", TargetValue: "2200"}
	rep := &domain.BotRunReport{
		Summary: "Poco X8 Pro a partir de R$ 2.790,00",
		Structured: &domain.BotStructuredResult{
			Kind: "price",
			Price: &domain.BotPriceResult{
				BestPrice:   2790,
				BestDisplay: "R$ 2.790,00",
				BestStore:   "Mercado Livre",
				Offers: []domain.BotPriceOffer{
					{Store: "Mercado Livre", Price: 2790, Display: "R$ 2.790,00", URL: "https://www.mercadolivre.com.br/"},
					{Store: "KaBuM", Price: 3299.9, Display: "R$ 3.299,90", URL: "https://www.kabum.com.br/"},
				},
			},
		},
	}
	sources := []domain.SearchSource{
		{Title: "Home ML", URL: "https://www.mercadolivre.com.br/"},
		{Title: "Poco X8 Pro ML", URL: "https://produto.mercadolivre.com.br/MLB-98765-poco-x8-pro-_JM"},
	}
	EnrichBotRunReportWithSources(bot, rep, nil, sources)
	offers := rep.Structured.Price.Offers
	if offers[0].URL != "https://produto.mercadolivre.com.br/MLB-98765-poco-x8-pro-_JM" {
		t.Fatalf("ML deveria resolver para link direto, obteve %q", offers[0].URL)
	}
	if offers[1].URL != "" {
		t.Fatalf("KaBuM sem link direto deveria ficar vazio, obteve %q", offers[1].URL)
	}
}

func TestSimulation_Scenario5_TemporalPoliciesAndStaleData(t *testing.T) {
	rt := Routine2{
		Enabled:                true,
		ActiveHoursStart:       "08:00",
		ActiveHoursEnd:         "22:00",
		ActiveDays:             "weekdays",
		CalendarConflictPolicy: "defer_until_free",
		MaxRunsPerDay:          3,
	}
	sat := time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC)
	if d := EvaluateExecutionPolicy(rt, sat, 0, false); d.Allowed || d.Outcome != "skipped_window" {
		t.Fatalf("sábado: %+v", d)
	}
	mon := time.Date(2027, 1, 4, 12, 0, 0, 0, time.UTC)
	if d := EvaluateExecutionPolicy(rt, mon, 0, true); d.Allowed || d.Outcome != "deferred_busy" {
		t.Fatalf("reunião: %+v", d)
	}
	if d := EvaluateExecutionPolicy(rt, mon, 3, false); d.Allowed || d.Outcome != "budget_capped" {
		t.Fatalf("orçamento: %+v", d)
	}
	if d := EvaluateExecutionPolicy(rt, mon, 1, false); !d.Allowed {
		t.Fatalf("janela livre deveria permitir: %+v", d)
	}
	if stale, out, _ := EvaluateStaleData(mon.Add(-18*time.Hour), 12, mon); !stale || out != "stale_data" {
		t.Fatalf("dados obsoletos não detectados: stale=%v out=%s", stale, out)
	}
}

func TestSimulation_Scenario6_NaturalLanguageMetaAdjust(t *testing.T) {
	env := newSimEnv(t)
	ctx := context.Background()
	rt, _ := env.r2Repo.UpsertRoutine(ctx, Routine2{
		UserID:        env.userID,
		Title:         "Monitor Voos",
		Category:      "Viagens",
		Enabled:       true,
		GoalText:      "Passagem SP -> Lisboa abaixo de R$ 2.500",
		ScheduleLabel: "08:30",
		Archetype:     "monitor",
	})
	res, err := ApplyRoutineMetaTool(ctx, env.r2Repo, env.userID, rt.ID, "Só dias úteis, das 8h às 22h, adiar em reunião, limita a 4x por dia", time.Now().UTC())
	if err != nil || res == nil {
		t.Fatalf("ApplyRoutineMetaTool: %v", err)
	}
	if res.Routine.ActiveDays != "weekdays" || res.Routine.ActiveHoursStart != "08:00" || res.Routine.MaxRunsPerDay != 4 || res.Routine.CalendarConflictPolicy != "defer_until_free" {
		t.Fatalf("mutações inesperadas: %+v", res.Routine)
	}
}

func TestSimulation_Scenario7_UnifiedLifecycleListRunDelete(t *testing.T) {
	env := newSimEnv(t)
	ctx := context.Background()
	rt, err := env.r2Repo.UpsertRoutine(ctx, Routine2{
		UserID:        env.userID,
		Title:         "Monitor Pura",
		Category:      "Compras",
		Enabled:       true,
		GoalText:      "Checar preço",
		ScheduleLabel: "08:30",
		Archetype:     "monitor",
	})
	if err != nil {
		t.Fatalf("UpsertRoutine: %v", err)
	}

	// List & Get
	if rec := env.do(http.MethodGet, "/api/v1/routines/", nil); !strings.Contains(rec.Body.String(), rt.ID) {
		t.Fatalf("GET /api/v1/routines/ não incluiu rotina pura: %s", rec.Body.String())
	}
	if rec := env.do(http.MethodGet, "/api/v1/routines/"+rt.ID, nil); rec.Code != http.StatusOK {
		t.Fatalf("GET /api/v1/routines/{id} = %d: %s", rec.Code, rec.Body.String())
	}

	// Run sem erro "bot não encontrado"
	runner := NewRoutineRunner(env.botRepo, nil, nil, env.cat, &stubBotRuntimeForFallback{}, env.notif, nil)
	runner.SetRoutines2Repo(env.r2Repo)
	if _, err := runner.RunBotNow(ctx, env.userID, rt.ID); err != nil {
		t.Fatalf("RunBotNow falhou: %v", err)
	}

	// Delete remove de ambas as tabelas
	if rec := env.do(http.MethodDelete, "/api/v1/routines/"+rt.ID, nil); rec.Code != http.StatusNoContent {
		t.Fatalf("DELETE = %d: %s", rec.Code, rec.Body.String())
	}
	if after, _ := env.r2Repo.GetRoutine(ctx, env.userID, rt.ID); after != nil {
		t.Fatalf("rotina ainda existe em `routines` após DELETE: %+v", after)
	}
	if afterBot, _ := env.botRepo.GetByID(ctx, rt.ID, env.userID); afterBot != nil {
		t.Fatalf("registro espelho ainda existe em botRepo após DELETE: %+v", afterBot)
	}
}

func TestSimulation_Scenario8_FatiguePauseAfterFiveFailures(t *testing.T) {
	env := newSimEnv(t)
	ctx := context.Background()
	bot := &domain.Bot{
		ID:        "bot-fatigue-1",
		UserID:    env.userID,
		Title:     "Monitor Instável",
		Goal:      "Testar fadiga",
		Category:  "Compras",
		Status:    domain.TriggerStatusActive,
		Frequency: domain.FrequencyDailyMorning,
	}
	if err := env.botRepo.Create(ctx, bot); err != nil {
		t.Fatalf("botRepo.Create: %v", err)
	}
	runner := NewRoutineRunner(env.botRepo, nil, nil, env.cat, nil, env.notif, nil)
	for i := 0; i < botFatigueThreshold; i++ {
		runner.handleRunFailure(ctx, bot, errors.New("timeout upstream"))
	}
	updated, err := env.botRepo.GetByID(ctx, bot.ID, env.userID)
	if err != nil {
		t.Fatalf("GetByID: %v", err)
	}
	if updated.Status != domain.TriggerStatusPaused {
		t.Fatalf("esperado status paused após %d falhas, obteve %s", botFatigueThreshold, updated.Status)
	}
	if len(env.notif.titles) == 0 || !strings.HasPrefix(env.notif.titles[0], "Rotina pausada:") {
		t.Fatalf("notificação de fadiga esperada com prefixo 'Rotina pausada:', obteve %+v", env.notif.titles)
	}
}
