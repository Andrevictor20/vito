package routines

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
	"github.com/google/uuid"
)

// TriggerServiceContract define o contrato mínimo para gerenciar bots/gatilhos proativos.
type TriggerServiceContract interface {
	ListTriggers(userID string) ([]*domain.Trigger, error)
	CreateTrigger(t *domain.Trigger) error
	DeleteTrigger(id, userID string) error
}

// BotTriggerToolset implementa o toolset do sub-agente vito_bots_architect (substitui RadarTriggerToolset).
type BotTriggerToolset struct {
	svc           TriggerServiceContract
	botRepo       *BotRepositorySQLite
	routines2Repo *Routines2Repo
	cat           *catalog.Catalog
}

// SetBotRepository conecta o repositório v2 de bots e o catálogo para persistir bot_actions e bot_skills na criação via chat.
func (t *BotTriggerToolset) SetBotRepository(repo *BotRepositorySQLite, cat *catalog.Catalog) {
	t.botRepo = repo
	t.cat = cat
}

// SetRoutines2Repo conecta o repositório unificado `routines` para sincronizar criações estruturadas do chat.
func (t *BotTriggerToolset) SetRoutines2Repo(repo *Routines2Repo) {
	t.routines2Repo = repo
}

// NewBotTriggerToolset cria o toolset de gerenciamento de Bots para o vito_bots_architect.
func NewBotTriggerToolset(svc ...TriggerServiceContract) *BotTriggerToolset {
	if len(svc) > 0 && svc[0] != nil {
		return &BotTriggerToolset{svc: svc[0]}
	}
	return &BotTriggerToolset{}
}

// NewBotTriggerToolsetFromService constrói o BotTriggerToolset diretamente a partir de *TriggerService.
func NewBotTriggerToolsetFromService(svc *TriggerService) *BotTriggerToolset {
	if svc == nil {
		return NewBotTriggerToolset()
	}
	return NewBotTriggerToolset(&triggerServiceAdapter{svc: svc})
}

type triggerServiceAdapter struct {
	svc *TriggerService
}

func (a *triggerServiceAdapter) ListTriggers(userID string) ([]*domain.Trigger, error) {
	list, err := a.svc.ListTriggers(userID, "", "")
	if err != nil {
		return nil, err
	}
	res := make([]*domain.Trigger, 0, len(list))
	for i := range list {
		tr := list[i]
		res = append(res, &tr)
	}
	return res, nil
}

func (a *triggerServiceAdapter) CreateTrigger(t *domain.Trigger) error {
	input := domain.CreateTriggerInput{
		Title:         t.Title,
		Category:      "",
		Query:         t.UserIntent,
		ConditionType: domain.ConditionChangeDetected,
		TargetValue:   "alert",
		Frequency:     domain.FrequencyDailyMorning,
	}
	created, err := a.svc.CreateTrigger(t.UserID, input)
	if err != nil {
		return err
	}
	if created != nil {
		*t = *created
	}
	return nil
}

func (a *triggerServiceAdapter) DeleteTrigger(id, userID string) error {
	return a.svc.DeleteTrigger(id, userID)
}

func (t *BotTriggerToolset) Name() domain.ToolsetName {
	return domain.ToolsetBots
}

func (t *BotTriggerToolset) Description() string {
	return "Gerencia bots proativos e automações agendadas para acompanhar preços, notícias, e-mails, viagens e rotina."
}

func (t *BotTriggerToolset) IsWriteOperation(op string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	preview := make(map[string]any)
	_ = json.Unmarshal(rawParams, &preview)
	switch op {
	case "create_bot", "create_trigger", "update_routine":
		return true, false, preview
	case "delete_bot", "delete_trigger":
		return true, true, preview
	default:
		return false, false, preview
	}
}

