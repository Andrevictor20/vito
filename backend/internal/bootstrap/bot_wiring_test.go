package bootstrap

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/config"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	bots "github.com/andrevmp/vito/backend/internal/routines"
)

func TestSetupBotSubsystem_Wiring(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "bot_wiring.db"))
	if err != nil {
		t.Fatalf("database.Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	cfg := &config.Config{
		JWTSecret:         "test-jwt-secret-0123456789",
		DataEncryptionKey: "0123456789abcdef0123456789abcdef",
	}
	userRepo := repository.NewUserRepository(db)
	aiSettingsRepo := repository.NewAISettingsRepository(db)
	triggerRepo := bots.NewTriggerRepository(db)
	memoryRepo := repository.NewMemoryRepository(db)

	agentSys := setupAgentSubsystem(cfg, db, nil, nil, nil, nil, userRepo, aiSettingsRepo, nil, nil, memoryRepo)
	t.Cleanup(func() {
		agentSys.TraceRecorder.Close()
		agentSys.ConsolidationWorker.Stop()
	})

	botH, botR := setupBotSubsystem(db, triggerRepo, nil, nil, agentSys)
	if botH == nil || botR == nil {
		t.Fatal("esperava BotHandler e BotRunner não-nulos do setupBotSubsystem")
	}

	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-bw', 'BW', 'bw@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)
	before := checkConnectedBotApps(context.Background(), agentSys.VaultSvc, "u-bw")
	if before["trello"] || before["outlook"] {
		t.Fatalf("esperava trello e outlook desconectados inicialmente: %#v", before)
	}
	_, err = agentSys.VaultSvc.SaveSecretAccount(context.Background(), "u-bw", vault.SaveSecretAccountInput{
		ProviderKey: "trello",
		Secrets:     map[string]string{"api_key": "k", "api_token": "t"},
	})
	if err != nil {
		t.Fatal(err)
	}
	after := checkConnectedBotApps(context.Background(), agentSys.VaultSvc, "u-bw")
	if !after["trello"] || after["outlook"] {
		t.Fatalf("esperava trello conectado e outlook desconectado: %#v", after)
	}
}
