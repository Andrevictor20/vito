package routines

import (
	"database/sql"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
	"github.com/andrevmp/vito/backend/internal/service"
)

// BotHandler é um alias retrocompatível para RoutineHandler.
type BotHandler = RoutineHandler

// NewBotHandler mantém compatibilidade com chamadores legados de NewRoutineHandler.
func NewBotHandler(
	db *sql.DB,
	botRepo *BotRepositorySQLite,
	cat *catalog.Catalog,
) *BotHandler {
	return NewRoutineHandler(db, botRepo, cat)
}

// BotRunner é um alias retrocompatível para RoutineRunner.
type BotRunner = RoutineRunner

// NewBotRunner mantém compatibilidade com chamadores legados de NewRoutineRunner.
func NewBotRunner(
	botRepo *BotRepositorySQLite,
	triggerRepo domain.TriggerRepository,
	convRepo *repository.ConversationStoreRepository,
	cat *catalog.Catalog,
	runtime BotADKRuntime,
	notifSvc PushDispatcher,
	attentionBudget *service.AttentionBudgetService,
) *BotRunner {
	return NewRoutineRunner(botRepo, triggerRepo, convRepo, cat, runtime, notifSvc, attentionBudget)
}

// TriggerWorker é um alias retrocompatível para RoutineWorker.
type TriggerWorker = RoutineWorker

// NewTriggerWorker mantém compatibilidade com chamadores legados de NewRoutineWorker.
func NewTriggerWorker(
	triggerRepo domain.TriggerRepository,
	notifSvc PushDispatcher,
	evaluator TriggerEvaluator,
	checkInterval ...time.Duration,
) *TriggerWorker {
	return NewRoutineWorker(triggerRepo, notifSvc, evaluator, checkInterval...)
}
