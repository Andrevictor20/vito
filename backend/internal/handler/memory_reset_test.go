package handler_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	_ "modernc.org/sqlite"
)

func setupResetTestDB(t *testing.T) (*sql.DB, *handler.MemoryHandler, string, string) {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "test_mem_reset.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatalf("falha ao inicializar sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	userA, userB := "user-reset-a", "user-reset-b"
	userRepo := repository.NewUserRepository(db)
	now := time.Now().UTC()
	for _, u := range []struct{ id, email string }{{userA, "a@example.com"}, {userB, "b@example.com"}} {
		if err := userRepo.Create(&domain.User{
			ID: u.id, Name: u.id, Email: u.email, PasswordHash: "hash", CreatedAt: now, UpdatedAt: now,
		}); err != nil {
			t.Fatalf("criar user %s: %v", u.id, err)
		}
	}

	hierRepo := repository.NewMemoryHierarchyRepository(db)
	factRepo := repository.NewMemoryRepository(db)
	h := handler.NewMemoryHandler(hierRepo)
	h.SetFactRepository(factRepo, nil)
	return db, h, userA, userB
}

func seedAllMemoryTables(t *testing.T, db *sql.DB, userID, suffix string) {
	t.Helper()
	now := time.Now().UTC().Format(time.RFC3339)
	stmts := []struct {
		q    string
		args []any
	}{
		{`INSERT INTO memories (id, user_id, category, content, created_at, updated_at) VALUES (?, ?, 'fact', ?, ?, ?)`,
			[]any{"mem-" + suffix, userID, "Prefere chá verde " + suffix, now, now}},
		{`INSERT INTO memory_embeddings (memory_id, user_id, dimensions, embedding_blob, updated_at) VALUES (?, ?, 2, X'0000803F00000000', ?)`,
			[]any{"mem-" + suffix, userID, now}},
		{`INSERT INTO user_memories (id, user_id, category, content, source, confidence, is_active, created_at, updated_at) VALUES (?, ?, 'preference', ?, 'assistant', 1.0, 1, ?, ?)`,
			[]any{"fact-" + suffix, userID, "Gosta de café " + suffix, now, now}},
		{`INSERT INTO user_memories_fts (record_id, user_id, content, category) VALUES (?, ?, ?, 'preference')`,
			[]any{"fact-" + suffix, userID, "Gosta de café " + suffix}},
		{`INSERT INTO memory_episodes (id, user_id, title, narrative_summary, happened_at, created_at, updated_at) VALUES (?, ?, 'Ep', ?, '2026-12-01T00:00:00Z', ?, ?)`,
			[]any{"ep-" + suffix, userID, "Resumo episódio " + suffix, now, now}},
		{`INSERT INTO memory_episode_facts (episode_id, memory_id) VALUES (?, ?)`,
			[]any{"ep-" + suffix, "fact-" + suffix}},
		{`INSERT INTO memory_thematic_summaries (id, user_id, theme_slug, theme_title, consolidated_summary, updated_at) VALUES (?, ?, 'rotina', 'Rotina', ?, ?)`,
			[]any{"thm-" + suffix, userID, "Resumo tema " + suffix, now}},
		{`INSERT INTO user_core_profile (user_id, profile_key, profile_value, updated_at) VALUES (?, 'city', ?, ?)`,
			[]any{userID, "SP " + suffix, now}},
		{`INSERT INTO user_entities (id, user_id, name, relation, updated_at) VALUES (?, ?, ?, 'person', ?)`,
			[]any{"ent-" + suffix, userID, "Ana " + suffix, now}},
	}
	for _, s := range stmts {
		if _, err := db.Exec(s.q, s.args...); err != nil {
			t.Fatalf("seed %s: %v", s.q, err)
		}
	}
}

func countRows(t *testing.T, db *sql.DB, query string, args ...any) int {
	t.Helper()
	var n int
	if err := db.QueryRow(query, args...).Scan(&n); err != nil {
		t.Fatalf("count %s: %v", query, err)
	}
	return n
}

