package bootstrap

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/calendar"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/integrations/maps"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
	"github.com/andrevmp/vito/backend/internal/tasks"
	"github.com/andrevmp/vito/backend/internal/utilities"
	"github.com/go-chi/chi/v5"
	"golang.org/x/crypto/bcrypt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func p12Must(t *testing.T, err error, msg string) {
	if err != nil {
		t.Fatalf("%s: %v", msg, err)
	}
}
func p12Body(t *testing.T, resp *http.Response, want int, label string) []byte {
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		t.Fatalf("%s status=%d body=%s", label, resp.StatusCode, raw)
	}
	return raw
}
func p12Exec(t *testing.T, db *sql.DB, q string, args ...any) {
	_, err := db.ExecContext(context.Background(), q, args...)
	p12Must(t, err, "sql exec")
}
func p12GetRoutine(t *testing.T, repo *routines.Routines2Repo, userID, id string) *routines.Routine2 {
	rt, err := repo.GetRoutine(context.Background(), userID, id)
	p12Must(t, err, "GetRoutine "+id)
	if rt == nil {
		t.Fatalf("rotina %s não encontrada", id)
	}
	return rt
}
func p12Upsert(t *testing.T, repo *routines.Routines2Repo, rt *routines.Routine2) {
	_, err := repo.UpsertRoutine(context.Background(), *rt)
	p12Must(t, err, "UpsertRoutine "+rt.ID)
}
func p12Map(t *testing.T, v any, label string) map[string]any {
	m, ok := v.(map[string]any)
	if !ok {
		t.Fatalf("%s: esperava objeto JSON, obteve %T (%v)", label, v, v)
	}
	return m
}
func p12Slice(t *testing.T, v any, label string) []any {
	s, ok := v.([]any)
	if !ok {
		t.Fatalf("%s: esperava array JSON, obteve %T (%v)", label, v, v)
	}
	return s
}
func p12Str(m map[string]any, key string) string {
	s, _ := m[key].(string)
	return s
}
func p12Num(m map[string]any, key string) int {
	switch v := m[key].(type) {
	case float64:
		return int(v)
	case int:
		return v
	}
	return 0
}
func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if t := strings.TrimSpace(v); t != "" {
			return t
		}
	}
	return ""
}
func loadRootEnvIfNeeded() {
	for _, p := range []string{"../../.env", "../../../.env", "../.env", ".env"} {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		for _, line := range strings.Split(string(data), "\n") {
			k, v, ok := strings.Cut(strings.TrimSpace(line), "=")
			k = strings.TrimSpace(k)
			if !ok || k == "" || strings.HasPrefix(k, "#") || os.Getenv(k) != "" {
				continue
			}
			_ = os.Setenv(k, strings.Trim(strings.TrimSpace(v), `"'`))
		}
		return
	}
}

type p12MCPClient struct {
	t       *testing.T
	baseURL string
	token   string
	client  *http.Client
}

