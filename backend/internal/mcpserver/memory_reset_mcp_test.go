package mcpserver

import (
	"context"
	"encoding/json"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	_ "modernc.org/sqlite"
)

func TestMCP_MemoryReset(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test_mcp_reset.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	userA, userB := "mcp-reset-a", "mcp-reset-b"
	userRepo := repository.NewUserRepository(db)
	now := time.Now().UTC()
	for _, u := range []struct{ id, email string }{{userA, "ma@example.com"}, {userB, "mb@example.com"}} {
		if err := userRepo.Create(&domain.User{
			ID: u.id, Name: u.id, Email: u.email, PasswordHash: "hash", CreatedAt: now, UpdatedAt: now,
		}); err != nil {
			t.Fatalf("create user %s: %v", u.id, err)
		}
	}

	nowStr := now.Format(time.RFC3339)
	for _, s := range []struct {
		q    string
		args []any
	}{
		{`INSERT INTO memories (id, user_id, category, content, created_at, updated_at) VALUES ('m-a', ?, 'fact', 'Mem A', ?, ?)`, []any{userA, nowStr, nowStr}},
		{`INSERT INTO memories (id, user_id, category, content, created_at, updated_at) VALUES ('m-b', ?, 'fact', 'Mem B', ?, ?)`, []any{userB, nowStr, nowStr}},
		{`INSERT INTO triggers (id, user_id, title, query, status, created_at, updated_at) VALUES ('t1', ?, 'Bot', 'Prompt', 'active', ?, ?)`, []any{userA, nowStr, nowStr}},
		{`INSERT INTO bot_memories (id, bot_id, user_id, content, created_at, updated_at) VALUES ('bm-a', 't1', ?, 'Bot A', ?, ?)`, []any{userA, nowStr, nowStr}},
	} {
		if _, err := db.Exec(s.q, s.args...); err != nil {
			t.Fatalf("seed %s: %v", s.q, err)
		}
	}

	srv := NewServer(Config{
		ReadDB:          db,
		WriteDB:         db,
		MemoryHierarchy: repository.NewMemoryHierarchyRepository(db),
		MemoryFactRepo:  repository.NewMemoryRepository(db),
	})

	// Tool registrada
	found := false
	for _, d := range srv.listToolDefinitions() {
		if d.Name == "vito_memory_reset" {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("vito_memory_reset ausente em listToolDefinitions()")
	}

	ctx := context.Background()
	tok := &AuthTokenInfo{UserID: userA, Scopes: []string{"write:reversible"}}

	// Erro com confirmation ausente/errada
	for _, raw := range []string{`{}`, `{"confirmation":"APAGAR"}`} {
		_, isErr, handled := srv.callExtraTool(ctx, tok, "vito_memory_reset", json.RawMessage(raw))
		if !handled || !isErr {
			t.Fatalf("esperava erro para args=%s", raw)
		}
	}

	// Erro sem escopo write:reversible
	noScope := &AuthTokenInfo{UserID: userA, Scopes: []string{"read"}}
	if _, isErr, handled := srv.callExtraTool(ctx, noScope, "vito_memory_reset", json.RawMessage(`{"confirmation":"RESETAR"}`)); !handled || !isErr {
		t.Fatalf("esperava erro de escopo insuficiente")
	}

	// Sucesso com "  RESETAR  "
	res, isErr, handled := srv.callExtraTool(ctx, tok, "vito_memory_reset", json.RawMessage(`{"confirmation":"  RESETAR  "}`))
	if !handled || isErr || res["success"] != true {
		t.Fatalf("falha em vito_memory_reset: handled=%v isErr=%v res=%+v", handled, isErr, res)
	}

	var countA, countB, countBot int
	_ = db.QueryRow(`SELECT COUNT(*) FROM memories WHERE user_id = ?`, userA).Scan(&countA)
	_ = db.QueryRow(`SELECT COUNT(*) FROM memories WHERE user_id = ?`, userB).Scan(&countB)
	_ = db.QueryRow(`SELECT COUNT(*) FROM bot_memories WHERE user_id = ?`, userA).Scan(&countBot)
	if countA != 0 {
		t.Errorf("esperava 0 memórias para userA, obteve %d", countA)
	}
	if countB != 1 {
		t.Errorf("esperava 1 memória preservada para userB, obteve %d", countB)
	}
	if countBot != 1 {
		t.Errorf("esperava 1 bot_memory preservada para userA, obteve %d", countBot)
	}
}

func TestMCP_MemoryReset_IncludeLearnedRules(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "test_mcp_reset_learned.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	userA, userB := "mcp-la", "mcp-lb"
	userRepo := repository.NewUserRepository(db)
	now := time.Now().UTC()
	for _, u := range []struct{ id, email string }{{userA, "mla@example.com"}, {userB, "mlb@example.com"}} {
		if err := userRepo.Create(&domain.User{
			ID: u.id, Name: u.id, Email: u.email, PasswordHash: "hash", CreatedAt: now, UpdatedAt: now,
		}); err != nil {
			t.Fatalf("create user %s: %v", u.id, err)
		}
	}

	nowStr := now.Format(time.RFC3339)
	for _, s := range []struct {
		q    string
		args []any
	}{
		{`INSERT INTO user_routing_prefs (user_id, pref_type, key_name, target_value, confidence, confirm_count, updated_at) VALUES (?, 'lexicon', 'cafe', 'padaria', 'confirmed', 2, ?)`, []any{userA, nowStr}},
		{`INSERT INTO user_routing_prefs (user_id, pref_type, key_name, target_value, confidence, confirm_count, updated_at) VALUES (?, 'lexicon', 'cafe', 'padaria', 'confirmed', 2, ?)`, []any{userB, nowStr}},
		{`INSERT INTO finance_rules (id, user_id, match_type, match_value, set_category_pt, created_at) VALUES ('fr-a', ?, 'merchant', 'IFOOD', 'Alimentação', ?)`, []any{userA, nowStr}},
		{`INSERT INTO finance_rules (id, user_id, match_type, match_value, set_category_pt, created_at) VALUES ('fr-b', ?, 'merchant', 'IFOOD', 'Alimentação', ?)`, []any{userB, nowStr}},
		{`INSERT INTO feed_preferences (user_id, topic, weight, muted, updated_at) VALUES (?, 'economia', 1.2, 0, ?)`, []any{userA, nowStr}},
		{`INSERT INTO feed_preferences (user_id, topic, weight, muted, updated_at) VALUES (?, 'economia', 1.2, 0, ?)`, []any{userB, nowStr}},
		{`INSERT INTO people (id, user_id, display_name, vip_score, tone_profile, updated_at) VALUES ('p-a', ?, 'João A', 5, 'direto', ?)`, []any{userA, nowStr}},
		{`INSERT INTO people (id, user_id, display_name, vip_score, tone_profile, updated_at) VALUES ('p-b', ?, 'João B', 5, 'direto', ?)`, []any{userB, nowStr}},
		{`INSERT INTO triggers (id, user_id, title, query, status, created_at, updated_at) VALUES ('t-l1', ?, 'Bot', 'Prompt', 'active', ?, ?)`, []any{userA, nowStr, nowStr}},
		{`INSERT INTO bot_memories (id, bot_id, user_id, content, created_at, updated_at) VALUES ('bm-la', 't-l1', ?, 'Bot A', ?, ?)`, []any{userA, nowStr, nowStr}},
	} {
		if _, err := db.Exec(s.q, s.args...); err != nil {
			t.Fatalf("seed %s: %v", s.q, err)
		}
	}

	srv := NewServer(Config{
		ReadDB:          db,
		WriteDB:         db,
		MemoryHierarchy: repository.NewMemoryHierarchyRepository(db),
		MemoryFactRepo:  repository.NewMemoryRepository(db),
	})

	ctx := context.Background()
	tok := &AuthTokenInfo{UserID: userA, Scopes: []string{"write:reversible"}}

	// Default (include_learned_rules omitido/false) preserva os 4 stores
	resFalse, isErr, handled := srv.callExtraTool(ctx, tok, "vito_memory_reset", json.RawMessage(`{"confirmation":"RESETAR"}`))
	if !handled || isErr || resFalse["success"] != true {
		t.Fatalf("falha reset default: handled=%v isErr=%v res=%+v", handled, isErr, resFalse)
	}
	var cA int
	_ = db.QueryRow(`SELECT COUNT(*) FROM user_routing_prefs WHERE user_id = ?`, userA).Scan(&cA)
	if cA != 1 {
		t.Fatalf("esperava user_routing_prefs preservado com default false, obteve %d", cA)
	}

	// Com include_learned_rules=true limpa/reseta apenas userA
	resTrue, isErr, handled := srv.callExtraTool(ctx, tok, "vito_memory_reset", json.RawMessage(`{"confirmation":"RESETAR","include_learned_rules":true}`))
	if !handled || isErr || resTrue["success"] != true {
		t.Fatalf("falha reset com include_learned_rules=true: handled=%v isErr=%v res=%+v", handled, isErr, resTrue)
	}
	counts, ok := resTrue["deleted"].(repository.MemoryResetCounts)
	if !ok {
		t.Fatalf("tipo inesperado para deleted: %T", resTrue["deleted"])
	}
	if counts.RoutingPrefs != 1 || counts.FinanceRules != 1 || counts.FeedPrefs != 1 || counts.PeopleReset != 1 {
		t.Fatalf("contadores inesperados: %+v", counts)
	}

	for _, tbl := range []string{"user_routing_prefs", "finance_rules", "feed_preferences"} {
		var nA, nB int
		_ = db.QueryRow(`SELECT COUNT(*) FROM `+tbl+` WHERE user_id = ?`, userA).Scan(&nA)
		_ = db.QueryRow(`SELECT COUNT(*) FROM `+tbl+` WHERE user_id = ?`, userB).Scan(&nB)
		if nA != 0 || nB != 1 {
			t.Errorf("%s: esperava userA=0 userB=1, obteve userA=%d userB=%d", tbl, nA, nB)
		}
	}
	var vipA, vipB, botCount int
	_ = db.QueryRow(`SELECT vip_score FROM people WHERE user_id = ?`, userA).Scan(&vipA)
	_ = db.QueryRow(`SELECT vip_score FROM people WHERE user_id = ?`, userB).Scan(&vipB)
	_ = db.QueryRow(`SELECT COUNT(*) FROM bot_memories WHERE user_id = ?`, userA).Scan(&botCount)
	if vipA != 0 || vipB != 5 || botCount != 1 {
		t.Errorf("esperava vipA=0 vipB=5 botCount=1, obteve vipA=%d vipB=%d botCount=%d", vipA, vipB, botCount)
	}
}
