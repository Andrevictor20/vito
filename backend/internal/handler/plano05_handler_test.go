package handler_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	_ "modernc.org/sqlite"

	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/service"
)

func setupPlano05TestDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	stmts := []string{
		`CREATE TABLE user_routing_prefs (
			user_id TEXT NOT NULL, pref_type TEXT NOT NULL, key_name TEXT NOT NULL,
			target_value TEXT NOT NULL, confidence TEXT NOT NULL DEFAULT 'tentative',
			confirm_count INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL,
			PRIMARY KEY (user_id, pref_type, key_name)
		)`,
		`CREATE TABLE finance_rules (
			id TEXT PRIMARY KEY, user_id TEXT NOT NULL, match_type TEXT NOT NULL,
			match_value TEXT NOT NULL, set_flow_type TEXT, set_category_pt TEXT,
			set_is_recurring INTEGER, note TEXT, created_at TEXT NOT NULL
		)`,
		`CREATE TABLE feed_preferences (
			user_id TEXT NOT NULL, topic TEXT NOT NULL, weight REAL NOT NULL DEFAULT 1.0,
			muted INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL,
			PRIMARY KEY (user_id, topic)
		)`,
		`CREATE TABLE people (
			id TEXT PRIMARY KEY, user_id TEXT NOT NULL, display_name TEXT NOT NULL,
			aliases_json TEXT NOT NULL DEFAULT '[]', relationship TEXT,
			vip_score INTEGER NOT NULL DEFAULT 0, preferred_channel TEXT,
			tone_profile TEXT, updated_at TEXT NOT NULL
		)`,
		`CREATE TABLE events (
			id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL,
			start_at DATETIME NOT NULL, end_at DATETIME NOT NULL,
			created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
		)`,
		`CREATE TABLE todos (
			id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'pending', due_date DATETIME,
			created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
		)`,
		`CREATE TABLE routines (
			id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL,
			enabled INTEGER NOT NULL DEFAULT 1, goal_text TEXT NOT NULL DEFAULT '',
			schedule_label TEXT NOT NULL DEFAULT '08:00', updated_at TEXT NOT NULL
		)`,
		`CREATE TABLE open_loops (
			id TEXT PRIMARY KEY, user_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
			resolved_at TEXT
		)`,
		`CREATE TABLE feed_items (
			id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL,
			icon_key TEXT NOT NULL, topic TEXT NOT NULL DEFAULT 'geral',
			title TEXT NOT NULL, body_markdown TEXT NOT NULL,
			source_links_json TEXT NOT NULL DEFAULT '[]',
			media_json TEXT NOT NULL DEFAULT '{}',
			action_label TEXT NOT NULL DEFAULT '',
			action_block_id TEXT, provenance_json TEXT NOT NULL,
			score INTEGER NOT NULL, feedback_state TEXT NOT NULL DEFAULT 'none',
			created_at TEXT NOT NULL, expires_at TEXT
		)`,
		`CREATE TABLE autonomous_action_log (
			id TEXT PRIMARY KEY, user_id TEXT NOT NULL, action_type TEXT NOT NULL,
			title TEXT NOT NULL, summary TEXT NOT NULL,
			source_toolkit TEXT, source_routine_id TEXT,
			undo_supported INTEGER NOT NULL DEFAULT 0,
			undo_payload_json TEXT NOT NULL DEFAULT '{}',
			undo_expires_at TEXT, undone_at TEXT, created_at TEXT NOT NULL
		)`,
	}
	for _, s := range stmts {
		if _, err := db.Exec(s); err != nil {
			t.Fatalf("exec schema: %v", err)
		}
	}
	return db
}

func newPlano05Router(db *sql.DB, uid string) (*chi.Mux, *service.AutonomousLogService) {
	memSvc := service.NewMemoryOverviewService(db)
	autoSvc := service.NewAutonomousLogService(db)
	onboardSvc := service.NewOnboardingBootstrapService(db)
	h := handler.NewPlano05Handler(memSvc, autoSvc, onboardSvc, func(_ *http.Request) string {
		return uid
	})
	r := chi.NewRouter()
	h.RegisterRoutes(r)
	return r, autoSvc
}

