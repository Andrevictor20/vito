package ai_test

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestRingBufferTraceRecorder_RecordFeedbackPersistsAndSkipsServerQuota(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(filepath.Join(t.TempDir(), "trace_feedback.db"))
	if err != nil {
		t.Fatalf("falha ao abrir sqlite: %v", err)
	}
	defer db.Close()

	rec := ai.NewRingBufferTraceRecorder(db, 10, time.Hour)
	defer func() { _ = rec.Close() }()

	rec.RecordFeedback(
		"user-fb-1",
		"thread-fb-1",
		"turn-fb-1",
		"app_mobile",
		"gemini",
		"gemini-3.5-flash-lite",
		"DISLIKE",
		"token vazado AIzaSyDummySecretKey12345678901234567890",
	)
	rec.RecordFeedback("user-fb-1", "thread-fb-1", "turn-fb-2", "", "", "", "invalid", "ignorar")

	turns, tokIn, tokOut := rec.ServerQuotaStats()
	if turns != 0 || tokIn != 0 || tokOut != 0 {
		t.Fatalf("feedback não deve incrementar cota do servidor; obteve turns=%d in=%d out=%d", turns, tokIn, tokOut)
	}

	if err := rec.FlushNow(ctx); err != nil {
		t.Fatalf("falha no FlushNow: %v", err)
	}

	var count int
	if err := db.QueryRow(`SELECT COUNT(*) FROM ai_traces WHERE task_type = 'feedback'`).Scan(&count); err != nil {
		t.Fatalf("erro ao consultar ai_traces: %v", err)
	}
	if count != 1 {
		t.Fatalf("esperava exatamente 1 trace de feedback válido, obteve %d", count)
	}

	var threadID, turnID, op, modelName, reason, credSource string
	err = db.QueryRow(`
		SELECT thread_id, turn_id, operation_called, model_name, fallback_reason, credential_source
		FROM ai_traces
		WHERE task_type = 'feedback'
		LIMIT 1
	`).Scan(&threadID, &turnID, &op, &modelName, &reason, &credSource)
	if err != nil {
		t.Fatalf("erro ao ler linha de feedback: %v", err)
	}

	if threadID != "thread-fb-1" || turnID != "turn-fb-1" {
		t.Errorf("thread/turn incorretos: thread=%q turn=%q", threadID, turnID)
	}
	if op != "feedback_dislike" {
		t.Errorf("esperava operation_called='feedback_dislike', obteve %q", op)
	}
	if modelName != "gemini-3.5-flash-lite" || credSource != "feedback" {
		t.Errorf("modelName=%q credSource=%q inválidos", modelName, credSource)
	}
	if reason == "" || reason == "token vazado AIzaSyDummySecretKey12345678901234567890" {
		t.Errorf("esperava sanitização de segredo em fallback_reason, obteve %q", reason)
	}
}
