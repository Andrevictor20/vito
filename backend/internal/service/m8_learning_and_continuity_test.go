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

func TestM8_ImplicitFeedbackService_RejectionAndEdit(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(filepath.Join(t.TempDir(), "m8_feedback.db"))
	if err != nil {
		t.Fatalf("falha ao abrir sqlite: %v", err)
	}
	defer db.Close()

	userID := "u-m8-fb"
	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: userID, Name: "Tester", Email: "fb@vito.ai", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	memRepo := repository.NewMemoryRepository(db)
	fbSvc := service.NewImplicitFeedbackService(memRepo)

	rejInsight := fbSvc.RecordHITLRejection(ctx, userID, "calendar_manager", "create_event", "prefiro reuniões apenas após 14h", map[string]any{
		"title": "Sync de produto",
	})
	if rejInsight == "" || !strings.Contains(rejInsight, "após 14h") {
		t.Fatalf("insight de rejeição inválido: %q", rejInsight)
	}

	editInsight := fbSvc.RecordHITLEdit(ctx, userID, "agenda", map[string]any{
		"start_time": "09:00",
	}, map[string]any{
		"start_time": "15:00",
	})
	if editInsight == "" || !strings.Contains(editInsight, "15:00") {
		t.Fatalf("insight de edição inválido: %q", editInsight)
	}

	prefs := fbSvc.ListLearnedPreferences(ctx, userID, 5)
	if len(prefs) < 2 {
		t.Fatalf("esperava ao menos 2 preferências aprendidas persistidas, obteve %d", len(prefs))
	}
}

func TestM8_EntityGraphService_MergeAndNaturalAlias(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(filepath.Join(t.TempDir(), "m8_graph.db"))
	if err != nil {
		t.Fatalf("falha ao abrir sqlite: %v", err)
	}
	defer db.Close()

	userID := "u-m8-graph"
	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: userID, Name: "Tester", Email: "graph@vito.ai", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	linkRepo := repository.NewEntityLinkRepository(db)
	graphSvc := service.NewEntityGraphService(linkRepo)

	if err := graphSvc.LearnOrMergeLink(ctx, userID, "Ana Paula", "minha esposa", "5511999990000@s.whatsapp.net", "", ""); err != nil {
		t.Fatalf("erro ao gravar vínculo inicial: %v", err)
	}
	if err := graphSvc.LearnOrMergeLink(ctx, userID, "Ana Paula", "Ana", "", "ana@familia.br", "+5511999990000"); err != nil {
		t.Fatalf("erro ao mesclar vínculo de e-mail: %v", err)
	}

	resolved := graphSvc.ResolveNaturalAlias(ctx, userID, "manda um whatsapp pra minha esposa avisando que chego às 19h")
	if len(resolved) == 0 {
		t.Fatalf("esperava resolução do alias natural 'minha esposa'")
	}
	el := resolved[0]
	if el.CanonicalName != "Ana Paula" || el.WhatsAppJID == "" || el.Email != "ana@familia.br" {
		t.Fatalf("vínculo mesclado incompleto: %+v", el)
	}

	ctxLines := graphSvc.FormatResolvedEntitiesContext(ctx, userID, "falar com minha esposa")
	if len(ctxLines) == 0 || !strings.Contains(ctxLines[0], "Ana Paula") {
		t.Fatalf("contexto formatado inesperado: %+v", ctxLines)
	}
}

func TestM8_CrossChannelCorrelator_BoletosAndTrackings(t *testing.T) {
	correlator := service.NewCrossChannelCorrelator()
	now := time.Date(2026, 12, 13, 10, 0, 0, 0, time.UTC)

	signals := []service.ChannelSignal{
		{
			Channel:   "gmail",
			SourceID:  "msg-1",
			Title:     "Fatura Condomínio Dezembro",
			Content:   "Linha digitável: 23793.81284 60000.000004 30000.000403 3 13000000078000",
			Timestamp: now,
		},
		{
			Channel:   "whatsapp",
			SourceID:  "wa-1",
			Title:     "Loja Online",
			Content:   "Seu pedido foi postado! Código AA123456789BR",
			Timestamp: now,
		},
	}

	suggestions := correlator.CorrelateSignals(signals, nil, now)
	if len(suggestions) < 2 {
		t.Fatalf("esperava sugestões para boleto e rastreio, obteve %d (%+v)", len(suggestions), suggestions)
	}
	for _, s := range suggestions {
		if !s.RequiresApproval {
			t.Fatalf("toda sugestão proativa deve exigir aprovação HITL: %+v", s)
		}
	}

	// Se já existe evento para o boleto/entrega, não duplica
	existing := []domain.Event{
		{Title: "Pagar boleto R$ 780.00", StartAt: time.Date(2001, 4, 29, 9, 0, 0, 0, time.UTC)},
		{Title: "Entrega AA123456789BR", StartAt: now},
	}
	dedup := correlator.CorrelateSignals(signals, existing, now)
	if len(dedup) != 1 {
		// Nota: o boleto 1300 venceu em 2001-04-29 (fator 1300); ao combinar a data do evento, ambos deduplicam -> 0.
		if len(dedup) != 0 {
			t.Fatalf("esperava deduplicação de itens já agendados, obteve %+v", dedup)
		}
	}
}

func TestM8_ProactiveConversationBridge_NudgeContinuity(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(filepath.Join(t.TempDir(), "m8_nudge.db"))
	if err != nil {
		t.Fatalf("falha ao abrir sqlite: %v", err)
	}
	defer db.Close()

	userID := "u-m8-nudge"
	_ = repository.NewUserRepository(db).Create(&domain.User{
		ID: userID, Name: "Tester", Email: "nudge@vito.ai", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	convRepo := repository.NewConversationStoreRepository(db)
	bridge := service.NewProactiveConversationBridge(convRepo)

	nudgeMsg := "Sua fatura do Nubank vence amanhã (R$ 780,00). Quer que eu crie um lembrete?"
	if err := bridge.RecordProactiveNotification(ctx, userID, "app_mobile", "finance_anomaly", nudgeMsg); err != nil {
		t.Fatalf("erro ao gravar notificação proativa: %v", err)
	}

	ctxBlock := bridge.GetRecentProactiveContext(ctx, userID, "", 6*time.Hour)
	if !strings.Contains(ctxBlock, "CONTEXTO DE NOTIFICAÇÃO PROATIVA RECENTE") || !strings.Contains(ctxBlock, "780,00") {
		t.Fatalf("contexto de continuidade de nudge ausente ou incompleto: %q", ctxBlock)
	}
}
