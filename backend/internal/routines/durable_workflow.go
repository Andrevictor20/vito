package routines

import (
	"context"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

const (
	agentRoutineTimeout  = 90 * time.Second
	agentRoutineMaxSteps = 8
)

// ExecutionProfile retorna timeout e maxLLMCalls adequados ao arquétipo da rotina.
func ExecutionProfile(rt *Routine2, bot *domain.Bot) (time.Duration, int) {
	if rt != nil && strings.EqualFold(rt.Archetype, "agent_routine") {
		return agentRoutineTimeout, agentRoutineMaxSteps
	}
	if bot != nil && len(bot.Actions) > 2 {
		return agentRoutineTimeout, agentRoutineMaxSteps
	}
	return botRunnerTimeout, botRunnerMaxSteps
}

// StartDurableRun cria o registro inicial em routine_runs com status="running"
// e registra o passo `planner`.
func (r *RoutineRunner) StartDurableRun(ctx context.Context, rt *Routine2, bot *domain.Bot, manual bool) *RoutineRun {
	if r == nil || r.routines2Repo == nil {
		return nil
	}
	routineID := ""
	if rt != nil {
		routineID = rt.ID
	} else if bot != nil {
		routineID = bot.ID
	}
	if routineID == "" {
		return nil
	}
	run, err := r.routines2Repo.RecordRun(ctx, RoutineRun{
		RoutineID: routineID,
		Outcome:   "running",
		Status:    "running",
		Summary:   "Execução iniciada",
	})
	if err != nil || run == nil {
		return nil
	}
	_, _ = r.routines2Repo.RecordRunStep(ctx, RoutineRunStep{
		RunID:     run.ID,
		StepIndex: 0,
		NodeName:  "planner",
		Status:    "completed",
		Input: map[string]any{
			"manual": manual,
			"goal":   bot.Goal,
		},
	})
	return run
}

// FinalizeDurableRun grava os passos `executor`, `verifier` e opcionalmente `hitl`
// e atualiza o status final em routine_runs.
func (r *RoutineRunner) FinalizeDurableRun(
	ctx context.Context,
	run *RoutineRun,
	res *BotRuntimeResult,
	verdict VerificationVerdict,
	runErr error,
) {
	if r == nil || r.routines2Repo == nil || run == nil {
		return
	}
	execStatus := "completed"
	execErr := ""
	if runErr != nil {
		execStatus = "failed"
		execErr = runErr.Error()
	}
	toolName := ""
	if res != nil && len(res.ExecutedTools) > 0 {
		names := make([]string, 0, len(res.ExecutedTools))
		for _, et := range res.ExecutedTools {
			if strings.TrimSpace(et.Tool) != "" {
				names = append(names, strings.TrimSpace(et.Tool))
			} else if strings.TrimSpace(et.Operation) != "" {
				names = append(names, strings.TrimSpace(et.Operation))
			}
		}
		toolName = strings.Join(names, ",")
	}
	_, _ = r.routines2Repo.RecordRunStep(ctx, RoutineRunStep{
		RunID:     run.ID,
		StepIndex: 1,
		NodeName:  "executor",
		Status:    execStatus,
		ToolName:  toolName,
		ErrorText: execErr,
		Output: map[string]any{
			"tools_used": verdict.ToolsUsed,
		},
	})

	verStatus := "completed"
	if runErr != nil || verdict.Status == "failed" {
		verStatus = "failed"
	}
	_, _ = r.routines2Repo.RecordRunStep(ctx, RoutineRunStep{
		RunID:     run.ID,
		StepIndex: 2,
		NodeName:  "verifier",
		Status:    verStatus,
		Output:    verdict.Proof,
		ErrorText: execErr,
	})

	if res != nil && res.RequiresConfirmation {
		_, _ = r.routines2Repo.RecordRunStep(ctx, RoutineRunStep{
			RunID:     run.ID,
			StepIndex: 3,
			NodeName:  "hitl",
			Status:    "waiting_approval",
			Output: map[string]any{
				"pending_ids": res.PendingIDs,
				"checkpoint":  res.Text,
			},
		})
	}

	finalStatus := verdict.Status
	summary := verdict.HonestSummary
	modelUsed := ""
	tokensIn, tokensOut := 0, 0
	if res != nil {
		modelUsed = res.ModelUsed
		tokensIn = res.TokensIn
		tokensOut = res.TokensOut
	}
	if runErr != nil {
		finalStatus = "failed"
		summary = runErr.Error()
	}
	_ = r.routines2Repo.UpdateRunStatus(
		ctx, run.ID, finalStatus, summary,
		verdict.Proof, verdict.ToolsUsed, tokensIn, tokensOut, modelUsed,
	)
}

// RecoverInterruptedRoutines marca runs que ficaram presos em status="running"
// após restart do processo para evitar execuções zumbis.
func (r *RoutineRunner) RecoverInterruptedRoutines(ctx context.Context) (int, error) {
	if r == nil || r.routines2Repo == nil || r.routines2Repo.db == nil {
		return 0, nil
	}
	var affected int64
	err := r.routines2Repo.execWrite(ctx, func() error {
		res, e := r.routines2Repo.db.ExecContext(ctx, `
			UPDATE routine_runs
			SET status = 'failed', outcome = 'interrupted',
			    summary = 'Execução interrompida por reinício do servidor.'
			WHERE status = 'running'
		`)
		if e != nil {
			return e
		}
		affected, _ = res.RowsAffected()
		return nil
	})
	return int(affected), err
}
