package routines

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
)

type stubRoutineLogLister struct {
	logs []domain.TriggerLog
}

func (s *stubRoutineLogLister) ListTriggerLogs(triggerID, userID string) ([]domain.TriggerLog, error) {
	return s.logs, nil
}

func TestRoutineContextBuilder_LoadsFullRoutineAndEnforcesUserScope(t *testing.T) {
	repo, userID := setupBotTestDB(t)
	cat, _ := catalog.LoadDefaultCatalog()
	ctx := context.Background()

	bot := &domain.Bot{
		ID:                "rotina-voos-1",
		UserID:            userID,
		Title:             "Monitor de Voos SP-LIS",
		Goal:              "Acompanhar queda de preço abaixo de R$ 3.400 para Lisboa.",
		Category:          "Interesses",
		Status:            domain.TriggerStatusActive,
		Frequency:         domain.FrequencyHourly,
		ScheduledTime:     "08:00",
		QuietOnlyOnChange: true,
		ModelPref:         "gemini-2.5-pro",
		Rules:             []string{"Somente voos diretos ou 1 conexão curta"},
		Actions: []domain.BotAction{
			{ActionKey: "search", Policy: domain.ActionPolicyAuto},
			{ActionKey: "notify", Policy: domain.ActionPolicyAuto},
		},
	}
	if err := repo.Create(ctx, bot); err != nil {
		t.Fatalf("Create bot: %v", err)
	}
	if err := repo.AddMemory(ctx, &domain.BotMemory{
		BotID:    bot.ID,
		UserID:   userID,
		Content:  "Evitar embarques antes das 7h da manhã",
		Source:   "chat",
		IsActive: true,
	}); err != nil {
		t.Fatalf("AddMemory: %v", err)
	}

	builder := NewRoutineContextBuilder(repo, &stubRoutineLogLister{
		logs: []domain.TriggerLog{{
			ID:          "log-1",
			TriggerID:   bot.ID,
			TriggeredAt: time.Date(2026, 12, 6, 9, 30, 0, 0, time.UTC),
			Message:     "Menor tarifa encontrada: R$ 3.650",
		}},
	}, cat)

	text, err := builder.BuildRoutineChatContext(ctx, userID, bot.ID)
	if err != nil {
		t.Fatalf("BuildRoutineChatContext: %v", err)
	}
	for _, want := range []string{
		"### CONTEXTO DA ROTINA SELECIONADA",
		"Monitor de Voos SP-LIS",
		"Acompanhar queda de preço abaixo de R$ 3.400 para Lisboa.",
		"Evitar embarques antes das 7h da manhã",
		"Somente voos diretos ou 1 conexão curta",
		"Menor tarifa encontrada: R$ 3.650",
		"bot_save_routine_memory",
		"bot_update_routine",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("contexto esperado conter %q, obtido:\n%s", want, text)
		}
	}

	// Isolamento por usuário: outro user não carrega a rotina
	otherText, _ := builder.BuildRoutineChatContext(ctx, "outro-usuario", bot.ID)
	if strings.TrimSpace(otherText) != "" {
		t.Fatalf("esperava contexto vazio para outro usuário, obtido %q", otherText)
	}

	// Toolset save_routine_memory e update_routine com fallback de BotID do contexto
	ts := NewBotTriggerToolset()
	ts.SetBotRepository(repo, cat)
	execCtx := &domain.ToolExecutionContext{UserID: userID, BotID: bot.ID}

	if _, err := ts.Execute(ctx, execCtx, "save_routine_memory", json.RawMessage(`{"content":"Preferir companhia LATAM"}`)); err != nil {
		t.Fatalf("save_routine_memory: %v", err)
	}
	if _, err := ts.Execute(ctx, execCtx, "update_routine", json.RawMessage(`{"goal":"Acompanhar voos abaixo de R$ 3.100","status":"paused"}`)); err != nil {
		t.Fatalf("update_routine: %v", err)
	}

	reloaded, err := repo.GetByID(ctx, bot.ID, userID)
	if err != nil {
		t.Fatalf("GetByID: %v", err)
	}
	if reloaded.Goal != "Acompanhar voos abaixo de R$ 3.100" || reloaded.Status != domain.TriggerStatusPaused {
		t.Fatalf("rotina não foi atualizada corretamente: goal=%q status=%q", reloaded.Goal, reloaded.Status)
	}
	if len(reloaded.Memories) < 2 {
		t.Fatalf("esperava >= 2 memórias salvas, obtido %d", len(reloaded.Memories))
	}

	// Segurança: delete_bot nunca herda execCtx.BotID sem parâmetro explícito
	delRes, err := ts.Execute(ctx, execCtx, "delete_bot", json.RawMessage(`{}`))
	if err != nil {
		t.Fatalf("delete_bot sem ID não deveria dar panic/erro fatal de lookup: %v", err)
	}
	if delRes == nil || delRes.Status != "ERROR" {
		t.Fatalf("esperava Status=ERROR ao omitir bot_id em delete_bot, obtido: %#v", delRes)
	}
	if stillThere, err := repo.GetByID(ctx, bot.ID, userID); err != nil || stillThere == nil {
		t.Fatalf("rotina não deveria ter sido excluída pelo fallback de execCtx.BotID")
	}
}
