package proactive

import (
	"context"
	"database/sql"
	"strings"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

func setupDiscoveryTestDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	schema := `
CREATE TABLE routines (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	title TEXT NOT NULL,
	category TEXT NOT NULL,
	enabled INTEGER NOT NULL DEFAULT 1,
	goal_text TEXT NOT NULL
);
CREATE TABLE feed_items (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	kind TEXT NOT NULL,
	icon_key TEXT NOT NULL,
	topic TEXT NOT NULL,
	title TEXT NOT NULL,
	body_markdown TEXT NOT NULL,
	source_links_json TEXT NOT NULL,
	media_json TEXT NOT NULL,
	action_label TEXT NOT NULL,
	action_block_id TEXT,
	provenance_json TEXT NOT NULL,
	score INTEGER NOT NULL,
	feedback_state TEXT NOT NULL,
	snoozed_until TEXT,
	discussed_chat_id TEXT,
	read_at TEXT,
	dismissed_at TEXT,
	group_key TEXT NOT NULL,
	created_at TEXT NOT NULL,
	expires_at TEXT
);
CREATE TABLE events (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	title TEXT NOT NULL,
	location TEXT,
	start_at TEXT NOT NULL,
	end_at TEXT NOT NULL
);
CREATE TABLE finance_transactions (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL,
	description TEXT NOT NULL,
	amount REAL NOT NULL,
	occurred_at TEXT NOT NULL
);
`
	if _, err := db.Exec(schema); err != nil {
		t.Fatalf("create schema: %v", err)
	}
	return db
}

func TestDiscoveryWorker_FinanceRecurringIncrease(t *testing.T) {
	db := setupDiscoveryTestDB(t)
	feedSvc := NewFeedService(db)
	gk := NewAttentionGatekeeper(10 * time.Second)
	worker := NewProactiveDiscoveryWorker(db, feedSvc, gk, nil)

	now := time.Date(2026, 6, 15, 11, 30, 0, 0, time.UTC) // 08:30 BRT
	prevMonth := now.Add(-35 * 24 * time.Hour).Format(time.RFC3339)
	currMonth := now.Add(-2 * 24 * time.Hour).Format(time.RFC3339)

	_, err := db.Exec(`
		INSERT INTO finance_transactions (id, user_id, description, amount, occurred_at) VALUES
		('t1', 'u1', 'Spotify Family', -21.90, ?),
		('t2', 'u1', 'Spotify Family', -27.90, ?)
	`, prevMonth, currMonth)
	if err != nil {
		t.Fatalf("insert tx: %v", err)
	}

	published, err := worker.RunOnce(context.Background(), now)
	if err != nil {
		t.Fatalf("RunOnce: %v", err)
	}
	if published != 1 {
		t.Fatalf("expected 1 published item, got %d", published)
	}

	items, err := feedSvc.List(context.Background(), "u1", "sugestoes", 10)
	if err != nil {
		t.Fatalf("list feed: %v", err)
	}
	if len(items) != 1 || items[0].Kind != FeedKindProactiveIdea {
		t.Fatalf("unexpected feed items: %+v", items)
	}
	if !strings.Contains(items[0].GroupKey, "proactive:finance:") {
		t.Fatalf("unexpected group key: %s", items[0].GroupKey)
	}
}