func TestPlano05MemoryOverviewEditAndForget(t *testing.T) {
	db := setupPlano05TestDB(t)
	now := time.Now().UTC().Format(time.RFC3339)
	uid := "user-p05"

	_, _ = db.Exec(`INSERT INTO user_routing_prefs (user_id, pref_type, key_name, target_value, confidence, updated_at) VALUES (?, 'category_default', 'task', 'Linear', 'confirmed', ?)`, uid, now)
	_, _ = db.Exec(`INSERT INTO finance_rules (id, user_id, match_type, match_value, set_category_pt, note, created_at) VALUES ('fr-1', ?, 'person_id', 'Alvimar', 'Família', 'Pix mensal', ?)`, uid, now)
	_, _ = db.Exec(`INSERT INTO feed_preferences (user_id, topic, weight, muted, updated_at) VALUES (?, 'noticias', 0.0, 1, ?)`, uid, now)
	_, _ = db.Exec(`INSERT INTO people (id, user_id, display_name, relationship, vip_score, tone_profile, updated_at) VALUES ('p-1', ?, 'Alvimar', 'Família', 90, 'carinhoso e direto', ?)`, uid, now)

	r, _ := newPlano05Router(db, uid)

	// 1. Overview
	req := httptest.NewRequest(http.MethodGet, "/memory/overview", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /memory/overview status=%d body=%s", w.Code, w.Body.String())
	}
	var ov service.MemoryOverviewResponse
	if err := json.Unmarshal(w.Body.Bytes(), &ov); err != nil {
		t.Fatalf("decode overview: %v", err)
	}
	if ov.TotalCount != 4 || len(ov.Routing) != 1 || len(ov.Finance) != 1 || len(ov.Feed) != 1 || len(ov.People) != 1 {
		t.Fatalf("unexpected overview counts: %+v", ov)
	}

	// 2. PATCH finance rule
	patchBody, _ := json.Marshal(map[string]any{"category_pt": "Casa"})
	req = httptest.NewRequest(http.MethodPatch, "/memory/item/finance/fr-1", bytes.NewReader(patchBody))
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("PATCH finance status=%d body=%s", w.Code, w.Body.String())
	}
	var cat string
	_ = db.QueryRow(`SELECT set_category_pt FROM finance_rules WHERE id = 'fr-1'`).Scan(&cat)
	if cat != "Casa" {
		t.Fatalf("expected updated category Casa, got %q", cat)
	}

	// 3. PATCH feed reactivate
	reactivateBody, _ := json.Marshal(map[string]any{"muted": false})
	req = httptest.NewRequest(http.MethodPatch, "/memory/item/feed/noticias", bytes.NewReader(reactivateBody))
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("PATCH feed status=%d body=%s", w.Code, w.Body.String())
	}

	// 4. DELETE routing rule
	req = httptest.NewRequest(http.MethodDelete, "/memory/item/routing/category_default:task", nil)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("DELETE routing status=%d body=%s", w.Code, w.Body.String())
	}
	var count int
	_ = db.QueryRow(`SELECT COUNT(*) FROM user_routing_prefs WHERE user_id = ?`, uid).Scan(&count)
	if count != 0 {
		t.Fatalf("expected 0 routing prefs after delete, got %d", count)
	}
}