func TestMemoryHandler_ResetMemories(t *testing.T) {
	db, h, userA, userB := setupResetTestDB(t)
	now := time.Now().UTC().Format(time.RFC3339)

	seedAllMemoryTables(t, db, userA, "a")
	seedAllMemoryTables(t, db, userB, "b")

	// Tabelas que NÃO podem ser apagadas
	for _, s := range []struct {
		q    string
		args []any
	}{
		{`INSERT INTO triggers (id, user_id, title, query, status, created_at, updated_at) VALUES ('trg-1', ?, 'Bot', 'Prompt', 'active', ?, ?)`, []any{userA, now, now}},
		{`INSERT INTO bot_memories (id, bot_id, user_id, content, created_at, updated_at) VALUES ('bm-a', 'trg-1', ?, 'Lembrança bot', ?, ?)`, []any{userA, now, now}},
		{`INSERT INTO conversation_threads (id, user_id, channel, title, created_at, updated_at) VALUES ('thr-a', ?, 'app_mobile', 'Thread A', ?, ?)`, []any{userA, now, now}},
		{`INSERT INTO events (id, user_id, title, start_at, end_at, created_at, updated_at) VALUES ('ev-a', ?, 'Evento A', ?, ?, ?, ?)`, []any{userA, now, now, now, now}},
		{`INSERT INTO todos (id, user_id, title, status, created_at, updated_at) VALUES ('td-a', ?, 'Todo A', 'pending', ?, ?)`, []any{userA, now, now}},
	} {
		if _, err := db.Exec(s.q, s.args...); err != nil {
			t.Fatalf("seed preserved %s: %v", s.q, err)
		}
	}

	// 1. 401 sem usuário no contexto
	rr := httptest.NewRecorder()
	h.ResetMemories(rr, httptest.NewRequest(http.MethodPost, "/api/v1/memories/reset", bytes.NewBufferString(`{"confirmation":"RESETAR"}`)))
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("esperava 401 sem user, obteve %d", rr.Code)
	}

	// 2. 400 sem body / confirmation errada
	for _, body := range []string{``, `{}`, `{"confirmation":"APAGAR"}`} {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/memories/reset", bytes.NewBufferString(body))
		req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, userA))
		rr := httptest.NewRecorder()
		h.ResetMemories(rr, req)
		if rr.Code != http.StatusBadRequest {
			t.Fatalf("esperava 400 para body=%q, obteve %d", body, rr.Code)
		}
	}

	// 3. 200 com "  resetar  " (case-insensitive após trim)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/memories/reset", bytes.NewBufferString(`{"confirmation":"  resetar  "}`))
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, userA))
	rr = httptest.NewRecorder()
	h.ResetMemories(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("esperava 200, obteve %d body=%s", rr.Code, rr.Body.String())
	}

	var resp struct {
		Success bool                         `json:"success"`
		Deleted repository.MemoryResetCounts `json:"deleted"`
	}
	if err := json.NewDecoder(rr.Body).Decode(&resp); err != nil {
		t.Fatalf("decode resp: %v", err)
	}
	if !resp.Success {
		t.Fatalf("esperava success=true")
	}
	if resp.Deleted.Facts != 1 || resp.Deleted.Episodes != 1 || resp.Deleted.Themes != 1 ||
		resp.Deleted.RuntimeMemories != 1 || resp.Deleted.ProfileKeys != 1 || resp.Deleted.Entities != 1 {
		t.Fatalf("contagens inesperadas: %+v", resp.Deleted)
	}

	// Verifica que todas as 9 tabelas (+ memories_fts) foram limpas para userA
	for _, tc := range []struct {
		table string
		q     string
		args  []any
	}{
		{"memory_episode_facts", `SELECT COUNT(*) FROM memory_episode_facts WHERE episode_id = 'ep-a' OR memory_id = 'fact-a'`, nil},
		{"memory_embeddings", `SELECT COUNT(*) FROM memory_embeddings WHERE user_id = ?`, []any{userA}},
		{"memories", `SELECT COUNT(*) FROM memories WHERE user_id = ?`, []any{userA}},
		{"memories_fts", `SELECT COUNT(*) FROM memories_fts WHERE memories_fts MATCH ?`, []any{"a"}},
		{"user_memories_fts", `SELECT COUNT(*) FROM user_memories_fts WHERE user_id = ?`, []any{userA}},
		{"user_memories", `SELECT COUNT(*) FROM user_memories WHERE user_id = ?`, []any{userA}},
		{"memory_episodes", `SELECT COUNT(*) FROM memory_episodes WHERE user_id = ?`, []any{userA}},
		{"memory_thematic_summaries", `SELECT COUNT(*) FROM memory_thematic_summaries WHERE user_id = ?`, []any{userA}},
		{"user_core_profile", `SELECT COUNT(*) FROM user_core_profile WHERE user_id = ?`, []any{userA}},
		{"user_entities", `SELECT COUNT(*) FROM user_entities WHERE user_id = ?`, []any{userA}},
	} {
		if got := countRows(t, db, tc.q, tc.args...); got != 0 {
			t.Errorf("esperava 0 linhas em %s para userA, obteve %d", tc.table, got)
		}
	}

	// Isolamento multi-tenant: userB 100% intacto
	for _, q := range []string{
		`SELECT COUNT(*) FROM memories WHERE user_id = ?`,
		`SELECT COUNT(*) FROM memory_embeddings WHERE user_id = ?`,
		`SELECT COUNT(*) FROM user_memories WHERE user_id = ?`,
		`SELECT COUNT(*) FROM user_memories_fts WHERE user_id = ?`,
		`SELECT COUNT(*) FROM memory_episodes WHERE user_id = ?`,
		`SELECT COUNT(*) FROM memory_thematic_summaries WHERE user_id = ?`,
		`SELECT COUNT(*) FROM user_core_profile WHERE user_id = ?`,
		`SELECT COUNT(*) FROM user_entities WHERE user_id = ?`,
	} {
		if got := countRows(t, db, q, userB); got != 1 {
			t.Errorf("isolamento violado (%s): esperava 1 para userB, obteve %d", q, got)
		}
	}

	// Preservação de bot_memories, conversation_threads, events, todos
	for _, tbl := range []string{"bot_memories", "conversation_threads", "events", "todos"} {
		if got := countRows(t, db, `SELECT COUNT(*) FROM `+tbl+` WHERE user_id = ?`, userA); got != 1 {
			t.Errorf("esperava %s preservado (1), obteve %d", tbl, got)
		}
	}
}