func (c *p12MCPClient) call(tool string, args map[string]any) map[string]any {
	payload, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": time.Now().UnixNano(), "method": "tools/call", "params": map[string]any{"name": tool, "arguments": args}})
	p12Must(c.t, err, "marshal JSON-RPC "+tool)
	req, err := http.NewRequest(http.MethodPost, c.baseURL+"/mcp", bytes.NewReader(payload))
	p12Must(c.t, err, "new request "+tool)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.token)
	resp, err := c.client.Do(req)
	p12Must(c.t, err, "POST /mcp "+tool)
	body := p12Body(c.t, resp, http.StatusOK, "POST /mcp "+tool)
	var rpc map[string]any
	p12Must(c.t, json.Unmarshal(body, &rpc), "decode JSON-RPC "+tool)
	if e, ok := rpc["error"].(map[string]any); ok {
		c.t.Fatalf("JSON-RPC %s erro %v: %v", tool, e["code"], e["message"])
	}
	result := p12Map(c.t, rpc["result"], tool+" result")
	content := p12Slice(c.t, result["content"], tool+" content")
	if len(content) == 0 {
		c.t.Fatalf("JSON-RPC %s sem content: %s", tool, body)
	}
	text := p12Str(p12Map(c.t, content[0], tool+" content item"), "text")
	isErr, _ := result["isError"].(bool)
	c.t.Logf("[MCP] %s isError=%v retorno=%s", tool, isErr, text)
	if isErr {
		c.t.Fatalf("tool %s retornou isError=true: %s", tool, text)
	}
	out := map[string]any{}
	p12Must(c.t, json.Unmarshal([]byte(text), &out), "decode retorno MCP "+tool)
	return out
}
func p12OAuth(t *testing.T, client *http.Client, base, email, password string) string {
	redirect := "http://127.0.0.1:9999/callback"
	regBody, _ := json.Marshal(map[string]any{"client_name": "plano12-live", "redirect_uris": []string{redirect}, "grant_types": []string{"authorization_code"}})
	resp, err := client.Post(base+"/oauth/register", "application/json", bytes.NewReader(regBody))
	p12Must(t, err, "oauth/register")
	raw := p12Body(t, resp, http.StatusCreated, "oauth/register")
	var reg map[string]any
	p12Must(t, json.Unmarshal(raw, &reg), "oauth/register decode")
	clientID := p12Str(reg, "client_id")
	if clientID == "" {
		t.Fatalf("oauth/register sem client_id: %s", raw)
	}
	verifier := base64.RawURLEncoding.EncodeToString([]byte(fmt.Sprintf("plano12-%d-%s", time.Now().UnixNano(), strings.Repeat("p", 32))))
	sum := sha256.Sum256([]byte(verifier))
	form := url.Values{
		"client_id": {clientID}, "redirect_uri": {redirect}, "state": {"plano12"}, "email": {email}, "password": {password},
		"code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])}, "code_challenge_method": {"S256"},
		"scope": {"read", "inspect:ai", "write:reversible", "confirm:explicit", "chat"},
	}
	noRedirect := &http.Client{Transport: client.Transport, Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	authResp, err := noRedirect.PostForm(base+"/oauth/authorize", form)
	p12Must(t, err, "oauth/authorize")
	p12Body(t, authResp, http.StatusFound, "oauth/authorize")
	loc, err := url.Parse(authResp.Header.Get("Location"))
	p12Must(t, err, "oauth/authorize location")
	code := loc.Query().Get("code")
	if code == "" {
		t.Fatalf("oauth/authorize sem code: %s", authResp.Header.Get("Location"))
	}
	tokForm := url.Values{"grant_type": {"authorization_code"}, "code": {code}, "client_id": {clientID}, "redirect_uri": {redirect}, "code_verifier": {verifier}}
	tokResp, err := client.PostForm(base+"/oauth/token", tokForm)
	p12Must(t, err, "oauth/token")
	tokRaw := p12Body(t, tokResp, http.StatusOK, "oauth/token")
	var tok map[string]any
	p12Must(t, json.Unmarshal(tokRaw, &tok), "oauth/token decode")
	access := p12Str(tok, "access_token")
	if access == "" {
		t.Fatalf("oauth/token sem access_token: %s", tokRaw)
	}
	return access
}
func TestPlano12_MCPLiveLab_DeepSeek(t *testing.T) {
	if os.Getenv("VITO_PLANO12_LIVE") != "1" {
		dbPair, err := database.OpenPair(filepath.Join(t.TempDir(), "plano12_smoke.db"))
		p12Must(t, err, "open smoke db")
		defer func() { _ = dbPair.Write.Close(); _ = dbPair.Read.Close() }()
		repo := routines.NewRoutines2Repo(dbPair.Write)
		rt, err := repo.UpsertRoutine(context.Background(), routines.Routine2{UserID: "u-smoke", Title: "Smoke MCP", GoalText: "Validar wiring", Archetype: "habit", ScheduleMode: "daily", Enabled: true})
		p12Must(t, err, "UpsertRoutine smoke")
		if rt == nil || rt.ID == "" {
			t.Fatalf("wiring Routines2Repo falhou: rt=%+v", rt)
		}
		if got := p12GetRoutine(t, repo, "u-smoke", rt.ID); got.ID != rt.ID {
			t.Fatalf("leitura Routines2Repo falhou: got=%+v", got)
		}
		public, protected := wireMCPRuntime(dbPair, nil, nil, nil, nil, nil, nil, calendar.NewEventRepository(dbPair.Read))
		if public == nil || protected == nil {
			t.Fatalf("wireMCPRuntime devolveu hooks nulos: publicNil=%v protectedNil=%v", public == nil, protected == nil)
		}
		t.Logf("Modo offline determinístico OK: MCP wiring e Routines2Repo validados (%s). Defina VITO_PLANO12_LIVE=1 para executar o laboratório real com DeepSeek.", rt.ID)
		return
	}
	loadRootEnvIfNeeded()
	openRouterKey := strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY"))
	if openRouterKey == "" {
		t.Fatalf("OPENROUTER_API_KEY vazio: preencha .env/backend/.env para executar o laboratório live Plano 12")
	}
	ctx := context.Background()
	userID, email, password := "u-live-1", "u-live-1@vito.local", "SenhaLive123"
	dbPair, err := database.OpenPair(filepath.Join(t.TempDir(), "plano12_live.db"))
	p12Must(t, err, "open live db")
	defer func() { _ = dbPair.Write.Close(); _ = dbPair.Read.Close() }()
	nowStr := time.Now().UTC().Format(time.RFC3339)
	p12Exec(t, dbPair.Write, `CREATE TABLE IF NOT EXISTS bot_pending_actions (id TEXT PRIMARY KEY, user_id TEXT, bot_id TEXT, tool_name TEXT, status TEXT, created_at TEXT, updated_at TEXT)`)
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.MinCost)
	p12Must(t, err, "bcrypt")
	p12Exec(t, dbPair.Write, `INSERT INTO users (id, name, email, password_hash, token_version, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)`, userID, "Usuário Live", email, string(hash), nowStr, nowStr)
	for i, at := range []time.Time{time.Now().UTC().Add(24 * time.Hour), time.Now().UTC().Add(48 * time.Hour)} {
		p12Exec(t, dbPair.Write, `INSERT INTO events (id, user_id, title, location, start_at, end_at, source, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'vito', 'work', ?, ?)`,
			fmt.Sprintf("evt-live-%d", i+1), userID, "Reunião presencial", "Av. Paulista, 1578 - São Paulo", at.Format(time.RFC3339), at.Add(time.Hour).Format(time.RFC3339), nowStr, nowStr)
	}
	prevAt, curAt := time.Now().UTC().AddDate(0, -1, 0).Format(time.RFC3339), time.Now().UTC().Format(time.RFC3339)
	p12Exec(t, dbPair.Write, `INSERT INTO finance_transactions (id, user_id, pluggy_transaction_id, description, clean_merchant_name, amount, transaction_type, payment_method, category, is_recurring, occurred_at, created_at) VALUES ('ftx-live-prev', ?, 'ptx-live-prev', 'NETFLIX', 'Netflix', 39.90, 'DEBIT', 'CREDIT_CARD', 'Assinaturas', 1, ?, ?)`, userID, prevAt, nowStr)
	p12Exec(t, dbPair.Write, `INSERT INTO finance_transactions (id, user_id, pluggy_transaction_id, description, clean_merchant_name, amount, transaction_type, payment_method, category, is_recurring, occurred_at, created_at) VALUES ('ftx-live-cur', ?, 'ptx-live-cur', 'NETFLIX', 'Netflix', 55.90, 'DEBIT', 'CREDIT_CARD', 'Assinaturas', 1, ?, ?)`, userID, curAt, nowStr)
	prevDate, curDate := time.Now().UTC().AddDate(0, -1, 0).Format("2006-01-02"), time.Now().UTC().Format("2006-01-02")
	p12Exec(t, dbPair.Write, `INSERT INTO enriched_transactions (pluggy_tx_id, user_id, account_id, account_type, date, amount_cents, flow_type, net_amount_cents, merchant_clean, category_pt, is_recurring, updated_at) VALUES ('etx-live-0', ?, 'acc-live-bank', 'CREDIT', ?, 3990, 'expense', 3990, 'Netflix', 'Assinaturas', 1, ?)`, userID, prevDate, nowStr)
	p12Exec(t, dbPair.Write, `INSERT INTO enriched_transactions (pluggy_tx_id, user_id, account_id, account_type, date, amount_cents, flow_type, net_amount_cents, merchant_clean, category_pt, is_recurring, updated_at) VALUES ('etx-live-1', ?, 'acc-live-bank', 'CREDIT', ?, 5590, 'expense', 5590, 'Netflix', 'Assinaturas', 1, ?)`, userID, curDate, nowStr)
	registry := toolsets.NewToolsetsRegistry()
	finRepo := finance.NewFinanceRepository(dbPair.Write)
	finTS := finance.NewFinanceToolset(finance.NewFinanceService(finRepo, finance.NewFinanceAnalyticsRepository(dbPair.Write)), finRepo)
	finTS.SetADKToolsV2(dbPair.Write)
	registry.Register(finTS)
	registry.Register(toolsets.NewSearchToolset())
	commuteSvc := maps.NewCommuteService(dbPair.Write, nil, nil)
	commuteSvc.SetServerKeys(os.Getenv("GOOGLE_MAPS_API_KEY"), os.Getenv("TOMTOM_API_KEY"))
	registry.Register(maps.NewMapsCommuteToolset(commuteSvc))
	registry.Register(utilities.NewDailyUtilitiesToolset(nil, nil, nil, nil))
	registry.Register(tasks.NewTaskPendingToolsetFromService(nil))
	registry.Register(toolsets.NewMemoryProfileToolset())
	model := firstNonEmpty(os.Getenv("VITO_DEEPSEEK_MODEL"), "deepseek/deepseek-v4.1-flash")
	llm := adkengine.NewOpenAICompatLLM("openrouter", model, "https://openrouter.ai/api/v1/chat/completions", openRouterKey, adkengine.WithOpenAISupportsTools(true), adkengine.WithOpenAISupportsReasoning(true))
	facade, err := adkengine.NewADKLoopFacade(adkengine.FacadeConfig{
		ServerPool: []adkengine.ServerPoolEntry{{ProviderKey: "openrouter", DisplayName: "OpenRouter DeepSeek", ModelID: model, Role: service.ModelRoleReasoning, Tier: 1, LLM: llm}},
		Registry:   registry, ScopeGuard: service.NewMemoryScopeGuard(), ConfirmationGate: service.NewConfirmationGateService(dbPair.Write),
		ConvRepo: repository.NewConversationStoreRepository(dbPair.Write),
	})
	p12Must(t, err, "NewADKLoopFacade")
	cat, err := catalog.LoadDefaultCatalog()
	p12Must(t, err, "catalog.LoadDefaultCatalog")
	botRuntime := adkengine.NewBotRuntimeAdapter(facade.RoutedLLM(), facade.SessionService(), facade.ToolsetBridge(), facade.GuardrailPlugin())
	routinesRepo := routines.NewRoutines2Repo(dbPair.Write)
	botRunner := routines.NewRoutineRunner(routines.NewBotRepository(dbPair.Write), routines.NewTriggerRepository(dbPair.Write), repository.NewConversationStoreRepository(dbPair.Write), cat, botRuntime, nil, nil)
	botRunner.SetRoutines2Repo(routinesRepo)
	botRunner.SetAppConnectionChecker(routines.NewDBAppConnectionChecker(dbPair.Read).ConnectedApps)
	authSvc := service.NewAuthService(repository.NewUserRepository(dbPair.Write), "plano12-live-secret-0123456789abcdef")
	public, protected := wireMCPRuntime(dbPair, authSvc, nil, nil, nil, repository.NewMemoryRepository(dbPair.Write), botRunner, calendar.NewEventRepository(dbPair.Read))
	router := chi.NewRouter()
	public(router)
	protected(router)
	srv := httptest.NewServer(router)
	defer srv.Close()
	client := &http.Client{Transport: srv.Client().Transport, Timeout: 5 * time.Minute}
	mcp := &p12MCPClient{t: t, baseURL: srv.URL, token: p12OAuth(t, client, srv.URL, email, password), client: client}
	compile := func(title, goal, archetype string, toolkits []string) string {
		res := mcp.call("vito_routine_compile", map[string]any{"title": title, "goal": goal, "archetype": archetype, "schedule_mode": "daily", "schedule_label": "08:30", "toolkits": toolkits, "dry_run": true, "confirm_persist": true})
		id := p12Str(p12Map(t, res["persisted_routine"], "persisted_routine"), "id")
		if id == "" {
			t.Fatalf("compile %q não persistiu rotina: %v", title, res)
		}
		return id
	}
	habitID := compile("Hidratação diária", "Beber 8 copos de água ao longo do dia e registrar o progresso.", "habit", []string{})
	monitorID := compile("Monitor de cobranças", "Monitorar cobranças recorrentes e avisar quando houver aumento acima de 10%.", "monitor", []string{"fin"})
	agentToolkits := []string{"web"}
	if os.Getenv("GOOGLE_MAPS_API_KEY") != "" {
		agentToolkits = append(agentToolkits, "maps")
	}
	agentID := compile("Hora de sair", "Avisar o horário ideal de saída para compromissos presenciais em São Paulo usando trânsito real.", "agent_routine", agentToolkits)
	list := mcp.call("vito_routines_list", map[string]any{"limit": 10})
	listed := map[string]bool{}
	for _, item := range p12Slice(t, list["items"], "items") {
		listed[p12Str(p12Map(t, item, "routine_item"), "id")] = true
	}
	for _, id := range []string{habitID, monitorID, agentID} {
		if !listed[id] {
			t.Fatalf("vito_routines_list não retornou rotina %s (lista=%v)", id, listed)
		}
	}
	var routineCount int
	p12Must(t, dbPair.Read.QueryRowContext(ctx, `SELECT COUNT(*) FROM routines WHERE user_id = ?`, userID).Scan(&routineCount), "count routines")
	if routineCount != 3 {
		t.Fatalf("esperava 3 rotinas em routines, obteve %d", routineCount)
	}
	habitRt := p12GetRoutine(t, routinesRepo, userID, habitID)
	habitRt.HabitTarget, habitRt.ActiveHoursStart, habitRt.ActiveHoursEnd, habitRt.ActiveDays = 8, "08:00", "22:00", "daily"
	habitRt.NextRunAt, habitRt.LastSnapshot = "2026-01-01T12:00:00Z", map[string]any{"price": 100.0}
	p12Upsert(t, routinesRepo, habitRt)
	monitorRt := p12GetRoutine(t, routinesRepo, userID, monitorID)
	monitorRt.ScheduleMode, monitorRt.EventSource, monitorRt.EventFilter = "event", "pluggy", map[string]any{"event_type": "transactions/created"}
	p12Upsert(t, routinesRepo, monitorRt)
	agentRt := p12GetRoutine(t, routinesRepo, userID, agentID)
	agentRt.ScheduleMode, agentRt.EventSource, agentRt.EventFilter = "event", "calendar", map[string]any{"event_type": "calendar.pre_meeting"}
	agentRt.ActiveHoursStart, agentRt.ActiveHoursEnd = "08:00", "22:00"
	p12Upsert(t, routinesRepo, agentRt)
	monitorGoal := "Chame as ferramentas finance_get_summary e finance_list_transactions para consultar os gastos do mês, identifique cobranças recorrentes com aumento acima de 10% e resuma o resultado em português."
	botRepo := routines.NewBotRepository(dbPair.Write)
	p12Must(t, botRepo.Create(ctx, &domain.Bot{
		ID: monitorID, UserID: userID, Title: monitorRt.Title, Category: "financas", Goal: monitorGoal, Query: monitorGoal,
		Status: domain.TriggerStatusActive, ConditionType: string(domain.ConditionDailyBrief),
		Actions: []domain.BotAction{{ActionKey: "spend", Policy: domain.ActionPolicyAuto}, {ActionKey: "fin_analytics", Policy: domain.ActionPolicyAuto}, {ActionKey: "notify", Policy: domain.ActionPolicyAuto}},
	}), "criar bot monitor")
	habitTick := mcp.call("vito_routine_habit_tick", map[string]any{"routine_id": habitID, "action": "increment", "delta": 1})
	if p12Num(habitTick, "habit_done_today") != 1 {
		t.Fatalf("habit_tick esperava 1/8, obteve %v", habitTick["habit_done_today"])
	}
	runRes := mcp.call("vito_routine_run", map[string]any{"routine_id": monitorID, "dry_run": false, "execute_ai": true})
	if dry, _ := runRes["dry_run"].(bool); dry {
		t.Fatalf("vito_routine_run real retornou dry_run=true: %v", runRes)
	}
	var runID, runStatus, modelUsed, toolsJSON string
	p12Must(t, dbPair.Read.QueryRowContext(ctx, `SELECT id, status, COALESCE(model_used,''), COALESCE(tools_used_json,'[]') FROM routine_runs WHERE routine_id = ? AND outcome != 'baseline_created' ORDER BY ran_at DESC LIMIT 1`, monitorID).Scan(&runID, &runStatus, &modelUsed, &toolsJSON), "execução real routine_runs")
	var toolsUsed []string
	_ = json.Unmarshal([]byte(toolsJSON), &toolsUsed)
	if runStatus != "completed" && runStatus != "waiting_approval" {
		t.Fatalf("execução real terminou com status=%s tools=%v", runStatus, toolsUsed)
	}
	if modelUsed == "" || len(toolsUsed) == 0 {
		t.Fatalf("execução real sem model_used/tools (run=%s model=%q tools=%v)", runID, modelUsed, toolsUsed)
	}
	var stepCount int
	p12Must(t, dbPair.Read.QueryRowContext(ctx, `SELECT COUNT(*) FROM routine_run_steps WHERE run_id = ?`, runID).Scan(&stepCount), "count steps")
	if stepCount < 2 {
		t.Fatalf("esperava >=2 routine_run_steps para run=%s, obteve %d", runID, stepCount)
	}
	before := p12GetRoutine(t, routinesRepo, userID, habitID)
	night := mcp.call("vito_routine_run", map[string]any{"routine_id": habitID, "dry_run": true, "simulated_now": "2026-12-28T23:30:00-03:00", "context_overrides": map[string]any{"synthetic_price": 130}})
	if pol := p12Map(t, night["policy_decision"], "policy_decision night"); p12Str(pol, "outcome") != "skipped_window" {
		t.Fatalf("time-travel 23:30 esperava skipped_window, obteve %v", pol)
	}
	morning := mcp.call("vito_routine_run", map[string]any{"routine_id": habitID, "dry_run": true, "simulated_now": "2026-12-28T08:30:00-03:00", "context_overrides": map[string]any{"busy_in_calendar": true, "synthetic_price": 130}})
	if pol := p12Map(t, morning["policy_decision"], "policy_decision morning"); p12Str(pol, "outcome") != "deferred_busy" {
		t.Fatalf("time-travel 08:30 ocupado esperava deferred_busy, obteve %v", pol)
	}
	after := p12GetRoutine(t, routinesRepo, userID, habitID)
	if after.NextRunAt != before.NextRunAt {
		t.Fatalf("time-travel mutou next_run_at: antes=%q depois=%q", before.NextRunAt, after.NextRunAt)
	}
	if price, _ := after.LastSnapshot["price"].(float64); price != 100 {
		t.Fatalf("time-travel mutou last_snapshot: %v", after.LastSnapshot)
	}
	timelineArgs := map[string]any{"routine_id": habitID, "checkpoints": []map[string]any{
		{"at": "2026-12-28T08:30:00-03:00", "label": "seg-0830"},
		{"at": "2026-12-28T14:00:00-03:00", "label": "seg-1400-ocupado", "overrides": map[string]any{"busy_in_calendar": true}},
		{"at": "2026-12-28T23:30:00-03:00", "label": "seg-2330"},
		{"at": "2027-01-02T10:00:00-03:00", "label": "sab-1000"},
	}}
	tlSum := p12Map(t, mcp.call("vito_routine_simulate_timeline", timelineArgs)["summary"], "timeline summary")
	if p12Num(tlSum, "allowed") != 2 || p12Num(tlSum, "deferred_busy") != 1 || p12Num(tlSum, "skipped_window") != 1 {
		t.Fatalf("timeline inesperada: %v", tlSum)
	}
	evPluggy := mcp.call("vito_routine_simulate_event", map[string]any{"event_source": "pluggy", "event_type": "transactions/created", "external_ref": "tx-live-1", "text": "Cobrança recorrente Netflix aumentou de R$ 39,90 para R$ 55,90", "metadata": map[string]any{"amount_cents": 5590}, "simulated_now": "2026-12-28T10:00:00-03:00", "dry_run": true})
	pluggyMatched := false
	for _, raw := range p12Slice(t, evPluggy["outcomes"], "pluggy outcomes") {
		if om := p12Map(t, raw, "pluggy outcome"); p12Str(om, "routine_id") == monitorID && p12Str(om, "outcome") == "dry_run_matched" {
			pluggyMatched = true
		}
	}
	if !pluggyMatched {
		t.Fatalf("simulate_event pluggy não casou com monitor %s: %v", monitorID, evPluggy)
	}
	evCalendar := mcp.call("vito_routine_simulate_event", map[string]any{"event_source": "calendar", "event_type": "calendar.pre_meeting", "external_ref": "evt-live-1", "text": "Reunião em 30 minutos", "simulated_now": "2026-12-28T10:00:00-03:00", "dry_run": true})
	calendarMatched := false
	for _, raw := range p12Slice(t, evCalendar["outcomes"], "calendar outcomes") {
		if om := p12Map(t, raw, "calendar outcome"); p12Str(om, "routine_id") == agentID && p12Str(om, "outcome") == "dry_run_matched" {
			calendarMatched = true
		}
	}
	if !calendarMatched {
		t.Fatalf("simulate_event calendar não casou com agent %s: %v", agentID, evCalendar)
	}
	adjusted := mcp.call("vito_routine_adjust", map[string]any{"routine_id": habitID, "instruction": "Ajustar para rodar só dias úteis"})
	if p12Str(p12Map(t, adjusted["routine"], "routine adjusted"), "active_days") != "weekdays" || len(p12Slice(t, adjusted["mutations"], "mutations")) == 0 {
		t.Fatalf("adjust 'só dias úteis' falhou: %v", adjusted)
	}
	tl2Sum := p12Map(t, mcp.call("vito_routine_simulate_timeline", timelineArgs)["summary"], "timeline summary pós-adjust")
	if p12Num(tl2Sum, "allowed") != 1 || p12Num(tl2Sum, "deferred_busy") != 1 || p12Num(tl2Sum, "skipped_window") != 2 {
		t.Fatalf("timeline pós-adjust inesperada: %v", tl2Sum)
	}
	pendList := mcp.call("vito_routine_pending_resolve", map[string]any{"routine_id": agentID, "action": "list"})
	pendItems, _ := pendList["pending"].([]any)
	if len(pendItems) == 0 {
		pendNow := time.Now().UTC().Format(time.RFC3339)
		p12Exec(t, dbPair.Write, `INSERT INTO bot_pending_actions (id, user_id, bot_id, tool_name, status, created_at, updated_at) VALUES ('pend-live-1', ?, ?, 'todo_create_todo', 'pending', ?, ?)`, userID, agentID, pendNow, pendNow)
		pendList = mcp.call("vito_routine_pending_resolve", map[string]any{"routine_id": agentID, "action": "list"})
		pendItems, _ = pendList["pending"].([]any)
	}
	if len(pendItems) == 0 {
		t.Fatalf("pendência HITL não apareceu no list: %v", pendList)
	}
	pendingID := p12Str(p12Map(t, pendItems[0], "pending"), "id")
	resolved := mcp.call("vito_routine_pending_resolve", map[string]any{"routine_id": agentID, "pending_id": pendingID, "action": "allow_once"})
	if p12Str(resolved, "status") != "approved" {
		t.Fatalf("pending_resolve allow_once esperava approved, obteve %v", resolved)
	}
	var pendingStatus string
	p12Must(t, dbPair.Read.QueryRowContext(ctx, `SELECT status FROM bot_pending_actions WHERE id = ?`, pendingID).Scan(&pendingStatus), "status pending db")
	if pendingStatus != "approved" {
		t.Fatalf("status da pendência no DB esperava approved, obteve %q", pendingStatus)
	}
	inspect := mcp.call("vito_routine_inspect", map[string]any{"routine_id": monitorID, "run_limit": 5})
	if p12Str(p12Map(t, inspect["routine"], "inspect routine"), "id") != monitorID || len(p12Map(t, inspect["compiled_spec"], "compiled_spec")) == 0 {
		t.Fatalf("inspect inválido: %v", inspect["routine"])
	}
	foundRun := false
	for _, raw := range p12Slice(t, inspect["runs"], "inspect runs") {
		rv := p12Map(t, raw, "run_view")
		run := p12Map(t, rv["run"], "run")
		if p12Str(run, "id") != runID {
			continue
		}
		steps := p12Slice(t, rv["steps"], "steps")
		nodes := map[string]bool{}
		for _, rawStep := range steps {
			nodes[p12Str(p12Map(t, rawStep, "step"), "node_name")] = true
		}
		if len(steps) < 2 || !nodes["executor"] || !nodes["verifier"] || p12Str(run, "model_used") == "" {
			t.Fatalf("run %s incompleto: steps=%d nodes=%v model_used=%q", runID, len(steps), nodes, p12Str(run, "model_used"))
		}
		foundRun = true
	}
	if !foundRun {
		t.Fatalf("inspect não retornou o run real %s", runID)
	}
}
