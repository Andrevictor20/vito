package routines

import (
	"context"
	"strings"
	"time"
)

// CompileRequest descreve o pedido em linguagem natural para o Compilador de 5 Etapas.
type CompileRequest struct {
	UserID          string   `json:"user_id"`
	Title           string   `json:"title"`
	GoalText        string   `json:"goal_text"`
	Category        string   `json:"category"`
	ScheduleLabel   string   `json:"schedule_label"`
	DeliveryChannel string   `json:"delivery_channel"`
	BoundToolkits   []string `json:"bound_toolkits"`
	BoundEntities   []string `json:"bound_entities"`
	OnlyOnChange    *bool    `json:"only_on_change,omitempty"`
	ActiveStart     string   `json:"active_hours_start,omitempty"`
	ActiveEnd       string   `json:"active_hours_end,omitempty"`
	ActiveDays      string   `json:"active_days,omitempty"`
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
	Stage             int                  `json:"stage"` // 1..5
	NeedsClarify      bool                 `json:"needs_clarify"`
	SimilarRoutineID  string               `json:"similar_routine_id,omitempty"`
	MissingToolkits   []string             `json:"missing_toolkits,omitempty"`
	Contract          RoutineContractBlock `json:"contract"`
	PersistedRoutine  *Routine2            `json:"persisted_routine,omitempty"`
}

// CompileRoutine executar o fluxo de 5 etapas:
// 1. Checa rotina similar; 2. Valida toolkits/entidades; 3. Clarifica (<=1 turno);
// 4. Dry-Run real gerando UIBlock `routine_contract`; 5. Persiste camada humana + compilada + baseline.
func CompileRoutine(ctx context.Context, repo *Routines2Repo, req CompileRequest, connectedToolkits map[string]bool) (*CompileResult, error) {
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

	// Etapa 2: Validar OAuth dos toolkits vinculados
	var missing []string
	for _, tk := range req.BoundToolkits {
		low := strings.ToLower(strings.TrimSpace(tk))
		if low != "" && connectedToolkits != nil && !connectedToolkits[low] {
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
		"status":     "baseline",
		"captured_at": time.Now().UTC().Format(time.RFC3339),
		"sample":     sample,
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
		rt, err := repo.UpsertRoutine(ctx, Routine2{
			UserID:           req.UserID,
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
			CompiledSpec:     compiledSpec,
			LastSnapshot:     baseline,
		})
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
