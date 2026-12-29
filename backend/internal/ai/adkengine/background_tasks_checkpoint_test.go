package adkengine

import (
	"context"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

type spyBgNotifier struct {
	mu   sync.Mutex
	msgs []string
}

func (s *spyBgNotifier) RecordProactiveNotification(_ context.Context, _, _, _, message string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.msgs = append(s.msgs, message)
	return nil
}

func (s *spyBgNotifier) count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.msgs)
}

func TestBackgroundTaskCheckpoints_SaveLoadAndIsolation(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "bg_checkpoints.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatalf("database.Open failed: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	mgr := NewBackgroundTaskManager(nil, nil)
	mgr.SetCheckpointDB(db)

	ctx := context.Background()
	if err := mgr.SaveCheckpoint(ctx, "task-1", "user-a", 0, string(BgTaskPending), `{"title":"Pesquisa"}`); err != nil {
		t.Fatalf("SaveCheckpoint step 0 failed: %v", err)
	}
	if err := mgr.SaveCheckpoint(ctx, "task-1", "user-a", 1, string(BgTaskRunning), `{"progress":"50%"}`); err != nil {
		t.Fatalf("SaveCheckpoint step 1 failed: %v", err)
	}

	cp, err := mgr.LoadLatestCheckpoint(ctx, "task-1", "user-a")
	if err != nil {
		t.Fatalf("LoadLatestCheckpoint failed: %v", err)
	}
	if cp == nil || cp.StepIndex != 1 || cp.Status != string(BgTaskRunning) {
		t.Fatalf("unexpected checkpoint: %+v", cp)
	}

	other, err := mgr.LoadLatestCheckpoint(ctx, "task-1", "user-b")
	if err != nil {
		t.Fatalf("LoadLatestCheckpoint other user failed: %v", err)
	}
	if other != nil {
		t.Fatalf("expected nil checkpoint for user-b, got: %+v", other)
	}
}

func TestBackgroundTaskCheckpoints_RecoverInterruptedAfterRestart(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "bg_recover.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatalf("database.Open failed: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	ctx := context.Background()
	beforeRestart := NewBackgroundTaskManager(nil, nil)
	beforeRestart.SetCheckpointDB(db)
	if err := beforeRestart.SaveCheckpoint(ctx, "task-int", "user-1", 1, string(BgTaskRunning), `{"title":"Relatório","channel":"app"}`); err != nil {
		t.Fatalf("SaveCheckpoint failed: %v", err)
	}

	notifier := &spyBgNotifier{}
	afterRestart := NewBackgroundTaskManager(notifier, nil)
	afterRestart.SetCheckpointDB(db)

	n, err := afterRestart.RecoverInterruptedTasks(ctx)
	if err != nil {
		t.Fatalf("RecoverInterruptedTasks failed: %v", err)
	}
	if n != 1 {
		t.Fatalf("expected 1 recovered task, got %d", n)
	}

	info, ok := afterRestart.Get("task-int")
	if !ok {
		t.Fatalf("expected recovered task in memory")
	}
	if info.Status != BgTaskInterrupted {
		t.Fatalf("expected status %s, got %s", BgTaskInterrupted, info.Status)
	}
	if info.ProgressMsg != "Tarefa interrompida por reinício do servidor" {
		t.Fatalf("unexpected progress msg: %q", info.ProgressMsg)
	}
	if notifier.count() != 1 {
		t.Fatalf("expected 1 notification, got %d", notifier.count())
	}

	latest, err := afterRestart.LoadLatestCheckpoint(ctx, "task-int", "user-1")
	if err != nil {
		t.Fatalf("LoadLatestCheckpoint failed: %v", err)
	}
	if latest == nil || latest.Status != string(BgTaskInterrupted) || latest.StepIndex != 2 {
		t.Fatalf("unexpected terminal checkpoint: %+v", latest)
	}
}

func TestBackgroundTaskCheckpoints_SubmitPersistsCompleted(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "bg_submit.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatalf("database.Open failed: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	mgr := NewBackgroundTaskManager(nil, nil)
	mgr.SetCheckpointDB(db)

	ctx := context.Background()
	id := mgr.Submit(ctx, "user-submit", "thread-1", "app", "Gerar resumo", func(_ context.Context, report func(string)) (string, error) {
		report("Analisando dados...")
		return "Resumo pronto", nil
	})

	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		info, ok := mgr.Get(id)
		if ok && info.Status == BgTaskCompleted {
			break
		}
		time.Sleep(15 * time.Millisecond)
	}

	latest, err := mgr.LoadLatestCheckpoint(ctx, id, "user-submit")
	if err != nil {
		t.Fatalf("LoadLatestCheckpoint failed: %v", err)
	}
	if latest == nil || latest.Status != string(BgTaskCompleted) {
		t.Fatalf("expected completed checkpoint, got %+v", latest)
	}
}
