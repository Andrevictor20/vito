package uiblocks

import (
	"context"
	"encoding/json"
	"errors"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestUIBlocks_ConcurrentActionExecutesExactlyOnce(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "uiblocks.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	store := NewStore(db, db)
	ctx := context.Background()
	sub, unsub := store.Subscribe()
	defer unsub()

	created, err := store.Create(ctx, Block{
		ID:        "blk_1",
		UserID:    "u1",
		BlockType: "action_proposal",
		Data:      json.RawMessage(`{"title":"Enviar e-mail"}`),
	})
	if err != nil || created.Status != StatusPending {
		t.Fatalf("create falhou: %v %+v", err, created)
	}

	att, err := store.HomeAttention(ctx, "u1", 3)
	if err != nil || len(att.Cards) != 1 {
		t.Fatalf("HomeAttention inesperado: err=%v %+v", err, att)
	}

	var execCount atomic.Int32
	var errCount atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(via string) {
			defer wg.Done()
			_, e := store.ExecuteAction(ctx, "u1", "blk_1", via, StatusCompleted, func(_ Block) error {
				execCount.Add(1)
				return nil
			})
			if errors.Is(e, ErrAlreadyResolved) {
				errCount.Add(1)
			} else if e != nil {
				t.Errorf("erro inesperado: %v", e)
			}
		}([]string{"app", "voice"}[i])
	}
	wg.Wait()

	if execCount.Load() != 1 || errCount.Load() != 1 {
		t.Fatalf("esperava execução exatamente 1x (exec=%d alreadyResolved=%d)", execCount.Load(), errCount.Load())
	}

	// Confere broadcast SSE block.updated
	sawCompleted := false
	for len(sub) > 0 {
		ev := <-sub
		if ev.ID == "blk_1" && ev.Status == StatusCompleted {
			sawCompleted = true
		}
	}
	if !sawCompleted {
		t.Fatal("esperava broadcast block.updated com status completed")
	}
}
