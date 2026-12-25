package routines

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func resolveTargetBotID(paramBotID, paramTriggerID string, execCtx *domain.ToolExecutionContext) string {
	for _, candidate := range []string{paramBotID, paramTriggerID} {
		if v := strings.TrimSpace(candidate); v != "" {
			return v
		}
	}
	if execCtx != nil {
		return strings.TrimSpace(execCtx.BotID)
	}
	return ""
}

func (t *BotTriggerToolset) executeSaveRoutineMemory(
	ctx context.Context,
	execCtx *domain.ToolExecutionContext,
	botID string,
	rawParams json.RawMessage,
) (*domain.ToolExecutionResult, error) {
	if t.botRepo == nil {
		return &domain.ToolExecutionResult{
			Status:        "ERROR",
			SummaryForLLM: "Repositório de rotinas não configurado para salvar memória.",
		}, nil
	}
	var params struct {
		Content string `json:"content"`
		Memory  string `json:"memory"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}
	content := strings.TrimSpace(params.Content)
	if content == "" {
		content = strings.TrimSpace(params.Memory)
	}
	if content == "" || botID == "" || execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
		return &domain.ToolExecutionResult{
			Status:        "ERROR",
			SummaryForLLM: "Informe a rotina (bot_id) e o conteúdo da preferência a salvar.",
		}, nil
	}

	if _, err := t.botRepo.GetByID(ctx, botID, execCtx.UserID); err != nil {
		return nil, err
	}
	mem := &domain.BotMemory{
		BotID:    botID,
		UserID:   execCtx.UserID,
		Content:  content,
		Source:   "chat",
		IsActive: true,
	}
	if err := t.botRepo.AddMemory(ctx, mem); err != nil {
		return nil, err
	}
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		SummaryForLLM: fmt.Sprintf("Preferência salva na memória da rotina: %q.", content),
		Data:          mem,
		Cards: []domain.ChatCard{{
			ID:          mem.ID,
			Type:        "bot",
			Title:       "Memória da rotina salva",
			Subtitle:    content,
			ActionLabel: "Ver rotinas",
		}},
	}, nil
}

func (t *BotTriggerToolset) executeUpdateRoutine(
	ctx context.Context,
	execCtx *domain.ToolExecutionContext,
	botID string,
	rawParams json.RawMessage,
) (*domain.ToolExecutionResult, error) {
	if t.botRepo == nil || botID == "" || execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
		return &domain.ToolExecutionResult{
			Status:        "ERROR",
			SummaryForLLM: "Rotina não identificada para atualização.",
		}, nil
	}
	var params struct {
		Title     string `json:"title"`
		Goal      string `json:"goal"`
		Frequency string `json:"frequency"`
		Schedule  string `json:"schedule"`
		Status    string `json:"status"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	bot, err := t.botRepo.GetByID(ctx, botID, execCtx.UserID)
	if err != nil {
		return nil, err
	}
	if v := strings.TrimSpace(params.Title); v != "" {
		bot.Title = v
	}
	if v := strings.TrimSpace(params.Goal); v != "" {
		bot.Goal = v
		bot.Query = v
	}
	if v := strings.TrimSpace(params.Frequency); v != "" {
		bot.Frequency = domain.TriggerFrequency(v)
	}
	if v := strings.TrimSpace(params.Schedule); v != "" {
		bot.ScheduledTime = v
	}
	if v := strings.ToLower(strings.TrimSpace(params.Status)); v == "paused" || v == "active" {
		bot.Status = domain.TriggerStatus(v)
	}

	if err := t.botRepo.Update(ctx, bot); err != nil {
		return nil, err
	}
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		SummaryForLLM: fmt.Sprintf("Rotina '%s' atualizada (status: %s, frequência: %s).", bot.Title, bot.Status, bot.Frequency),
		Data:          bot,
		Cards: []domain.ChatCard{{
			ID:          bot.ID,
			Type:        "bot",
			Title:       bot.Title,
			Subtitle:    fmt.Sprintf("Rotina atualizada · %s", bot.Status),
			ActionLabel: "Ver rotinas",
		}},
	}, nil
}