func (t *BotTriggerToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, op string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var params struct {
		Title            string   `json:"title"`
		Goal             string   `json:"goal"`
		UserIntent       string   `json:"user_intent"`
		BotID            string   `json:"bot_id"`
		TriggerID        string   `json:"trigger_id"`
		TemplateKey      string   `json:"template_key"`
		SuggestedSkill   string   `json:"suggested_skill"`
		Actions          []string `json:"actions"`
		Archetype        string   `json:"archetype"`
		ScheduleMode     string   `json:"schedule_mode"`
		ScheduledTime    string   `json:"scheduled_time"`
		IntervalMinutes  int      `json:"interval_minutes"`
		CronExpr         string   `json:"cron_expr"`
		EventSource      string   `json:"event_source"`
		ActiveHoursStart string   `json:"active_hours_start"`
		ActiveHoursEnd   string   `json:"active_hours_end"`
		ActiveDays       string   `json:"active_days"`
		ConditionType    string   `json:"condition_type"`
		TargetValue      string   `json:"target_value"`
		TargetURL        string   `json:"target_url"`
		BoundToolkits    []string `json:"bound_toolkits"`
		DeliveryChannel  string   `json:"delivery_channel"`
		OnlyOnChange     *bool    `json:"only_on_change"`
		HabitTarget      int      `json:"habit_target"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	if op == "propose_bot" {
		title := strings.TrimSpace(params.Title)
		if title == "" {
			title = "Nova rotina"
		}
		goal := strings.TrimSpace(params.Goal)
		if goal == "" {
			goal = strings.TrimSpace(params.UserIntent)
		}
		subtitle := goal
		if params.SuggestedSkill != "" {
			subtitle = fmt.Sprintf("%s · Habilidade sugerida: %s", goal, params.SuggestedSkill)
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Proposta de rotina '%s' preparada para confirmação do usuário.", title),
			Data: map[string]any{
				"title":           title,
				"goal":            goal,
				"template_key":    params.TemplateKey,
				"suggested_skill": params.SuggestedSkill,
				"actions":         params.Actions,
			},
			Cards: []domain.ChatCard{{
				ID:          uuid.New().String(),
				Type:        "bot_proposal",
				Title:       title,
				Subtitle:    subtitle,
				ActionLabel: "Criar",
				ActionValue: params.TemplateKey,
				Confirm:     true,
				Dismiss:     true,
			}},
		}, nil
	}

	if t.svc == nil && t.botRepo == nil {
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: "Serviço de rotinas não configurado.",
		}, nil
	}

	explicitID := strings.TrimSpace(params.BotID)
	if explicitID == "" {
		explicitID = strings.TrimSpace(params.TriggerID)
	}
	routineTargetID := resolveTargetBotID(params.BotID, params.TriggerID, execCtx)

	switch op {
	case "save_routine_memory":
		return t.executeSaveRoutineMemory(ctx, execCtx, routineTargetID, rawParams)

	case "update_routine":
		return t.executeUpdateRoutine(ctx, execCtx, routineTargetID, rawParams)
	case "create_bot", "create_trigger":
		title := strings.TrimSpace(params.Title)
		if title == "" {
			title = "Nova rotina"
		}
		intent := strings.TrimSpace(params.Goal)
		if intent == "" {
			intent = strings.TrimSpace(params.UserIntent)
		}
		if intent == "" {
			intent = title
		}
		if t.botRepo != nil {
			spec := BotCreateSpec{
				Title:            title,
				Intent:           intent,
				TemplateKey:      params.TemplateKey,
				SuggestedSkill:   params.SuggestedSkill,
				ActionKeys:       params.Actions,
				Archetype:        params.Archetype,
				ScheduleMode:     params.ScheduleMode,
				ScheduledTime:    params.ScheduledTime,
				IntervalMinutes:  params.IntervalMinutes,
				CronExpr:         params.CronExpr,
				EventSource:      params.EventSource,
				ActiveHoursStart: params.ActiveHoursStart,
				ActiveHoursEnd:   params.ActiveHoursEnd,
				ActiveDays:       params.ActiveDays,
				ConditionType:    params.ConditionType,
				TargetValue:      params.TargetValue,
				TargetURL:        params.TargetURL,
				BoundToolkits:    params.BoundToolkits,
				DeliveryChannel:  params.DeliveryChannel,
				OnlyOnChange:     params.OnlyOnChange,
				HabitTarget:      params.HabitTarget,
			}
			bot := t.buildBotForCreationStructured(execCtx.UserID, spec)
			if err := t.botRepo.Create(ctx, bot); err != nil {
				return nil, err
			}
			t.syncUnifiedRoutineFromBot(ctx, bot, spec)
			tr := triggerFromBot(bot)
			return &domain.ToolExecutionResult{
				Status:        "COMPLETED",
				Data:          tr,
				SummaryForLLM: fmt.Sprintf("Rotina '%s' criada com sucesso.", bot.Title),
				Cards: []domain.ChatCard{{
					ID:          bot.ID,
					Type:        "bot",
					Title:       bot.Title,
					Subtitle:    "Rotina ativa",
					ActionLabel: "Ver rotina",
				}},
			}, nil
		}
		tr := &domain.Trigger{
			ID:         uuid.New().String(),
			UserID:     execCtx.UserID,
			Title:      title,
			UserIntent: intent,
			Status:     domain.TriggerStatusActive,
			Frequency:  domain.FrequencyDailyMorning,
		}
		if err := t.svc.CreateTrigger(tr); err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          tr,
			SummaryForLLM: fmt.Sprintf("Rotina '%s' criada com sucesso.", tr.Title),
			Cards: []domain.ChatCard{{
				ID:          tr.ID,
				Type:        "bot",
				Title:       tr.Title,
				Subtitle:    "Rotina ativa",
				ActionLabel: "Ver rotina",
			}},
		}, nil

	case "delete_bot", "delete_trigger":
		if explicitID == "" {
			return &domain.ToolExecutionResult{
				Status:        "ERROR",
				SummaryForLLM: "Informe explicitamente o bot_id para remover uma rotina.",
			}, nil
		}
		if t.svc != nil {
			if err := t.svc.DeleteTrigger(explicitID, execCtx.UserID); err != nil {
				return nil, err
			}
		} else if err := t.botRepo.Delete(ctx, explicitID, execCtx.UserID); err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Bot %s removido com sucesso.", explicitID),
		}, nil

	default: // "list_bots", "list_triggers"
		var list []*domain.Trigger
		if t.svc != nil {
			var err error
			list, err = t.svc.ListTriggers(execCtx.UserID)
			if err != nil {
				return nil, err
			}
		} else {
			botsList, err := t.botRepo.ListByUser(ctx, execCtx.UserID)
			if err != nil {
				return nil, err
			}
			for i := range botsList {
				list = append(list, triggerFromBot(&botsList[i]))
			}
		}
		if len(list) == 0 {
			return &domain.ToolExecutionResult{
				Status:        "COMPLETED",
				SummaryForLLM: "O usuário não possui nenhum bot ativo no momento.",
			}, nil
		}
		var sb strings.Builder
		var userSb strings.Builder
		sb.WriteString(fmt.Sprintf("O usuário possui %d bots ativos:\n", len(list)))
		userSb.WriteString(fmt.Sprintf("**Assistentes ativos (%d)**\n", len(list)))
		var cards []domain.ChatCard
		for _, tr := range list {
			sb.WriteString(fmt.Sprintf("- [ID: %s] %s (Status: %s)\n", tr.ID, tr.Title, tr.Status))
			statusPT := "Ativo"
			if strings.EqualFold(string(tr.Status), "PAUSED") {
				statusPT = "Pausado"
			}
			userSb.WriteString(fmt.Sprintf("- **%s** (%s)\n", tr.Title, statusPT))
			cards = append(cards, domain.ChatCard{
				ID:          tr.ID,
				Type:        "bot",
				Title:       tr.Title,
				Subtitle:    string(tr.Status),
				ActionLabel: "Ver Bot",
			})
		}
		return &domain.ToolExecutionResult{
			Status:         "COMPLETED",
			SummaryForLLM:  sb.String(),
			SummaryForUser: strings.TrimSpace(userSb.String()),
			Cards:          cards,
		}, nil
	}
}
