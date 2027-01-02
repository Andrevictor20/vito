package routines_test

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/routines"
)

type funcAppChecker struct {
	fn func(ctx context.Context, userID string) map[string]bool
}

func (f funcAppChecker) ConnectedApps(ctx context.Context, userID string) map[string]bool {
	return f.fn(ctx, userID)
}

func TestAppConnectionCache_NeverBlocksOnSlowRemote(t *testing.T) {
	var remoteCalls atomic.Int32
	local := funcAppChecker{
		fn: func(_ context.Context, _ string) map[string]bool {
			return map[string]bool{"vito": true, "gcal": true}
		},
	}
	remote := funcAppChecker{
		fn: func(_ context.Context, _ string) map[string]bool {
			remoteCalls.Add(1)
			time.Sleep(2 * time.Second)
			return map[string]bool{"trello": true}
		},
	}
	cache := routines.NewAppConnectionCache(local, remote, 10*time.Minute)

	start := time.Now()
	got := cache.ConnectedApps(context.Background(), "user-1")
	elapsed := time.Since(start)

	if elapsed >= 100*time.Millisecond {
		t.Fatalf("ConnectedApps bloqueou aguardando remoteChecker: levou %v", elapsed)
	}
	if !got["vito"] || !got["gcal"] {
		t.Fatalf("esperava apps locais imediatos, obteve %+v", got)
	}
	if got["trello"] {
		t.Fatalf("não deveria ter trello antes do refresh assíncrono")
	}

	// Aguarda o refresh em background popular o cache.
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		after := cache.ConnectedApps(context.Background(), "user-1")
		if after["trello"] {
			if remoteCalls.Load() != 1 {
				t.Fatalf("esperava 1 chamada remota, obteve %d", remoteCalls.Load())
			}
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("cache não foi atualizado pelo refresh assíncrono em background")
}

func TestAppConnectionCache_RefreshAppsDeduplicatesViaSingleflight(t *testing.T) {
	var remoteCalls atomic.Int32
	local := funcAppChecker{
		fn: func(_ context.Context, _ string) map[string]bool {
			return map[string]bool{"vito": true}
		},
	}
	remote := funcAppChecker{
		fn: func(_ context.Context, _ string) map[string]bool {
			remoteCalls.Add(1)
			time.Sleep(80 * time.Millisecond)
			return map[string]bool{"gmail": true}
		},
	}
	cache := routines.NewAppConnectionCache(local, remote, 10*time.Minute)

	const workers = 5
	var wg sync.WaitGroup
	results := make([]map[string]bool, workers)
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			results[idx] = cache.RefreshApps(context.Background(), "user-sf")
		}(i)
	}
	wg.Wait()

	if calls := remoteCalls.Load(); calls != 1 {
		t.Fatalf("esperava deduplicação via singleflight (1 chamada remota), obteve %d", calls)
	}
	for i, res := range results {
		if !res["vito"] || !res["gmail"] {
			t.Fatalf("worker %d recebeu resultado inesperado: %+v", i, res)
		}
	}
}

func TestListByUserAndListBots_BatchLoading(t *testing.T) {
	db, h, _, repo, userID := setupBotHandlerTest(t)

	b1 := &domain.Bot{
		UserID:   userID,
		Title:    "Bot Um",
		Goal:     "Meta um",
		ThreadID: "thread-batch-1",
		Status:   domain.TriggerStatusActive,
		Actions:  []domain.BotAction{{ActionKey: "notify", Policy: domain.ActionPolicyAuto}},
		Skills:   []domain.BotSkill{{SkillKey: "daily_brief", Version: 1}},
	}
	b2 := &domain.Bot{
		UserID:   userID,
		Title:    "Bot Dois",
		Goal:     "Meta dois",
		ThreadID: "thread-batch-2",
		Status:   domain.TriggerStatusActive,
		Actions:  []domain.BotAction{{ActionKey: "notify", Policy: domain.ActionPolicyAuto}, {ActionKey: "free", Policy: domain.ActionPolicyAsk}},
		Skills:   []domain.BotSkill{{SkillKey: "agenda_check", Version: 1}},
	}
	if err := repo.Create(context.Background(), b1); err != nil {
		t.Fatalf("create b1: %v", err)
	}
	if err := repo.Create(context.Background(), b2); err != nil {
		t.Fatalf("create b2: %v", err)
	}

	if _, err := db.Exec(`
		INSERT INTO conversation_threads (id, user_id, channel, title, created_at, updated_at)
		VALUES ('thread-batch-1', ?, 'bot', 'Thread Batch 1', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`, userID); err != nil {
		t.Fatalf("insert conversation_threads: %v", err)
	}
	if _, err := db.Exec(`
		INSERT INTO pending_confirmations (id, user_id, thread_id, channel, toolset_name, operation, arguments_json, preview_json, idempotency_key, tainted_context, status, expires_at, created_at)
		VALUES ('conf-1', ?, 'thread-batch-1', 'bot', 'calendar', 'create_event', '{}', '{"summary":"Criar reunião"}', 'idem-1', 0, 'SUSPENDED', datetime('now', '+1 day'), CURRENT_TIMESTAMP)
	`, userID); err != nil {
		t.Fatalf("insert pending_confirmations: %v", err)
	}
	if _, err := db.Exec(`
		INSERT INTO trigger_logs (id, trigger_id, triggered_at, message, payload)
		VALUES ('log-1', ?, '2026-12-29T10:00:00Z', 'Execução recente b1', '')
	`, b1.ID); err != nil {
		t.Fatalf("insert trigger_logs: %v", err)
	}

	listed, err := repo.ListByUser(context.Background(), userID)
	if err != nil {
		t.Fatalf("ListByUser: %v", err)
	}
	if len(listed) != 2 {
		t.Fatalf("esperava 2 bots, obteve %d", len(listed))
	}
	byID := make(map[string]domain.Bot, len(listed))
	for _, b := range listed {
		byID[b.ID] = b
	}
	if len(byID[b1.ID].Actions) != 1 || len(byID[b1.ID].Skills) != 1 {
		t.Fatalf("b1 actions/skills não carregados em lote: actions=%d skills=%d", len(byID[b1.ID].Actions), len(byID[b1.ID].Skills))
	}
	if len(byID[b2.ID].Actions) != 2 || len(byID[b2.ID].Skills) != 1 {
		t.Fatalf("b2 actions/skills não carregados em lote: actions=%d skills=%d", len(byID[b2.ID].Actions), len(byID[b2.ID].Skills))
	}

	r := mountBotRoutes(h)
	rec := doBotReq(t, r, userID, http.MethodGet, "/api/v1/routines/", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/v1/routines status=%d body=%s", rec.Code, rec.Body.String())
	}
	var payload struct {
		Bots   []routines.BotResponse `json:"routines"`
		Counts map[string]int     `json:"counts"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}
	if payload.Counts["pending"] != 1 {
		t.Fatalf("esperava counts.pending=1, obteve %d", payload.Counts["pending"])
	}
	foundB1 := false
	for _, br := range payload.Bots {
		if br.ID == b1.ID {
			foundB1 = true
			if len(br.Pending) != 1 || br.Pending[0].ConfirmationID != "conf-1" {
				t.Fatalf("pending não carregado em lote para b1: %+v", br.Pending)
			}
			if br.Last == nil || br.Last.Summary != "Execução recente b1" {
				t.Fatalf("last log não carregado em lote para b1: %+v", br.Last)
			}
		}
	}
	if !foundB1 {
		t.Fatalf("b1 não encontrado na resposta de ListBots")
	}
}
