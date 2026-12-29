package memory

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"testing"
	"time"

	_ "modernc.org/sqlite"

	adkmem "google.golang.org/adk/v2/memory"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
)

func openTemporalTestDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	_, err = db.Exec(`
		CREATE TABLE memories (
			id TEXT PRIMARY KEY,
			user_id TEXT NOT NULL,
			category TEXT NOT NULL DEFAULT 'general',
			content TEXT NOT NULL,
			importance INTEGER NOT NULL DEFAULT 3,
			confidence REAL NOT NULL DEFAULT 1.0,
			access_count INTEGER NOT NULL DEFAULT 0,
			last_accessed_at DATETIME,
			superseded_by TEXT NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL,
			updated_at DATETIME NOT NULL
		);
		CREATE VIRTUAL TABLE memories_fts USING fts5(content, content='memories', content_rowid='rowid');
		CREATE TRIGGER memories_ai AFTER INSERT ON memories BEGIN
			INSERT INTO memories_fts(rowid, content) VALUES (new.rowid, new.content);
		END;
		CREATE TRIGGER memories_ad AFTER DELETE ON memories BEGIN
			INSERT INTO memories_fts(memories_fts, rowid, content) VALUES('delete', old.rowid, old.content);
		END;
		CREATE TRIGGER memories_au AFTER UPDATE ON memories BEGIN
			INSERT INTO memories_fts(memories_fts, rowid, content) VALUES('delete', old.rowid, old.content);
			INSERT INTO memories_fts(rowid, content) VALUES (new.rowid, new.content);
		END;
		CREATE TABLE memory_embeddings (
			memory_id TEXT PRIMARY KEY,
			user_id TEXT NOT NULL,
			model_name TEXT NOT NULL,
			dimensions INTEGER NOT NULL,
			embedding_blob BLOB NOT NULL,
			updated_at DATETIME NOT NULL
		);
	`)
	if err != nil {
		t.Fatalf("create base schema: %v", err)
	}
	// Schema temporal aditivo (valid_from/valid_to)
	for _, stmt := range []string{
		`ALTER TABLE memories ADD COLUMN valid_from TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE memories ADD COLUMN valid_to TEXT NOT NULL DEFAULT ''`,
	} {
		if _, err := db.Exec(stmt); err != nil {
			t.Fatalf("alter memories: %v", err)
		}
	}
	return db
}

func fixedEmbedder(vectors map[string][]float32) repository.EmbedderFunc {
	return func(_ context.Context, text string) ([]float32, error) {
		if v, ok := vectors[text]; ok {
			return v, nil
		}
		return DefaultSemanticEmbedder(context.Background(), text)
	}
}

