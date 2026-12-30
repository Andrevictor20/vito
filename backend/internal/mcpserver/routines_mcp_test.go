package mcpserver

import (
	"context"
	"database/sql"
	"encoding/json"
	"testing"
	"time"

	_ "modernc.org/sqlite"

	"github.com/andrevmp/vito/backend/internal/proactive"
	"github.com/andrevmp/vito/backend/internal/routines"
)

func setupRoutinesMCPTestDB(t *testing.T) (*sql.DB, *Server, *AuthTokenInfo) {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	stmts := []string{
		`CREATE TABLE autonomous_action_log (
			id TEXT PRIMARY KEY, user_id TEXT, action_type TEXT, title TEXT, summary TEXT,
			source_toolkit TEXT, undo_supported INTEGER, undo_payload_json TEXT, created_at TEXT
		)`,
		`CREATE TABLE routine_skills (
			id TEXT PRIMARY KEY, user_id TEXT, name TEXT, description TEXT, instructions TEXT,
			output_format TEXT, safety_rules_json TEXT, when_to_use TEXT, threshold_rule TEXT,
			exceptions_json TEXT, proof_contract TEXT, required_tools_json TEXT,
			created_at TEXT, updated_at TEXT
		)`,
		`CREATE TABLE routines (
			id TEXT PRIMARY KEY, user_id TEXT, skill_id TEXT, title TEXT, category TEXT,
			enabled INTEGER, goal_text TEXT, schedule_label TEXT, delivery_channel TEXT,
			critical_alarm INTEGER, only_on_change INTEGER, max_runs_per_day INTEGER,
			token_budget INTEGER, stale_after_hours INTEGER, stale_policy TEXT,
			active_hours_start TEXT, active_hours_end TEXT, active_days TEXT,
			calendar_conflict_policy TEXT, snoozed_until TEXT,
			compiled_spec_json TEXT, rules_json TEXT, last_snapshot_json TEXT, next_run_at TEXT,
			archetype TEXT, schedule_mode TEXT, interval_minutes INTEGER, cron_expr TEXT,
			event_source TEXT, event_filter_json TEXT, condition_type TEXT, target_value TEXT,
			target_url TEXT, habit_target INTEGER, habit_progress_today INTEGER,
			habit_progress_date TEXT, legacy_trigger_id TEXT, updated_at TEXT
		)`,
		`CREATE TABLE routine_runs (
			id TEXT PRIMARY KEY, routine_id TEXT, outcome TEXT, summary TEXT, diff_json TEXT,
			duration_ms INTEGER, status TEXT, checkpoint_json TEXT, proof_json TEXT,
			tools_used_json TEXT, tokens_in INTEGER, tokens_out INTEGER, model_used TEXT, ran_at TEXT
		)`,
		`CREATE TABLE routine_run_steps (
			id TEXT PRIMARY KEY, run_id TEXT, step_index INTEGER, node_name TEXT, status TEXT,
			tool_name TEXT, input_json TEXT, output_json TEXT, error_text TEXT, duration_ms INTEGER, created_at TEXT
		)`,
		`CREATE TABLE bot_pending_actions (
			id TEXT PRIMARY KEY, user_id TEXT, bot_id TEXT, tool_name TEXT, status TEXT,
			created_at TEXT, updated_at TEXT
		)`,
	}
	for _, st := range stmts {
		if _, err := db.Exec(st); err != nil {
			t.Fatalf("exec schema: %v", err)
		}
	}

	rRepo := routines.NewRoutines2Repo(db)
	srv := NewServer(Config{
		ReadDB:       db,
		WriteDB:      db,
		RoutinesRepo: rRepo,
		Gatekeeper:   proactive.NewAttentionGatekeeper(60 * time.Second),
	})
	tok := &AuthTokenInfo{
		ID:         "tok-1",
		UserID:     "user-1",
		ClientName: "test-client",
		Scopes:     []string{"read", "inspect:ai", "write:reversible", "confirm:explicit"},
	}
	return db, srv, tok
}

func mustCall(t *testing.T, srv *Server, tok *AuthTokenInfo, tool string, payload map[string]any) map[string]any {
	t.Helper()
	raw, _ := json.Marshal(payload)
	res, isErr := srv.callTool(context.Background(), tok, tool, raw)
	if isErr {
		t.Fatalf("%s returned error: %v", tool, res)
	}
	return res
}