func TestDiscoveryWorker_CommuteSignalAndDeduplication(t *testing.T) {
	db := setupDiscoveryTestDB(t)
	feedSvc := NewFeedService(db)
	gk := NewAttentionGatekeeper(10 * time.Second)
	worker := NewProactiveDiscoveryWorker(db, feedSvc, gk, nil)

	now := time.Date(2026, 6, 15, 11, 30, 0, 0, time.UTC) // 08:30 BRT
	start := now.Add(4 * time.Hour).Format(time.RFC3339)
	end := now.Add(5 * time.Hour).Format(time.RFC3339)

	_, err := db.Exec(`
		INSERT INTO events (id, user_id, title, location, start_at, end_at) VALUES
		('e1', 'u1', 'Reunião Cliente', 'Av. Paulista, 1000', ?, ?)
	`, start, end)
	if err != nil {
		t.Fatalf("insert event: %v", err)
	}

	pub1, err := worker.RunOnce(context.Background(), now)
	if err != nil || pub1 != 1 {
		t.Fatalf("expected 1 publish, got %d (err=%v)", pub1, err)
	}

	// Segunda execução não deve duplicar (group_key nas últimas 48h).
	pub2, err := worker.RunOnce(context.Background(), now.Add(1*time.Hour))
	if err != nil || pub2 != 0 {
		t.Fatalf("expected 0 duplicate publish, got %d (err=%v)", pub2, err)
	}

	// Usuário com rotina ativa de deslocamento não recebe novo alerta.
	_, err = db.Exec(`
		INSERT INTO routines (id, user_id, title, category, enabled, goal_text) VALUES
		('r1', 'u2', 'Alerta de saída e trânsito', 'agenda', 1, 'Checar rota antes de sair')
	`)
	if err != nil {
		t.Fatalf("insert routine: %v", err)
	}
	_, err = db.Exec(`
		INSERT INTO events (id, user_id, title, location, start_at, end_at) VALUES
		('e2', 'u2', 'Consulta Médica', 'Rua das Flores, 50', ?, ?)
	`, start, end)
	if err != nil {
		t.Fatalf("insert event u2: %v", err)
	}

	pub3, err := worker.RunOnce(context.Background(), now)
	if err != nil || pub3 != 0 {
		t.Fatalf("expected 0 publish for u2 with commute routine, got %d (err=%v)", pub3, err)
	}
}

func TestDiscoveryWorker_RespectsQuietHoursBRT(t *testing.T) {
	db := setupDiscoveryTestDB(t)
	feedSvc := NewFeedService(db)
	gk := NewAttentionGatekeeper(10 * time.Second)
	worker := NewProactiveDiscoveryWorker(db, feedSvc, gk, nil)

	quietUTC := time.Date(2026, 6, 16, 2, 30, 0, 0, time.UTC)  // 23:30 BRT
	activeUTC := time.Date(2026, 6, 16, 11, 30, 0, 0, time.UTC) // 08:30 BRT

	start := activeUTC.Add(4 * time.Hour).Format(time.RFC3339)
	end := activeUTC.Add(5 * time.Hour).Format(time.RFC3339)
	_, err := db.Exec(`
		INSERT INTO events (id, user_id, title, location, start_at, end_at) VALUES
		('e1', 'u1', 'Café Presencial', 'Padaria Central', ?, ?)
	`, start, end)
	if err != nil {
		t.Fatalf("insert event: %v", err)
	}

	pubQuiet, err := worker.RunOnce(context.Background(), quietUTC)
	if err != nil || pubQuiet != 0 {
		t.Fatalf("expected 0 during quiet hours, got %d (err=%v)", pubQuiet, err)
	}

	pubActive, err := worker.RunOnce(context.Background(), activeUTC)
	if err != nil || pubActive != 1 {
		t.Fatalf("expected 1 during active hours, got %d (err=%v)", pubActive, err)
	}
}

func TestGatekeeper_MorningBriefDigest(t *testing.T) {
	gk := NewAttentionGatekeeper(10 * time.Second)
	var flushedDigest string
	gk.SetFlushCallback(func(_ string, _ []CandidateAlert, digest string) {
		flushedDigest = digest
	})

	gk.EnqueueMorningBrief(CandidateAlert{UserID: "u1", Topic: "financas", Title: "Reajuste no Spotify"})
	gk.EnqueueMorningBrief(CandidateAlert{UserID: "u1", Topic: "agenda", Title: "Saída para Reunião"})

	batch, digest := gk.FlushMorningBrief("u1")
	if len(batch) != 2 {
		t.Fatalf("expected 2 items in morning brief, got %d", len(batch))
	}
	if !strings.HasPrefix(digest, "🌅 Resumo da manhã do Vito") {
		t.Fatalf("unexpected morning brief header: %q", digest)
	}
	if !strings.Contains(digest, "• [financas] Reajuste no Spotify") || !strings.Contains(digest, "• [agenda] Saída para Reunião") {
		t.Fatalf("missing items in morning brief digest: %q", digest)
	}
	if flushedDigest != digest {
		t.Fatalf("callback digest mismatch")
	}
}
