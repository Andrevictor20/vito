package routines

import (
	"context"
	"regexp"
	"strings"
	"time"
)

var reScheduleHHMM = regexp.MustCompile(`\b([01]?\d|2[0-3]):([0-5]\d)\b`)

var localNativeToolkits = map[string]bool{
	"vito":      true,
	"web":       true,
	"fin":       true,
	"utilities": true,
	"app":       true,
	"calendar":  true,
	"reminders": true,
}

// CompileRequest descreve o pedido em linguagem natural para o Compilador de 5 Etapas.
type CompileRequest struct {
	UserID          string   `json:"user_id"`
	Title           string   `json:"title"`
	GoalText        string   `json:"goal_text"`
	Category        string   `json:"category"`
	Archetype       string   `json:"archetype,omitempty"`
	ScheduleMode    string   `json:"schedule_mode,omitempty"`
	ScheduleLabel   string   `json:"schedule_label"`
	IntervalMinutes int      `json:"interval_minutes,omitempty"`
	CronExpr        string   `json:"cron_expr,omitempty"`
	EventSource     string   `json:"event_source,omitempty"`
	ConditionType   string   `json:"condition_type,omitempty"`
	TargetValue     string   `json:"target_value,omitempty"`
	TargetURL       string   `json:"target_url,omitempty"`
	HabitTarget     int      `json:"habit_target,omitempty"`
	DeliveryChannel string   `json:"delivery_channel"`
	BoundToolkits   []string `json:"bound_toolkits"`
	BoundEntities   []string `json:"bound_entities"`
	OnlyOnChange    *bool    `json:"only_on_change,omitempty"`
	ActiveStart     string   `json:"active_hours_start,omitempty"`
	ActiveEnd       string   `json:"active_hours_end,omitempty"`
	ActiveDays      string   `json:"active_days,omitempty"`
	SkillSteps      []string `json:"skill_steps,omitempty"`
	ThresholdRule   string   `json:"threshold_rule,omitempty"`
	Exceptions      []string `json:"exceptions,omitempty"`
	ProofContract   string   `json:"proof_contract,omitempty"`
	DryRunSample    string   `json:"dry_run_sample,omitempty"`
	ConfirmPersist  bool     `json:"confirm_persist"`
}

// RoutineContractBlock representa o UIBlock `routine_contract` retornado no Dry-Run.
type RoutineContractBlock struct {
	BlockType        string         `json:"block_type"` // "routine_contract"
	Title            string         `json:"title"`
	FlowLabel        string         `json:"flow_label"`
	ScheduleLabel    string         `json:"schedule_label"`
	OnlyOnChange     bool           `json:"only_on_change"`
	DryRunSummary    string         `json:"dry_run_summary"`
	ClarificationAsk string         `json:"clarification_ask,omitempty"`
	CompiledSpec     map[string]any `json:"compiled_spec"`
	BaselineSnapshot map[string]any `json:"baseline_snapshot"`
}

// CompileResult consolida o resultado das 5 etapas do compilador.
type CompileResult struct {
	Stage            int                  `json:"stage"` // 1..5
	NeedsClarify     bool                 `json:"needs_clarify"`
	SimilarRoutineID string               `json:"similar_routine_id,omitempty"`
	MissingToolkits  []string             `json:"missing_toolkits,omitempty"`
	Contract         RoutineContractBlock `json:"contract"`
	PersistedRoutine *Routine2            `json:"persisted_routine,omitempty"`
}

// CompileRoutine executa o fluxo de 5 etapas (retrocompatível sem DryRunFn).
func CompileRoutine(ctx context.Context, repo *Routines2Repo, req CompileRequest, connectedToolkits map[string]bool) (*CompileResult, error) {
	return CompileRoutineWithDryRun(ctx, repo, req, connectedToolkits, nil)
}

