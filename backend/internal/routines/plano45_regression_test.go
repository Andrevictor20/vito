package routines

import (
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestTriggerRepo_ListDueTriggersMixedISOFormats(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "routines_p45.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatalf("database.Open: %v", err)
	}
	defer db.Close()

	// Garante FK de users para inserir trigger
	_, err = db.Exec(`INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES ('u1', 'u1@vito.app', 'User', 'hash', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)
	if err != nil {
		t.Fatalf("insert user: %v", err)
	}

	repo := NewTriggerRepository(db)
	now := time.Date(2026, 12, 26, 20, 30, 0, 0, time.UTC)

	// Insere um trigger com next_check_at em RFC3339 (com 'T') anterior a now
	_, err = db.Exec(`
		INSERT INTO triggers (id, user_id, title, query, condition_type, status, frequency, next_check_at, created_at, updated_at)
		VALUES ('t-iso', 'u1', 'Beber água', 'lembrete', 'daily_brief', 'active', 'hourly', '2026-12-26T20:00:00Z', '2026-12-26T10:00:00Z', '2026-12-26T10:00:00Z')
	`)
	if err != nil {
		t.Fatalf("insert trigger: %v", err)
	}

	due, err := repo.ListDueTriggers(now)
	if err != nil {
		t.Fatalf("ListDueTriggers: %v", err)
	}
	if len(due) != 1 || due[0].ID != "t-iso" {
		t.Fatalf("esperado trigger t-iso vencido, obteve %d", len(due))
	}

	// Confirma que TriggerEvalTimeout >= 50s e que lembretes não ficam presos no cooldown de 30m
	if TriggerEvalTimeout < 50*time.Second {
		t.Fatalf("TriggerEvalTimeout deveria ser >= 50s, obteve %v", TriggerEvalTimeout)
	}
	if !isScheduledReminderOrBrief(&domain.Trigger{ConditionType: domain.TriggerConditionType("reminder")}) {
		t.Fatalf("reminder deveria ser tratado como lembrete agendado")
	}
}
