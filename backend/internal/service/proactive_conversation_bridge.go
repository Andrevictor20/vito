package service

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/google/uuid"
)

// ProactiveConversationBridge conecta os workers proativos do Vito ao ConversationStore (AC-11 / MLY-18).
type ProactiveConversationBridge struct {
	repo *repository.ConversationStoreRepository
}

// NewProactiveConversationBridge cria a ponte proativa.
func NewProactiveConversationBridge(repo *repository.ConversationStoreRepository) *ProactiveConversationBridge {
	return &ProactiveConversationBridge{repo: repo}
}

// RecordProactiveNotification grava um alerta emitido por um worker no histórico da conversa do usuário.
func (b *ProactiveConversationBridge) RecordProactiveNotification(ctx context.Context, userID, channel, workerType, message string) error {
	if b.repo == nil {
		return nil
	}
	if channel == "" {
		channel = "app_mobile"
	}

	thread, err := b.repo.GetOrCreateThread(ctx, userID, channel, "")
	if err != nil {
		return err
	}

	turn := repository.ConversationTurn{
		ID:         uuid.New().String(),
		ThreadID:   thread.ID,
		UserID:     userID,
		Channel:    channel,
		Role:       "assistant",
		Origin:     "proactive_worker",
		WorkerType: workerType,
		Content:    message,
		ModelUsed:  "proactive_worker_engine",
		CreatedAt:  time.Now().UTC(),
	}

	return b.repo.CreateTurn(ctx, &turn)
}

// RecordRoutineNotification grava um alerta disparado por uma rotina diretamente na thread dedicada (channel='bot').
func (b *ProactiveConversationBridge) RecordRoutineNotification(ctx context.Context, userID, triggerID, message string) error {
	if b == nil || b.repo == nil {
		return nil
	}
	uid := strings.TrimSpace(userID)
	rid := strings.TrimSpace(triggerID)
	msg := strings.TrimSpace(message)
	if uid == "" || rid == "" || msg == "" {
		return nil
	}

	thread, err := b.repo.GetOrCreateThread(ctx, uid, "bot", "bot_"+rid)
	if err != nil {
		return err
	}

	turn := repository.ConversationTurn{
		ID:         uuid.New().String(),
		ThreadID:   thread.ID,
		UserID:     uid,
		Channel:    "bot",
		Role:       "assistant",
		Origin:     "proactive_worker",
		WorkerType: "routine_trigger",
		Content:    msg,
		ModelUsed:  "routine_worker_engine",
		CreatedAt:  time.Now().UTC(),
	}

	return b.repo.CreateTurn(ctx, &turn)
}

// GetRecentProactiveContext carrega nudges proativos recentes da thread para continuidade no turno seguinte (MLY-18).
func (b *ProactiveConversationBridge) GetRecentProactiveContext(ctx context.Context, userID, threadID string, within time.Duration) string {
	if b == nil || b.repo == nil || strings.TrimSpace(userID) == "" {
		return ""
	}
	if within <= 0 {
		within = 6 * time.Hour
	}

	targetThread := strings.TrimSpace(threadID)
	if targetThread == "" {
		if th, err := b.repo.GetOrCreateThread(ctx, userID, "app_mobile", ""); err == nil && th != nil {
			targetThread = th.ID
		}
	}
	if targetThread == "" {
		return ""
	}

	turns, err := b.repo.GetRecentTurns(ctx, targetThread, 12)
	if err != nil || len(turns) == 0 {
		return ""
	}

	cutoff := time.Now().UTC().Add(-within)
	var lines []string
	for _, t := range turns {
		if t == nil || t.Origin != "proactive_worker" {
			continue
		}
		if !t.CreatedAt.IsZero() && t.CreatedAt.Before(cutoff) {
			continue
		}
		msg := strings.TrimSpace(t.Content)
		if msg == "" {
			continue
		}
		worker := strings.TrimSpace(t.WorkerType)
		if worker == "" {
			worker = "proactive_worker"
		}
		lines = append(lines, fmt.Sprintf("- [%s | %s] %s", worker, t.CreatedAt.Local().Format("15:04"), msg))
	}
	if len(lines) == 0 {
		return ""
	}
	return "### CONTEXTO DE NOTIFICAÇÃO PROATIVA RECENTE (NUDGE)\nO usuário pode estar respondendo diretamente ao(s) alerta(s) proativo(s) abaixo:\n" + strings.Join(lines, "\n")
}
