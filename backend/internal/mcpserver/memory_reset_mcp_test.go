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