// CompileRoutineWithDryRun executa o fluxo de 5 etapas com Dry-Run real opcional:
// 1. Checa rotina similar; 2. Valida toolkits/entidades; 3. Clarifica (<=1 turno);
// 4. Dry-Run real gerando UIBlock `routine_contract`; 5. Persiste camada humana + compilada + skill + baseline.
func CompileRoutineWithDryRun(
	ctx context.Context,
	repo *Routines2Repo,
	req CompileRequest,
	connectedToolkits map[string]bool,
	dryRunFn func(ctx context.Context, req CompileRequest) (string, error),
) (*CompileResult, error) {
	onlyOnChange := true
	if req.OnlyOnChange != nil {
		onlyOnChange = *req.OnlyOnChange
	}
	if req.ScheduleLabel == "" {
		req.ScheduleLabel = "08:30"
	}
	if req.Category == "" {
		req.Category = "geral"
	}
	if req.DeliveryChannel == "" {
		req.DeliveryChannel = "feed"
	}
	if req.Archetype == "" {
		req.Archetype = "agent_routine"
	} else if strings.EqualFold(req.Archetype, "agent") {
		req.Archetype = "agent_routine"
	}
	if req.ScheduleMode == "" {
		lowLabel := strings.ToLower(req.ScheduleLabel)
		switch {
		case strings.Contains(lowLabel, "a cada 1h") || strings.Contains(lowLabel, "a cada 1 h"):
			req.ScheduleMode = "interval"
			if req.IntervalMinutes <= 0 {
				req.IntervalMinutes = 60
			}
		case strings.Contains(lowLabel, "a cada 6h") || strings.Contains(lowLabel, "a cada 6 h"):
			req.ScheduleMode = "interval"
			if req.IntervalMinutes <= 0 {
				req.IntervalMinutes = 360
			}
		case strings.Contains(lowLabel, "evento"):
			req.ScheduleMode = "event"
		default:
			req.ScheduleMode = "daily"
		}
	}
	if req.ConditionType == "" {
		req.ConditionType = "always"
	}

	// Etapa 2: Validar OAuth dos toolkits vinculados
	var missing []string
	for _, tk := range req.BoundToolkits {
		low := strings.ToLower(strings.TrimSpace(tk))
		if low == "" || localNativeToolkits[low] {
			continue
		}
		if connectedToolkits != nil && !connectedToolkits[low] {
			missing = append(missing, low)
		}
	}

	// Etapa 3: Clarificação mínima (<= 1 turno) se faltam integrações ou objetivo
	needsClarify := len(missing) > 0 || strings.TrimSpace(req.GoalText) == ""
	clarify := ""
	if len(missing) > 0 {
		clarify = "Conecte antes: " + strings.Join(missing, ", ")
	} else if strings.TrimSpace(req.GoalText) == "" {
		clarify = "Qual resultado você quer acompanhar ou receber nesta rotina?"
	}

	// Etapa 4: Dry-Run real (somente leitura + simulação)
	flowLabel := "Rotina inteligente"
	if len(req.BoundToolkits) >= 2 {
		flowLabel = req.BoundToolkits[0] + " -> " + req.BoundToolkits[1]
	} else if len(req.BoundToolkits) == 1 {
		flowLabel = req.BoundToolkits[0]
	}
	sample := strings.TrimSpace(req.DryRunSample)
	if sample == "" && dryRunFn != nil && !needsClarify {
		if out, err := dryRunFn(ctx, req); err == nil && strings.TrimSpace(out) != "" {
			sample = strings.TrimSpace(out)
		}
	}
	if sample == "" {
		sample = "Simulação concluída sem alterações reais; pronto para ativar."
	}
	compiledSpec := map[string]any{
		"bound_toolkits":       req.BoundToolkits,
		"bound_entities":       req.BoundEntities,
		"validated_query_plan": req.GoalText,
		"trigger_policy":       map[string]any{"schedule": req.ScheduleLabel, "only_on_change": onlyOnChange},
		"action_policies":      map[string]any{"default": "ask"},
	}
	baseline := map[string]any{
		"status":      "baseline",
		"captured_at": time.Now().UTC().Format(time.RFC3339),
		"sample":      sample,
	}
	contract := RoutineContractBlock{
		BlockType:        "routine_contract",
		Title:            req.Title,
		FlowLabel:        flowLabel,
		ScheduleLabel:    req.ScheduleLabel,
		OnlyOnChange:     onlyOnChange,
		DryRunSummary:    sample,
		ClarificationAsk: clarify,
		CompiledSpec:     compiledSpec,
		BaselineSnapshot: baseline,
	}

	res := &CompileResult{
		Stage:           4,
		NeedsClarify:    needsClarify,
		MissingToolkits: missing,
		Contract:        contract,
	}

	// Etapa 5: Persistir quando confirmado e sem bloqueios
	if req.ConfirmPersist && !needsClarify && repo != nil {
		activeDays := req.ActiveDays
		if activeDays == "" {
			activeDays = "daily"
		}
		skillID := ""
		if len(req.SkillSteps) > 0 {
			sk, err := repo.UpsertSkill(ctx, RoutineSkill{
				UserID:        req.UserID,
				Name:          "Skill de " + req.Title,
				Instructions:  strings.Join(req.SkillSteps, "\n"),
				OutputFormat:  "summary",
				ThresholdRule: req.ThresholdRule,
				Exceptions:    req.Exceptions,
				ProofContract: req.ProofContract,
				RequiredTools: req.BoundToolkits,
			})
			if err == nil && sk != nil {
				skillID = sk.ID
			}
		}
		candidate := Routine2{
			UserID:           req.UserID,
			SkillID:          skillID,
			Title:            req.Title,
			Category:         req.Category,
			Enabled:          true,
			GoalText:         req.GoalText,
			ScheduleLabel:    req.ScheduleLabel,
			DeliveryChannel:  req.DeliveryChannel,
			OnlyOnChange:     onlyOnChange,
			ActiveHoursStart: req.ActiveStart,
			ActiveHoursEnd:   req.ActiveEnd,
			ActiveDays:       activeDays,
			Archetype:        req.Archetype,
			ScheduleMode:     req.ScheduleMode,
			IntervalMinutes:  req.IntervalMinutes,
			CronExpr:         req.CronExpr,
			EventSource:      req.EventSource,
			ConditionType:    req.ConditionType,
			TargetValue:      req.TargetValue,
			TargetURL:        req.TargetURL,
			HabitTarget:      req.HabitTarget,
			CompiledSpec:     compiledSpec,
			LastSnapshot:     baseline,
		}
		next := CalculateUnifiedNextRun(candidate, time.Now().UTC(), brtLocation())
		if !next.IsZero() {
			candidate.NextRunAt = next.UTC().Format(time.RFC3339)
		}
		rt, err := repo.UpsertRoutine(ctx, candidate)
		if err != nil {
			return nil, err
		}
		_, _ = repo.RecordRun(ctx, RoutineRun{
			RoutineID: rt.ID,
			Outcome:   "baseline_created",
			Summary:   "Baseline inicial criado via Dry-Run: " + sample,
		})
		res.Stage = 5
		res.PersistedRoutine = rt
	}
	return res, nil
}
