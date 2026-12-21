package bots

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/bots/catalog"
	"github.com/andrevmp/vito/backend/internal/domain"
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
	svc     TriggerServiceContract
	botRepo *BotRepositorySQLite
	cat     *catalog.Catalog
}

// SetBotRepository conecta o repositório v2 de bots e o catálogo para persistir bot_actions e bot_skills na criação via chat.
func (t *BotTriggerToolset) SetBotRepository(repo *BotRepositorySQLite, cat *catalog.Catalog) {
	t.botRepo = repo
	t.cat = cat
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
		Title          string   `json:"title"`
		Goal           string   `json:"goal"`
		UserIntent     string   `json:"user_intent"`
		BotID          string   `json:"bot_id"`
		TriggerID      string   `json:"trigger_id"`
		TemplateKey    string   `json:"template_key"`
		SuggestedSkill string   `json:"suggested_skill"`
		Actions        []string `json:"actions"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	if op == "propose_bot" {
		title := strings.TrimSpace(params.Title)
		if title == "" {
			title = "Novo Bot"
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
			SummaryForLLM: fmt.Sprintf("Proposta de bot '%s' preparada para confirmação do usuário.", title),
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
			SummaryForLLM: "Serviço de bots não configurado.",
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
			title = "Novo Bot"
		}
		intent := strings.TrimSpace(params.Goal)
		if intent == "" {
			intent = strings.TrimSpace(params.UserIntent)
		}
		if intent == "" {
			intent = title
		}
		if t.botRepo != nil {
			bot := t.buildBotForCreation(execCtx.UserID, title, intent, params.TemplateKey, params.SuggestedSkill, params.Actions)
			if err := t.botRepo.Create(ctx, bot); err != nil {
				return nil, err
			}
			tr := triggerFromBot(bot)
			return &domain.ToolExecutionResult{
				Status:        "COMPLETED",
				Data:          tr,
				SummaryForLLM: fmt.Sprintf("Bot '%s' criado com sucesso.", bot.Title),
				Cards: []domain.ChatCard{{
					ID:          bot.ID,
					Type:        "bot",
					Title:       bot.Title,
					Subtitle:    "Bot ativo",
					ActionLabel: "Ver Bot",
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
			SummaryForLLM: fmt.Sprintf("Bot '%s' criado com sucesso.", tr.Title),
			Cards: []domain.ChatCard{{
				ID:          tr.ID,
				Type:        "bot",
				Title:       tr.Title,
				Subtitle:    "Bot ativo",
				ActionLabel: "Ver Bot",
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

func (t *BotTriggerToolset) buildBotForCreation(
	userID, title, intent, templateKey, suggestedSkill string,
	actionKeys []string,
) *domain.Bot {
	now := time.Now().UTC()
	loc := time.FixedZone("BRT", -3*3600)
	nextCheck := CalculateNextCheck("", domain.FrequencyDailyMorning, now, loc)
	bot := &domain.Bot{
		ID:                uuid.NewString(),
		UserID:            userID,
		Title:             title,
		Goal:              intent,
		Query:             intent,
		ConditionType:     string(domain.ConditionDailyBrief),
		Status:            domain.TriggerStatusActive,
		Frequency:         domain.FrequencyDailyMorning,
		DaysOfWeek:        "DAILY",
		QuietOnlyOnChange: true,
		TemplateKey:       strings.TrimSpace(templateKey),
		NextCheckAt:       &nextCheck,
		CreatedAt:         now,
		UpdatedAt:         now,
	}

	if bot.TemplateKey != "" && t.cat != nil {
		if tpl, ok := t.cat.Template(bot.TemplateKey); ok {
			if bot.Title == "" {
				bot.Title = tpl.Name
			}
			if bot.Goal == "" {
				bot.Goal = tpl.Goal
			}
			bot.Category = tpl.Category
			bot.Icon = tpl.Icon
			bot.Color = tpl.Color
			applyDefaultSchedule(bot, tpl)
			if len(tpl.DefaultRules) > 0 {
				bot.Rules = append([]string{}, tpl.DefaultRules...)
			}
			for _, skKey := range tpl.Skills {
				ver := 1
				if sk, exists := t.cat.Skill(skKey); exists && sk.Version > 0 {
					ver = sk.Version
				}
				bot.Skills = append(bot.Skills, domain.BotSkill{SkillKey: skKey, Version: ver})
			}
			if actionsMap, err := t.cat.ActionsForTemplate(tpl.Key); err == nil {
				for actKey, pol := range actionsMap {
					bot.Actions = upsertActionSlice(bot.Actions, actKey, pol)
				}
			}
		}
	}

	if bot.Category == "" {
		bot.Category = string(HeuristicClassifyCategory(bot.Title + " " + bot.Goal))
	}

	if bot.ScheduledTime != "" {
		nextCheck := CalculateNextCheck(bot.ScheduledTime, bot.Frequency, now, loc)
		bot.NextCheckAt = &nextCheck
	}

	if skKey := strings.TrimSpace(suggestedSkill); skKey != "" && t.cat != nil {
		if sk, ok := t.cat.Skill(skKey); ok {
			already := false
			for _, existing := range bot.Skills {
				if existing.SkillKey == sk.Key {
					already = true
					break
				}
			}
			if !already {
				ver := sk.Version
				if ver <= 0 {
					ver = 1
				}
				bot.Skills = append(bot.Skills, domain.BotSkill{SkillKey: sk.Key, Version: ver})
			}
			for _, actKey := range sk.Actions {
				if spec, exists := domain.ActionCatalog[actKey]; exists {
					bot.Actions = upsertActionSlice(bot.Actions, actKey, spec.DefaultPolicy)
				}
			}
		}
	}

	for _, rawKey := range actionKeys {
		actKey := strings.TrimSpace(rawKey)
		if spec, exists := domain.ActionCatalog[actKey]; exists {
			if domain.ValidateActionPolicy(actKey, spec.DefaultPolicy) == nil {
				bot.Actions = upsertActionSlice(bot.Actions, actKey, spec.DefaultPolicy)
			}
		}
	}

	bot.Actions = upsertActionSlice(bot.Actions, "notify", domain.ActionPolicyAuto)
	// Infere automaticamente integrações necessárias a partir do título/objetivo
	// quando a rotina é criada em linguagem natural pelo chat (sem template explícito).
	inferredActions, inferredCategory := inferActionsAndCategoryFromIntent(bot.Title + " " + bot.Goal)
	for _, actKey := range inferredActions {
		if spec, exists := domain.ActionCatalog[actKey]; exists {
			bot.Actions = upsertActionSlice(bot.Actions, actKey, spec.DefaultPolicy)
		}
	}
	if bot.TemplateKey == "" && inferredCategory != "" {
		bot.Category = inferredCategory
	}
	if len(bot.Actions) <= 1 {
		bot.Actions = upsertActionSlice(bot.Actions, "search", domain.ActionCatalog["search"].DefaultPolicy)
	}
	return bot
}

// inferActionsAndCategoryFromIntent mapeia intenções em português/inglês para
// as ações oficiais do ActionCatalog e a categoria editorial da rotina.
func inferActionsAndCategoryFromIntent(text string) ([]string, string) {
	hay := strings.ToLower(strings.TrimSpace(text))
	if hay == "" {
		return nil, ""
	}
	var actions []string
	category := ""
	add := func(key string) {
		for _, k := range actions {
			if k == key {
				return
			}
		}
		actions = append(actions, key)
	}

	if containsAny(hay, "outlook") {
		add("omail")
		if category == "" {
			category = "Comunicação"
		}
		if containsAny(hay, "evento", "reunião", "reuniao", "agenda", "calendário", "calendario") {
			add("oevt")
		}
	}
	if containsAny(hay, "gmail", "e-mail", "email", "emails", "e-mails", "caixa de entrada", "inbox", "boleto", "fatura") {
		add("mailr")
		if category == "" {
			category = "Comunicação"
		}
		if containsAny(hay, "rascunh", "responder", "resposta", "draft") {
			add("draft")
		}
	}
	if containsAny(hay, "whatsapp", "wpp", "zap", "mensagem", "mensagens", "grupo") {
		add("waread")
		if category == "" {
			category = "Comunicação"
		}
		if containsAny(hay, "enviar", "mandar", "responder", "cobrar", "avisar ") {
			add("wasend")
		}
	}
	if containsAny(hay, "agenda", "calendário", "calendario", "reunião", "reuniao", "reuniões", "reunioes", "compromisso", "compromissos", "horário livre", "horario livre") {
		add("free")
		if containsAny(hay, "criar evento", "agendar", "marcar", "propor evento") {
			add("evt")
		}
		if category == "" {
			category = "Agenda"
		}
	}
	if containsAny(hay, "trello", "board", "kanban", "quadro") {
		add("tcard")
		if containsAny(hay, "mover", "coluna", "etapa") {
			add("tmove")
		}
		if category == "" {
			category = "Projetos"
		}
	}
	if containsAny(hay, "gasto", "gastos", "finança", "financa", "finanças", "financas", "orçamento", "orcamento", "fatura", "despesa", "cartão de crédito", "cartao de credito", "saldo") {
		add("spend")
		if category == "" {
			category = "Finanças pessoais"
		}
	}
	if containsAny(hay, "trânsito", "transito", "rota", "trajeto", "hora de sair", "sair de casa", "maps", "estádio", "estadio") {
		add("route")
		add("leave")
		if category == "" {
			category = "Rotina"
		}
	}
	if containsAny(hay, "tarefa", "tarefas", "lembrete", "lembretes", "prazo", "prazos", "todo") {
		add("task")
	}
	if containsAny(hay, "preço", "preco", "preços", "precos", "voo", "voos", "passagem", "passagens", "oferta", "ofertas", "promoção", "promocao", "notícia", "noticia", "notícias", "noticias", "edital", "editais") {
		add("search")
	}
	return actions, category
}

func triggerFromBot(b *domain.Bot) *domain.Trigger {
	if b == nil {
		return nil
	}
	return &domain.Trigger{
		ID:            b.ID,
		UserID:        b.UserID,
		Title:         b.Title,
		Category:      domain.TriggerCategory(b.Category),
		Query:         b.Query,
		UserIntent:    b.Goal,
		ConditionType: domain.TriggerConditionType(b.ConditionType),
		TargetValue:   b.TargetValue,
		CurrentValue:  b.CurrentValue,
		Status:        b.Status,
		Frequency:     b.Frequency,
		ScheduledTime: b.ScheduledTime,
		DaysOfWeek:    b.DaysOfWeek,
		LastCheckedAt: b.LastCheckedAt,
		NextCheckAt:   b.NextCheckAt,
		CreatedAt:     b.CreatedAt,
		UpdatedAt:     b.UpdatedAt,
	}
}
