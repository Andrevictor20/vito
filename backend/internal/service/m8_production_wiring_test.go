package service_test

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
)

func TestEtapa3_ContextEnricherIncludesLearnedHITLPreferences(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(filepath.Join(t.TempDir(), "etapa3_enricher.db"))
	if err != nil {
		t.Fatalf("falha ao abrir sqlite: %v", err)
	}
	defer db.Close()

	userID := "u-etapa3"
	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: userID, Name: "Tester", Email: "etapa3@vito.ai", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	memRepo := repository.NewMemoryRepository(db)
	fbSvc := service.NewImplicitFeedbackService(memRepo)
	fbSvc.RecordHITLRejection(ctx, userID, "calendar_manager", "create_event", "não agendar antes das 10h", nil)

	enricher := service.NewAssistantContextEnricher(nil, nil, nil, nil, nil, nil, nil)
	enricher.SetImplicitFeedbackService(fbSvc)

	lvl1 := enricher.BuildLevel1Context(ctx, userID, "oi", time.Now())
	if !strings.Contains(lvl1, "Preferências Aprendidas (HITL)") || !strings.Contains(lvl1, "antes das 10h") {
		t.Fatalf("esperava seção de Preferências Aprendidas no Nível 1, obteve:\n%s", lvl1)
	}
}