func TestRoutinesMCPLabLifecycle(t *testing.T) {
	db, srv, tok := setupRoutinesMCPTestDB(t)
	ctx := context.Background()

	// 1. vito_routine_compile com confirm_persist=true
	compiled := mustCall(t, srv, tok, "vito_routine_compile", map[string]any{
		"title":           "Água diária",
		"goal":            "Lembrar de beber água",
		"archetype":       "habit",
		"schedule_mode":   "interval",
		"schedule_label":  "a cada 2h",
		"dry_run":         true,
		"confirm_persist": true,
	})
	rtObj, ok := compiled["persisted_routine"].(*routines.Routine2)
	if !ok || rtObj == nil || rtObj.ID == "" {
		t.Fatalf("expected persisted_routine, got %#v", compiled["persisted_routine"])
	}
	rtID := rtObj.ID

	// Configura janela ativa 08:00-22:00 e meta de hábito 8
	rtObj.ActiveHoursStart = "08:00"
	rtObj.ActiveHoursEnd = "22:00"
	rtObj.HabitTarget = 8
	rtObj.NextRunAt = "2026-01-01T12:00:00Z"
	rtObj.LastSnapshot = map[string]any{"price": 100}
	if _, err := srv.routinesRepo().UpsertRoutine(ctx, *rtObj); err != nil {
		t.Fatalf("upsert routine: %v", err)
	}

	// 2. vito_routines_list
	listed := mustCall(t, srv, tok, "vito_routines_list", map[string]any{})
	if listed["count"] != 1 {
		t.Fatalf("expected 1 routine, got %v", listed["count"])
	}

	// 3. vito_routine_run dry_run=true madrugada (23:30 BRT) vs manhã (08:30 BRT) + busy_in_calendar
	night := mustCall(t, srv, tok, "vito_routine_run", map[string]any{
		"routine_id":        rtID,
		"dry_run":           true,
		"simulated_now":     "2026-12-29T23:30:00-03:00",
		"context_overrides": map[string]any{"synthetic_price": 89.9},
	})
	polNight := night["policy_decision"].(routines.ExecutionDecision)
	if polNight.Allowed {
		t.Fatalf("expected night run to be skipped_window, got %+v", polNight)
	}

	morningBusy := mustCall(t, srv, tok, "vito_routine_run", map[string]any{
		"routine_id":        rtID,
		"dry_run":           true,
		"simulated_now":     "2026-12-29T08:30:00-03:00",
		"context_overrides": map[string]any{"busy_in_calendar": true, "synthetic_price": 89.9},
	})
	polBusy := morningBusy["policy_decision"].(routines.ExecutionDecision)
	if polBusy.Allowed || polBusy.Outcome != "deferred_busy" {
		t.Fatalf("expected deferred_busy, got %+v", polBusy)
	}

	// Garante que dry_run NÃO alterou next_run_at nem last_snapshot no banco
	after, err := srv.routinesRepo().GetRoutine(ctx, tok.UserID, rtID)
	if err != nil || after == nil {
		t.Fatalf("get routine after dry_run: %v", err)
	}
	if after.NextRunAt != "2026-01-01T12:00:00Z" {
		t.Fatalf("dry_run mutated next_run_at: %s", after.NextRunAt)
	}
	if after.LastSnapshot["price"] != float64(100) {
		t.Fatalf("dry_run mutated last_snapshot: %#v", after.LastSnapshot)
	}

	// 4. vito_routine_simulate_timeline
	tl := mustCall(t, srv, tok, "vito_routine_simulate_timeline", map[string]any{
		"routine_id": rtID,
		"checkpoints": []map[string]any{
			{"at": "2026-12-29T08:30:00-03:00", "label": "manha"},
			{"at": "2026-12-29T23:30:00-03:00", "label": "madrugada"},
			{"at": "2026-12-29T14:00:00-03:00", "label": "reuniao", "overrides": map[string]any{"busy_in_calendar": true}},
		},
	})
	sum := tl["summary"].(map[string]int)
	if sum["allowed"] != 1 || sum["skipped_window"] != 1 || sum["deferred_busy"] != 1 {
		t.Fatalf("unexpected timeline summary: %+v", sum)
	}

	// 5. vito_routine_simulate_event em dry_run=true
	_, _ = srv.routinesRepo().UpsertRoutine(ctx, routines.Routine2{
		ID:            "rt-ev-1",
		UserID:        tok.UserID,
		Title:         "Alerta WhatsApp VIP",
		Category:      "geral",
		Enabled:       true,
		ScheduleMode:  "event",
		EventSource:   "whatsapp",
		EventFilter:   map[string]any{"keywords": []string{"urgente"}},
		ActiveDays:    "daily",
		CompiledSpec:  map[string]any{},
		LastSnapshot:  map[string]any{},
		Rules:         []string{},
	})
	evRes := mustCall(t, srv, tok, "vito_routine_simulate_event", map[string]any{
		"event_source": "whatsapp",
		"event_type":   "message.received",
		"text":         "isso é urgente!",
		"dry_run":      true,
	})
	if evRes["count"] != 1 {
		t.Fatalf("expected 1 matched event routine, got %v", evRes["count"])
	}

	// 6. vito_routine_adjust
	adj := mustCall(t, srv, tok, "vito_routine_adjust", map[string]any{
		"routine_id":     rtID,
		"instruction":    "só dias úteis",
		"snooze_minutes": 30,
	})
	adjRT := adj["routine"].(*routines.Routine2)
	if adjRT.ActiveDays != "weekdays" || adjRT.SnoozedUntil == "" {
		t.Fatalf("unexpected adjusted routine: %+v", adjRT)
	}

	// 7. vito_routine_habit_tick
	tick := mustCall(t, srv, tok, "vito_routine_habit_tick", map[string]any{
		"routine_id": rtID,
		"action":     "increment",
		"delta":      2,
	})
	if tick["habit_done_today"] != 2 {
		t.Fatalf("expected habit_done_today=2, got %v", tick["habit_done_today"])
	}

	// 8. vito_routine_pending_resolve (list e allow_once)
	_, err = db.Exec(`INSERT INTO bot_pending_actions (id, user_id, bot_id, tool_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
		"pend-1", tok.UserID, rtID, "send_email", "2026-12-29T10:00:00Z", "2026-12-29T10:00:00Z")
	if err != nil {
		t.Fatalf("insert pending: %v", err)
	}
	resolved := mustCall(t, srv, tok, "vito_routine_pending_resolve", map[string]any{
		"routine_id": rtID,
		"pending_id": "pend-1",
		"action":     "allow_once",
	})
	if resolved["status"] != "approved" {
		t.Fatalf("expected approved, got %v", resolved["status"])
	}

	// 9. vito_routine_inspect
	insp := mustCall(t, srv, tok, "vito_routine_inspect", map[string]any{"routine_id": rtID})
	if insp["routine"] == nil || insp["compiled_spec"] == nil {
		t.Fatalf("unexpected inspect output: %#v", insp)
	}
}
