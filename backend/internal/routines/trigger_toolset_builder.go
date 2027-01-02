package routines

import (
	"context"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/google/uuid"
)

// BotCreateSpec encapsula os parâmetros estruturados de criação de bot/rotina via chat.
type BotCreateSpec struct {
	Title            string
	Intent           string
	TemplateKey      string
	SuggestedSkill   string
	ActionKeys       []string
	Archetype        string
	ScheduleMode     string
	ScheduledTime    string
	IntervalMinutes  int
	CronExpr         string
	EventSource      string
	ActiveHoursStart string
	ActiveHoursEnd   string
	ActiveDays       string
	ConditionType    string
	TargetValue      string
	TargetURL        string
	BoundToolkits    []string
	DeliveryChannel  string
	OnlyOnChange     *bool
	HabitTarget      int
}

func (t *BotTriggerToolset) buildBotForCreation(
	userID, title, intent, templateKey, suggestedSkill string,
	actionKeys []string,
) *domain.Bot {
	return t.buildBotForCreationStructured(userID, BotCreateSpec{
		Title:          title,
		Intent:         intent,
		TemplateKey:    templateKey,
		SuggestedSkill: suggestedSkill,
		ActionKeys:     actionKeys,
	})
}

func (t *BotTriggerToolset) buildBotForCreationStructured(userID string, spec BotCreateSpec) *domain.Bot {
	title, intent := spec.Title, spec.Intent
	templateKey, suggestedSkill, actionKeys := spec.TemplateKey, spec.SuggestedSkill, spec.ActionKeys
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
	if spec.OnlyOnChange != nil {
		bot.QuietOnlyOnChange = *spec.OnlyOnChange
	}
	if ct := strings.TrimSpace(spec.ConditionType); ct != "" {
		bot.ConditionType = ct
	}
	if tv := strings.TrimSpace(spec.TargetValue); tv != "" {
		bot.TargetValue = tv
	}
	if st := strings.TrimSpace(spec.ScheduledTime); st != "" {
		bot.ScheduledTime = st
	}
	if days := strings.TrimSpace(spec.ActiveDays); days != "" {
		bot.DaysOfWeek = strings.ToUpper(days)
	}
	if strings.EqualFold(spec.ScheduleMode, "interval") && spec.IntervalMinutes > 0 {
		if spec.IntervalMinutes <= 60 {
			bot.Frequency = domain.FrequencyHourly
		} else {
			bot.Frequency = domain.FrequencyDailyMorning
		}
	}
	if strings.TrimSpace(spec.ConditionType) == "" {
		combined := strings.ToLower(bot.Title + " " + bot.Goal)
		isPriceIntent := strings.EqualFold(strings.TrimSpace(spec.Archetype), "monitor") ||
			strings.Contains(combined, "preço") ||
			strings.Contains(combined, "preco") ||
			strings.Contains(combined, "oferta") ||
			strings.Contains(combined, "promo") ||
			strings.Contains(combined, "abaixo de")
		if isPriceIntent {
			if _, disp, ok := findFirstPrice(bot.Goal); ok {
				bot.ConditionType = string(domain.ConditionPriceBelow)
				if bot.TargetValue == "" {
					bot.TargetValue = disp
				}
			}
		}
	}
	if strings.EqualFold(strings.TrimSpace(spec.Archetype), "habit") && bot.Category == "" {
		bot.Category = "Hábitos"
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

	for _, rawTK := range spec.BoundToolkits {
		tk := strings.ToLower(strings.TrimSpace(rawTK))
		if tk == "" {
			continue
		}
		mapped := mapToolkitToActionKey(tk)
		if specCat, exists := domain.ActionCatalog[mapped]; exists {
			bot.Actions = upsertActionSlice(bot.Actions, mapped, specCat.DefaultPolicy)
		} else {
			bot.Actions = upsertActionSlice(bot.Actions, "hub:"+tk, domain.ActionPolicyAuto)
		}
	}

	bot.Actions = upsertActionSlice(bot.Actions, "notify", domain.ActionPolicyAuto)
	isHabitNoExternal := strings.EqualFold(strings.TrimSpace(spec.Archetype), "habit") && len(spec.BoundToolkits) == 0
	if !isHabitNoExternal {
		inferredActions, inferredCategory := inferActionsAndCategoryFromIntent(bot.Title + " " + bot.Goal)
		for _, actKey := range inferredActions {
			if specCat, exists := domain.ActionCatalog[actKey]; exists {
				bot.Actions = upsertActionSlice(bot.Actions, actKey, specCat.DefaultPolicy)
			}
		}
		if bot.TemplateKey == "" && inferredCategory != "" {
			bot.Category = inferredCategory
		}
		if len(bot.Actions) <= 1 {
			bot.Actions = upsertActionSlice(bot.Actions, "search", domain.ActionCatalog["search"].DefaultPolicy)
		}
	}
	return bot
}

func mapToolkitToActionKey(tk string) string {
	switch tk {
	case "gmail":
		return "mailr"
	case "googlecalendar", "google_calendar", "gcal":
		return "free"
	case "whatsapp", "wa":
		return "waread"
	case "telegram":
		return "tgnotify"
	case "pluggy", "finance":
		return "spend"
	case "maps", "googlemaps":
		return "route"
	default:
		return "hub:" + tk
	}
}

func (t *BotTriggerToolset) syncUnifiedRoutineFromBot(ctx context.Context, bot *domain.Bot, spec BotCreateSpec) {
	if t == nil || t.routines2Repo == nil || bot == nil {
		return
	}
	arch := strings.TrimSpace(spec.Archetype)
	if arch == "" {
		arch = "agent_routine"
	}
	schedMode := strings.TrimSpace(spec.ScheduleMode)
	if schedMode == "" {
		schedMode = "daily"
	}
	schedLabel := strings.TrimSpace(bot.ScheduledTime)
	if schedLabel == "" {
		schedLabel = "08:30"
	}
	activeDays := strings.ToLower(strings.TrimSpace(spec.ActiveDays))
	if activeDays == "" {
		activeDays = strings.ToLower(strings.TrimSpace(bot.DaysOfWeek))
	}
	if activeDays == "" {
		activeDays = "daily"
	}
	channel := strings.ToLower(strings.TrimSpace(spec.DeliveryChannel))
	if channel == "" {
		channel = "feed"
	}
	cond := strings.TrimSpace(bot.ConditionType)
	if cond == "" {
		cond = "always"
	}
	rt := Routine2{
		ID:               bot.ID,
		UserID:           bot.UserID,
		Title:            bot.Title,
		Category:         bot.Category,
		Enabled:          bot.Status == domain.TriggerStatusActive,
		GoalText:         bot.Goal,
		ScheduleLabel:    schedLabel,
		DeliveryChannel:  channel,
		OnlyOnChange:     bot.QuietOnlyOnChange,
		ActiveHoursStart: strings.TrimSpace(spec.ActiveHoursStart),
		ActiveHoursEnd:   strings.TrimSpace(spec.ActiveHoursEnd),
		ActiveDays:       activeDays,
		Archetype:        arch,
		ScheduleMode:     schedMode,
		IntervalMinutes:  spec.IntervalMinutes,
		CronExpr:         strings.TrimSpace(spec.CronExpr),
		EventSource:      strings.TrimSpace(spec.EventSource),
		ConditionType:    cond,
		TargetValue:      strings.TrimSpace(bot.TargetValue),
		TargetURL:        strings.TrimSpace(spec.TargetURL),
		HabitTarget:      spec.HabitTarget,
		LegacyTriggerID:  bot.ID,
		CompiledSpec: map[string]any{
			"bound_toolkits": spec.BoundToolkits,
		},
	}
	next := CalculateUnifiedNextRun(rt, time.Now().UTC(), brtLocation())
	if !next.IsZero() {
		rt.NextRunAt = next.UTC().Format(time.RFC3339)
	}
	_, _ = t.routines2Repo.UpsertRoutine(ctx, rt)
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