func TestConsolidateFactTemporal_ADD_NOOP_UPDATE_DELETE(t *testing.T) {
	ctx := context.Background()
	db := openTemporalTestDB(t)
	repo := repository.NewMemoryRepository(db)
	vecs := map[string][]float32{
		"prefiro café sem açúcar": {1, 0, 0, 0},
		"prefiro cafe sem acucar": {0.99, 0.05, 0, 0}, // cos >= 0.94 -> NOOP
		"prefiro café com açúcar": {0.92, 0.39, 0, 0}, // polaridade oposta -> UPDATE
		"esquece o café":          {0.85, 0.52, 0, 0}, // revogação -> DELETE
	}
	svc := NewSQLiteMemoryService(repo, nil, fixedEmbedder(vecs))

	// 1. ADD cria nova memória com valid_from preenchido
	act, id1, err := svc.ConsolidateFactTemporal(ctx, "u1", "preference", "prefiro café sem açúcar", 4)
	if err != nil || act != TemporalActionADD || id1 == "" {
		t.Fatalf("ADD falhou: act=%s id=%s err=%v", act, id1, err)
	}
	m1, err := repo.GetByID(id1, "u1")
	if err != nil || m1.ValidFrom == "" || m1.ValidTo != "" {
		t.Fatalf("valid_from/valid_to inválidos após ADD: %+v err=%v", m1, err)
	}

	// 2. NOOP com cosseno >= 0.94 não duplica linha
	act, idNoop, err := svc.ConsolidateFactTemporal(ctx, "u1", "preference", "prefiro cafe sem acucar", 4)
	if err != nil || act != TemporalActionNOOP || idNoop != id1 {
		t.Fatalf("NOOP falhou: act=%s id=%s err=%v", act, idNoop, err)
	}
	var total int
	_ = db.QueryRow(`SELECT COUNT(*) FROM memories WHERE user_id = 'u1'`).Scan(&total)
	if total != 1 {
		t.Fatalf("esperado 1 memória após NOOP, obtido %d", total)
	}

	// 3. UPDATE fecha valid_to da antiga, grava superseded_by e SearchMemory retorna apenas a nova
	act, id2, err := svc.ConsolidateFactTemporal(ctx, "u1", "preference", "prefiro café com açúcar", 4)
	if err != nil || act != TemporalActionUPDATE || id2 == "" || id2 == id1 {
		t.Fatalf("UPDATE falhou: act=%s id=%s err=%v", act, id2, err)
	}
	m1After, err := repo.GetByID(id1, "u1")
	if err != nil || m1After.ValidTo == "" || m1After.SupersededBy != id2 {
		t.Fatalf("antiga não foi fechada no UPDATE: %+v err=%v", m1After, err)
	}
	resp, err := svc.SearchMemory(ctx, &adkmem.SearchRequest{UserID: "u1", Query: "café"})
	if err != nil || len(resp.Memories) != 1 || resp.Memories[0].ID != id2 {
		t.Fatalf("SearchMemory deveria retornar apenas %s, obtido %+v err=%v", id2, resp.Memories, err)
	}

	// 4. DELETE fecha valid_to imediatamente e some de SearchMemory
	act, idDel, err := svc.ConsolidateFactTemporal(ctx, "u1", "preference", "esquece o café", 4)
	if err != nil || act != TemporalActionDELETE || idDel != id2 {
		t.Fatalf("DELETE falhou: act=%s id=%s err=%v", act, idDel, err)
	}
	m2After, err := repo.GetByID(id2, "u1")
	if err != nil || m2After.ValidTo == "" {
		t.Fatalf("memória não foi fechada no DELETE: %+v err=%v", m2After, err)
	}
	resp, err = svc.SearchMemory(ctx, &adkmem.SearchRequest{UserID: "u1", Query: "café"})
	if err != nil || len(resp.Memories) != 0 {
		t.Fatalf("SearchMemory deveria estar vazio após DELETE, obtido %+v err=%v", resp.Memories, err)
	}
}

func TestGetCoreMemoryBlock_RespectsMaxChars(t *testing.T) {
	db := openTemporalTestDB(t)
	repo := repository.NewMemoryRepository(db)
	now := time.Now().UTC()
	longText := strings.Repeat("preferência detalhada ", 20)
	for i := 0; i < 10; i++ {
		err := repo.Create(&domain.Memory{
			ID:         fmt.Sprintf("m-%d", i),
			UserID:     "u-core",
			Category:   "preference",
			Content:    fmt.Sprintf("%d %s", i, longText),
			Importance: 5,
			Confidence: 1.0,
			CreatedAt:  now,
			UpdatedAt:  now,
		})
		if err != nil {
			t.Fatalf("create mem %d: %v", i, err)
		}
	}
	svc := NewSQLiteMemoryService(repo, nil, nil)
	block := svc.GetCoreMemoryBlock("u-core")
	if block == "" {
		t.Fatal("esperado core_memory não vazio")
	}
	if len(block) > 1200 {
		t.Fatalf("core_memory excedeu 1200 chars: %d", len(block))
	}
}