func seedLearnedRules(t *testing.T, db *sql.DB, userID, suffix string) {
	t.Helper()
	now := time.Now().UTC().Format(time.RFC3339)
	for _, s := range []struct {
		q    string
		args []any
	}{
		{`INSERT INTO user_routing_prefs (user_id, pref_type, key_name, target_value, confidence, confirm_count, updated_at) VALUES (?, 'lexicon', 'almoco', 'restaurante', 'confirmed', 2, ?)`, []any{userID, now}},
		{`INSERT INTO finance_rules (id, user_id, match_type, match_value, set_category_pt, created_at) VALUES (?, ?, 'merchant', 'UBER', 'Transporte', ?)`, []any{"fr-" + suffix, userID, now}},
		{`INSERT INTO feed_preferences (user_id, topic, weight, muted, updated_at) VALUES (?, 'tech', 1.5, 0, ?)`, []any{userID, now}},
		{`INSERT INTO people (id, user_id, display_name, vip_score, tone_profile, updated_at) VALUES (?, ?, ?, 8, 'formal', ?)`, []any{"ppl-" + suffix, userID, "Maria " + suffix, now}},
	} {
		if _, err := db.Exec(s.q, s.args...); err != nil {
			t.Fatalf("seed learned %s: %v", s.q, err)
		}
	}
}

