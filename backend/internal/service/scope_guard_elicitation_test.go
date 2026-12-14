package service

import (
	"context"
	"encoding/json"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// TestParameterScopeGuard_EvaluateAction valida regras dinâmicas por parâmetro.
func TestParameterScopeGuard_EvaluateAction(t *testing.T) {
	guard := NewMemoryScopeGuard()
	ctx := context.Background()

	// Envio marcado com always_ask exige aprovação mesmo em modo autonomous_write
	dec, _ := guard.EvaluateAction(ctx, &domain.ToolExecutionContext{
		UserID:        "u1",
		AutonomyLevel: "autonomous_write",
	}, "trello:create_card", true, json.RawMessage(`{"always_ask":true}`))
	if dec != domain.PolicyRequireApproval {
		t.Fatalf("esperava PolicyRequireApproval com always_ask=true, veio %s", dec)
	}

	// Telegram para terceiros (target_chat_id != owner_chat_id) exige aprovação
	dec2, _ := guard.EvaluateAction(ctx, &domain.ToolExecutionContext{
		UserID:        "u1",
		AutonomyLevel: "autonomous_write",
	}, "telegram_send", true, json.RawMessage(`{"owner_chat_id":"111","target_chat_id":"999"}`))
	if dec2 != domain.PolicyRequireApproval {
		t.Fatalf("esperava PolicyRequireApproval para terceiro no Telegram, veio %s", dec2)
	}

	// Telegram para o próprio owner_chat_id em modo autônomo/bot permitido retorna PolicyAllow
	dec3, _ := guard.EvaluateAction(ctx, &domain.ToolExecutionContext{
		UserID:        "u1",
		AutonomyLevel: "autonomous_write",
	}, "telegram_send", true, json.RawMessage(`{"owner_chat_id":"111","target_chat_id":"111"}`))
	if dec3 != domain.PolicyAllow {
		t.Fatalf("esperava PolicyAllow para owner_chat_id, veio %s", dec3)
	}
}

// TestAC00_6_MidToolElicitationPersistenceAndFastResume (AC-00.6) valida suspensão em SQLite com input_schema_json,
// sobrevivência a restart e retomada com inputs preenchidos em < 50ms.
func TestAC00_6_MidToolElicitationPersistenceAndFastResume(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "elicitation.db")
	db1, err := database.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db1.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u1', 'U1', 'u1@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`); err != nil {
		t.Fatal(err)
	}
	if _, err := db1.Exec(`INSERT INTO conversation_threads (id, user_id, channel, title, created_at, updated_at) VALUES ('t1', 'u1', 'app_mobile', 'Thread 1', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`); err != nil {
		t.Fatal(err)
	}

	gate1 := NewConfirmationGateService(db1)
	schemaJSON := `{"type":"object","required":["list_id"],"properties":{"list_id":{"type":"string","title":"Lista do Trello","enum":["list-todo","list-doing"]}}}`
	pending, err := gate1.CreatePending(context.Background(), &CreatePendingRequest{
		UserID:          "u1",
		ThreadID:        "t1",
		Channel:         "app_mobile",
		ToolsetName:     "connected_apps_hub",
		Operation:       "invoke_actions",
		ArgumentsJSON:   `{"action_id":"trello:create_card","params":{"name":"Comprar café"}}`,
		PreviewJSON:     `{"title":"Escolha a lista do Trello"}`,
		InputSchemaJSON: schemaJSON,
	})
	if err != nil {
		t.Fatalf("CreatePending falhou: %v", err)
	}
	if pending.InputSchemaJSON != schemaJSON {
		t.Fatalf("InputSchemaJSON não preservado no CreatePending")
	}
	_ = db1.Close()

	// Simula restart do servidor reabrindo o SQLite
	db2, err := database.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer db2.Close()
	gate2 := NewConfirmationGateService(db2)

	loaded, err := gate2.GetByID(context.Background(), pending.ID, "u1")
	if err != nil {
		t.Fatalf("GetByID após restart falhou: %v", err)
	}
	if loaded.InputSchemaJSON != schemaJSON {
		t.Fatalf("InputSchemaJSON perdido após restart: %q", loaded.InputSchemaJSON)
	}

	start := time.Now()
	resumed, err := gate2.ResumeWithInputs(context.Background(), pending.ID, "u1", map[string]any{
		"list_id": "list-todo",
	})
	elapsed := time.Since(start)
	if err != nil {
		t.Fatalf("ResumeWithInputs falhou: %v", err)
	}
	if elapsed >= 50*time.Millisecond {
		t.Fatalf("ResumeWithInputs excedeu fast-path de 50ms: %v", elapsed)
	}

	var merged map[string]any
	if err := json.Unmarshal([]byte(resumed.ArgumentsJSON), &merged); err != nil {
		t.Fatal(err)
	}
	if merged["list_id"] != "list-todo" {
		t.Fatalf("esperava list_id mesclado nos argumentos, veio %#v", merged)
	}
}