func TestPlano05AutonomousLogAndIdempotentUndo(t *testing.T) {
	db := setupPlano05TestDB(t)
	ctx := context.Background()
	now := time.Now().UTC().Format(time.RFC3339)
	uid := "user-undo"

	_, _ = db.Exec(`INSERT INTO events (id, user_id, title, start_at, end_at, created_at, updated_at) VALUES ('ev-1', ?, 'Call dentista', ?, ?, ?, ?)`, uid, now, now, now, now)
	_, _ = db.Exec(`INSERT INTO todos (id, user_id, title, status, created_at, updated_at) VALUES ('td-1', ?, 'Pagar condomínio', 'archived', ?, ?)`, uid, now, now)
	_, _ = db.Exec(`INSERT INTO finance_rules (id, user_id, match_type, match_value, set_category_pt, created_at) VALUES ('fr-undo', ?, 'merchant', 'Padaria', 'Alimentação', ?)`, uid, now)
	_, _ = db.Exec(`INSERT INTO open_loops (id, user_id, status, resolved_at) VALUES ('lp-1', ?, 'resolved', ?)`, uid, now)

	r, autoSvc := newPlano05Router(db, uid)

	aEvent, err := autoSvc.Record(ctx, service.RecordAutonomousActionInput{
		UserID:        uid,
		ActionType:    service.ActionEventCreated,
		Title:         "Agendamento criado",
		Summary:       "Call dentista",
		UndoSupported: true,
		UndoPayload:   map[string]any{"event_id": "ev-1"},
	})
	if err != nil {
		t.Fatalf("record event action: %v", err)
	}
	_, _ = autoSvc.Record(ctx, service.RecordAutonomousActionInput{
		UserID:        uid,
		ActionType:    service.ActionTaskArchived,
		Title:         "Tarefa arquivada",
		Summary:       "Pagar condomínio",
		UndoSupported: true,
		UndoPayload:   map[string]any{"todo_id": "td-1", "previous_status": "pending"},
	})

	// Undo específico + idempotência na segunda chamada
	req := httptest.NewRequest(http.MethodPost, "/actions/"+aEvent.ID+"/undo", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("undo event status=%d body=%s", w.Code, w.Body.String())
	}
	var res1 service.UndoResult
	_ = json.Unmarshal(w.Body.Bytes(), &res1)
	if !res1.Undone || res1.AlreadyUndone || res1.UndoneAt == "" {
		t.Fatalf("unexpected undo result 1: %+v", res1)
	}

	req = httptest.NewRequest(http.MethodPost, "/actions/"+aEvent.ID+"/undo", nil)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("undo idempotent status=%d body=%s", w.Code, w.Body.String())
	}
	var res2 service.UndoResult
	_ = json.Unmarshal(w.Body.Bytes(), &res2)
	if !res2.AlreadyUndone {
		t.Fatalf("expected AlreadyUndone=true on second call, got %+v", res2)
	}

	// Undo latest ("desfaz isso" no Modo Voz) deve desfazer a tarefa arquivada
	req = httptest.NewRequest(http.MethodPost, "/actions/latest/undo", nil)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("undo latest status=%d body=%s", w.Code, w.Body.String())
	}
	var todoStatus string
	_ = db.QueryRow(`SELECT status FROM todos WHERE id = 'td-1'`).Scan(&todoStatus)
	if todoStatus != "pending" {
		t.Fatalf("expected todo restored to pending, got %q", todoStatus)
	}

	// GET /actions/autonomous
	req = httptest.NewRequest(http.MethodGet, "/actions/autonomous", nil)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("list autonomous status=%d body=%s", w.Code, w.Body.String())
	}
}

func TestPlano05OnboardingBootstrapScan(t *testing.T) {
	db := setupPlano05TestDB(t)
	now := time.Now().UTC()
	uid := "user-onboard"

	_, _ = db.Exec(`INSERT INTO events (id, user_id, title, start_at, end_at, created_at, updated_at) VALUES ('ev-onb', ?, 'Review semanal', ?, ?, ?, ?)`,
		uid, now.Add(2*time.Hour).Format(time.RFC3339), now.Add(3*time.Hour).Format(time.RFC3339), now.Format(time.RFC3339), now.Format(time.RFC3339))
	_, _ = db.Exec(`INSERT INTO todos (id, user_id, title, status, created_at, updated_at) VALUES ('td-onb', ?, 'Enviar proposta ACME', 'pending', ?, ?)`,
		uid, now.Format(time.RFC3339), now.Format(time.RFC3339))

	r, _ := newPlano05Router(db, uid)
	body, _ := json.Marshal(map[string]any{"sources": []string{"google_calendar", "gmail"}})
	req := httptest.NewRequest(http.MethodPost, "/onboarding/bootstrap-scan", bytes.NewReader(body))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("bootstrap-scan status=%d body=%s", w.Code, w.Body.String())
	}
	var res service.BootstrapScanResult
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatalf("decode bootstrap result: %v", err)
	}
	if len(res.CardsDelivered) != 2 {
		t.Fatalf("expected 2 delivered cards, got %d", len(res.CardsDelivered))
	}
	if res.EventsAnalyzed != 1 || res.OpenTodosAnalyzed != 1 {
		t.Fatalf("unexpected analyzed counts: %+v", res)
	}
	if res.HomePulse == "" {
		t.Fatalf("expected non-empty home_pulse")
	}
}