func TestMemoryHandler_ResetMemories_IncludeLearnedRules(t *testing.T) {
	db, h, userA, userB := setupResetTestDB(t)
	now := time.Now().UTC().Format(time.RFC3339)

	seedAllMemoryTables(t, db, userA, "la")
	seedLearnedRules(t, db, userA, "la")
	seedLearnedRules(t, db, userB, "lb")

	if _, err := db.Exec(`INSERT INTO triggers (id, user_id, title, query, status, created_at, updated_at) VALUES ('trg-l1', ?, 'Bot', 'Prompt', 'active', ?, ?)`, userA, now, now); err != nil {
		t.Fatalf("seed trigger: %v", err)
	}
	if _, err := db.Exec(`INSERT INTO bot_memories (id, bot_id, user_id, content, created_at, updated_at) VALUES ('bm-la', 'trg-l1', ?, 'Bot A', ?, ?)`, userA, now, now); err != nil {
		t.Fatalf("seed bot_memories: %v", err)
	}

	// 1. Default (omitido / false) preserva as regras aprendidas
	req := httptest.NewRequest(http.MethodPost, "/api/v1/memories/reset", bytes.NewBufferString(`{"confirmation":"RESETAR"}`))
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, userA))
	rr := httptest.NewRecorder()
	h.ResetMemories(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("esperava 200 (default false), obteve %d body=%s", rr.Code, rr.Body.String())
	}
	var respFalse struct {
		Success bool                         `json:"success"`
		Deleted repository.MemoryResetCounts `json:"deleted"`
	}
	if err := json.NewDecoder(rr.Body).Decode(&respFalse); err != nil {
		t.Fatalf("decode false resp: %v", err)
	}
	if respFalse.Deleted.RoutingPrefs != 0 || respFalse.Deleted.FinanceRules != 0 ||
		respFalse.Deleted.FeedPrefs != 0 || respFalse.Deleted.PeopleReset != 0 {
		t.Fatalf("esperava 0 regras resetadas com default false, obteve %+v", respFalse.Deleted)
	}
	for _, tbl := range []string{"user_routing_prefs", "finance_rules", "feed_preferences", "people"} {
		if got := countRows(t, db, `SELECT COUNT(*) FROM `+tbl+` WHERE user_id = ?`, userA); got != 1 {
			t.Errorf("esperava %s preservado com include_learned_rules=false, obteve %d", tbl, got)
		}
	}

	// 2. Com include_learned_rules=true limpa/reseta os 4 stores apenas para userA
	req = httptest.NewRequest(http.MethodPost, "/api/v1/memories/reset", bytes.NewBufferString(`{"confirmation":"RESETAR","include_learned_rules":true}`))
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, userA))
	rr = httptest.NewRecorder()
	h.ResetMemories(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("esperava 200 (true), obteve %d body=%s", rr.Code, rr.Body.String())
	}
	var respTrue struct {
		Success bool                         `json:"success"`
		Deleted repository.MemoryResetCounts `json:"deleted"`
	}
	if err := json.NewDecoder(rr.Body).Decode(&respTrue); err != nil {
		t.Fatalf("decode true resp: %v", err)
	}
	if respTrue.Deleted.RoutingPrefs != 1 || respTrue.Deleted.FinanceRules != 1 ||
		respTrue.Deleted.FeedPrefs != 1 || respTrue.Deleted.PeopleReset != 1 {
		t.Fatalf("esperava 1 em cada contador de regras aprendidas, obteve %+v", respTrue.Deleted)
	}
	for _, tbl := range []string{"user_routing_prefs", "finance_rules", "feed_preferences"} {
		if got := countRows(t, db, `SELECT COUNT(*) FROM `+tbl+` WHERE user_id = ?`, userA); got != 0 {
			t.Errorf("esperava 0 em %s para userA, obteve %d", tbl, got)
		}
		if got := countRows(t, db, `SELECT COUNT(*) FROM `+tbl+` WHERE user_id = ?`, userB); got != 1 {
			t.Errorf("isolamento violado em %s para userB: obteve %d", tbl, got)
		}
	}
	// Linha de people preservada com tone_profile NULL e vip_score 0 para userA
	var vipA, vipB int
	var toneA, toneB sql.NullString
	if err := db.QueryRow(`SELECT vip_score, tone_profile FROM people WHERE user_id = ?`, userA).Scan(&vipA, &toneA); err != nil {
		t.Fatalf("linha de people para userA deveria ser preservada: %v", err)
	}
	if vipA != 0 || toneA.Valid {
		t.Errorf("esperava people resetado para userA (vip=0, tone=NULL), obteve vip=%d tone=%v", vipA, toneA)
	}
	if err := db.QueryRow(`SELECT vip_score, tone_profile FROM people WHERE user_id = ?`, userB).Scan(&vipB, &toneB); err != nil {
		t.Fatalf("linha de people para userB deveria estar intacta: %v", err)
	}
	if vipB != 8 || !toneB.Valid || toneB.String != "formal" {
		t.Errorf("isolamento violado em people para userB: vip=%d tone=%v", vipB, toneB)
	}
	if got := countRows(t, db, `SELECT COUNT(*) FROM bot_memories WHERE user_id = ?`, userA); got != 1 {
		t.Errorf("bot_memories deveria permanecer preservado, obteve %d", got)
	}
}
