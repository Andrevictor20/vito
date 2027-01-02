package routines

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
	"github.com/andrevmp/vito/backend/internal/service"
)

const (
	botRunnerTimeout     = 45 * time.Second
	botRunnerMaxSteps    = 5
	botRunnerMaxParallel = 2
	botFatigueThreshold  = 5
	botSilentSummary     = "Ficou em silêncio: nada novo"
)

// RoutineRunner executa bots autônomos sobre o motor Google ADK v2 e implementa TriggerEvaluator (Plano 04 Fase 3).
type RoutineRunner struct {
	botRepo         *BotRepositorySQLite
	routines2Repo   *Routines2Repo
	triggerRepo     domain.TriggerRepository
	convRepo        *repository.ConversationStoreRepository
	catalog         *catalog.Catalog
	runtime         BotADKRuntime
	notifSvc        PushDispatcher
	attentionBudget *service.AttentionBudgetService
	sem             chan struct{}
	deltaFetcher    func(ctx context.Context, b *domain.Bot) (fresh []string, all []string, err error)
	priceFetcher    func(ctx context.Context, b *domain.Bot) (value float64, display string, ok bool, err error)
	appChecker      func(ctx context.Context, userID string) map[string]bool
	semanticGate    *SemanticNoiseGate
}

// SetRoutines2Repo conecta o repositório unificado para execução durável e steps em routine_run_steps.
func (r *RoutineRunner) SetRoutines2Repo(repo *Routines2Repo) {
	if r != nil {
		r.routines2Repo = repo
	}
}

// SetSemanticGate conecta o gate semântico local (Vito Senso v5) para filtrar ruído antes de acordar o LLM.
func (r *RoutineRunner) SetSemanticGate(g *SemanticNoiseGate) {
	if r != nil {
		r.semanticGate = g
	}
}

// NewRoutineRunner instancia o executor autônomo de Bots com semáforo de concorrência = 2.
func NewRoutineRunner(
	botRepo *BotRepositorySQLite,
	triggerRepo domain.TriggerRepository,
	convRepo *repository.ConversationStoreRepository,
	cat *catalog.Catalog,
	runtime BotADKRuntime,
	notifSvc PushDispatcher,
	attentionBudget *service.AttentionBudgetService,
) *RoutineRunner {
	return &RoutineRunner{
		botRepo:         botRepo,
		triggerRepo:     triggerRepo,
		convRepo:        convRepo,
		catalog:         cat,
		runtime:         runtime,
		notifSvc:        notifSvc,
		attentionBudget: attentionBudget,
		sem:             make(chan struct{}, botRunnerMaxParallel),
	}
}

// SetDeltaFetcher configura o portão determinístico de novidade pré-LLM (AC-06).
func (r *RoutineRunner) SetDeltaFetcher(fn func(ctx context.Context, b *domain.Bot) (fresh []string, all []string, err error)) {
	r.deltaFetcher = fn
}

// SetPriceFetcher configura o fast-path determinístico de preço-alvo pré-LLM.
func (r *RoutineRunner) SetPriceFetcher(fn func(ctx context.Context, b *domain.Bot) (value float64, display string, ok bool, err error)) {
	r.priceFetcher = fn
}

// SetAppConnectionChecker configura o verificador de apps conectados para popular `locked` (AC-07).
func (r *RoutineRunner) SetAppConnectionChecker(fn func(ctx context.Context, userID string) map[string]bool) {
	r.appChecker = fn
}

// RunBotNow implementa BotRunnerExecutor disparando uma execução imediata manual do bot.
func (r *RoutineRunner) RunBotNow(ctx context.Context, userID, botID string) (*domain.BotRunReport, error) {
	return r.RunBot(ctx, userID, botID, true)
}

// botEvalPayload acrescenta ao relatório o gate que o RoutineWorker já sabe
// interpretar (parseEvalSignal). Sem condition_met/confidence explícitos, o
// worker considera qualquer payload notificável e empurra até relatórios
// silenciosos ("Ficou em silêncio: nada novo").
//
// Os campos do gate não usam omitempty de propósito: false/0 precisam chegar
// ao JSON, senão o worker volta a tratar o payload como legado notificável.
type botEvalPayload struct {
	*domain.BotRunReport
	ConditionMet bool `json:"condition_met"`
	Confidence   int  `json:"confidence"`
}

// Evaluate implementa TriggerEvaluator para integração transparente com RoutineWorker.
// A entrega agendada (log visível + push) é responsabilidade do worker; o runner
// cuida do histórico silencioso e do turno de conversa.
func (r *RoutineRunner) Evaluate(ctx context.Context, t *domain.Trigger) (string, string, error) {
	if t == nil {
		return "", "", fmt.Errorf("trigger nulo")
	}
	rep, err := r.runBot(ctx, t.UserID, t.ID, false, true)
	if err != nil {
		return "", "", err
	}
	met := rep.ShouldNotify || len(rep.Waiting) > 0 || len(rep.PendingConfirmationIDs) > 0
	confidence := 0
	if met {
		confidence = 100
	}
	payloadBytes, _ := json.Marshal(botEvalPayload{
		BotRunReport: rep,
		ConditionMet: met,
		Confidence:   confidence,
	})
	return rep.Summary, string(payloadBytes), nil
}

// TestEvaluate implementa TriggerEvaluator para testes síncronos sob demanda.
func (r *RoutineRunner) TestEvaluate(ctx context.Context, t *domain.Trigger) (*domain.TriggerTestResult, error) {
	if t == nil {
		return nil, fmt.Errorf("trigger nulo")
	}
	rep, err := r.RunBot(ctx, t.UserID, t.ID, true)
	if err != nil {
		return nil, err
	}
	return &domain.TriggerTestResult{
		TriggerID:    t.ID,
		Title:        t.Title,
		Query:        t.Query,
		ConditionMet: rep.ShouldNotify,
		Summary:      rep.Summary,
		Confidence:   90,
		WhyRelevant:  rep.Summary,
		TestedAt:     time.Now().UTC(),
	}, nil
}

// RunBot executa um Bot (manual = "Executar agora" ou agendado) respeitando semáforo, timeout 45s,
// portão determinístico (AC-06), Firing Frame, ok_silent, service.AttentionBudgetService e fadiga de 5 falhas (AC-08).
func (r *RoutineRunner) RunBot(ctx context.Context, userID, botID string, manual bool) (*domain.BotRunReport, error) {
	return r.runBot(ctx, userID, botID, manual, false)
}

// runBot é o núcleo de execução. workerManaged=true indica que a chamada veio do
// RoutineWorker: nesse caso a entrega agendada (log visível + push) é do worker,
// evitando notificação e histórico duplicados.
func (r *RoutineRunner) runBot(ctx context.Context, userID, botID string, manual, workerManaged bool) (*domain.BotRunReport, error) {
	bot, err := r.botRepo.GetByID(ctx, botID, userID)
	if err != nil {
		if r.routines2Repo != nil {
			if rt, rtErr := r.routines2Repo.GetRoutine(ctx, userID, botID); rtErr == nil && rt != nil {
				if strings.TrimSpace(rt.LegacyTriggerID) != "" {
					if legacyBot, lErr := r.botRepo.GetByID(ctx, rt.LegacyTriggerID, userID); lErr == nil && legacyBot != nil {
						bot = legacyBot
						err = nil
					}
				}
				if err != nil {
					candidate := buildBotFromCompiledRoutine(rt, CompileRequest{})
					_ = r.botRepo.Create(ctx, candidate)
					bot = candidate
					err = nil
				}
			}
		}
		if err != nil {
			return nil, err
		}
	}

	// Portão determinístico pré-LLM (0 tokens) quando execução é agendada.
	// Em execução gerenciada pelo worker, o delta gate já foi aplicado por ele
	// (e os hashes vistos já foram persistidos antes desta chamada).
	if !manual {
		if handled, rep := r.runDeterministicGates(ctx, bot, workerManaged); handled {
			r.recordRunOutcome(ctx, bot, rep, manual, workerManaged)
			return rep, nil
		}
	}

	select {
	case r.sem <- struct{}{}:
		defer func() { <-r.sem }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}

	var rt *Routine2
	if r.routines2Repo != nil {
		rt, _ = r.routines2Repo.GetRoutine(ctx, userID, botID)
	}
	timeout, maxSteps := ExecutionProfile(rt, bot)
	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	if r.runtime == nil {
		return nil, fmt.Errorf("BotADKRuntime não configurado no RoutineRunner")
	}

	durableRun := r.StartDurableRun(ctx, rt, bot, manual)

	threadID := strings.TrimSpace(bot.ThreadID)
	if threadID == "" {
		threadID = "bot_" + bot.ID
	}
	_, _ = r.runtime.EnsureBotSession(runCtx, userID, bot.ID, threadID)

	skillsMD, allowedKeys, policies, connected, locked := r.buildExecutionInputs(bot)
	firingFrame := "EXECUÇÃO DE ROTINA AGENDADA: esta rotina está disparando agora. Execute as ações permitidas para cumprir sua função. NÃO crie, pause ou edite a configuração da rotina nesta execução."
	if manual {
		firingFrame = "EXECUÇÃO MANUAL SOB DEMANDA: execute as ações permitidas para cumprir sua função agora. Ações que alteram algo continuam pedindo aprovação."
	}

	res, runErr := r.runtime.ExecuteBotTurn(runCtx, BotRuntimeRequest{
		UserID:            userID,
		Bot:               bot,
		ThreadID:          threadID,
		Channel:           "bot",
		Prompt:            fmt.Sprintf("Execute sua função agora: %s", bot.Goal),
		FiringFrame:       firingFrame,
		SkillsMarkdown:    skillsMD,
		ConnectedActions:  connected,
		LockedActions:     locked,
		AllowedActionKeys: allowedKeys,
		ActionPolicies:    policies,
		MaxLLMCalls:       maxSteps,
	})
	if runErr != nil {
		r.FinalizeDurableRun(ctx, durableRun, res, VerificationVerdict{Outcome: "failed", Status: "failed", HonestSummary: runErr.Error()}, runErr)
		r.handleRunFailure(ctx, bot, runErr)
		return nil, runErr
	}

	report := parseBotRunReport(res)
	verdict := VerifyRoutineExecution(rt, bot, res, report)
	if verdict.ShouldOverride {
		report.Summary = verdict.HonestSummary
		if verdict.Outcome == "partial_error" || verdict.Outcome == "needs_auth" || verdict.Outcome == "failed" {
			report.ShouldNotify = true
		}
	}
	r.FinalizeDurableRun(ctx, durableRun, res, verdict, nil)
	if bot.ConsecutiveFailures > 0 {
		bot.ConsecutiveFailures = 0
		_ = r.botRepo.Update(ctx, bot)
	}

	r.recordRunOutcome(ctx, bot, report, manual, workerManaged, res.Sources)
	return report, nil
}

func (r *RoutineRunner) runDeterministicGates(ctx context.Context, bot *domain.Bot, workerManaged bool) (bool, *domain.BotRunReport) {
	if r.priceFetcher != nil && (bot.ConditionType == string(domain.ConditionPriceAbove) || bot.ConditionType == string(domain.ConditionPriceBelow)) {
		target, ok := ParseMoneyValue(bot.TargetValue)
		if ok {
			val, display, fetchedOK, err := r.priceFetcher(ctx, bot)
			if err == nil && fetchedOK {
				met := PriceConditionMet(domain.TriggerConditionType(bot.ConditionType), target, val)
				if !met && bot.QuietOnlyOnChange {
					return true, &domain.BotRunReport{
						Summary:      botSilentSummary,
						Verified:     []string{fmt.Sprintf("Preço verificado: %s (alvo: %s)", display, bot.TargetValue)},
						ShouldNotify: false,
						Structured: &domain.BotStructuredResult{
							Kind:      "price",
							UpdatedAt: time.Now().UTC().Format(time.RFC3339),
							Price: &domain.BotPriceResult{
								ItemName:      bot.Title,
								Currency:      "BRL",
								BestPrice:     val,
								BestDisplay:   display,
								TargetPrice:   target,
								TargetDisplay: formatBRL(target),
							},
						},
					}
				}
				if met {
					return true, &domain.BotRunReport{
						Summary:      fmt.Sprintf("Preço atingido: %s (alvo: %s)", display, bot.TargetValue),
						Verified:     []string{fmt.Sprintf("Preço atual: %s", display)},
						ShouldNotify: true,
						Structured: &domain.BotStructuredResult{
							Kind:      "price",
							UpdatedAt: time.Now().UTC().Format(time.RFC3339),
							Price: &domain.BotPriceResult{
								ItemName:      bot.Title,
								Currency:      "BRL",
								BestPrice:     val,
								BestDisplay:   display,
								TargetPrice:   target,
								TargetDisplay: formatBRL(target),
							},
						},
					}
				}
			}
		}
	}

	// O delta gate do próprio runner só vale em execução direta. No fluxo
	// agendado, o RoutineWorker já buscou o delta e gravou os hashes vistos
	// antes de chamar Evaluate; repetir a checagem aqui veria "nada novo" e
	// silenciaria até execuções legítimas (bot quiet nunca notificaria).
	if !workerManaged && r.deltaFetcher != nil && bot.QuietOnlyOnChange {
		fresh, all, err := r.deltaFetcher(ctx, bot)
		if err == nil {
			if len(fresh) > 0 && r.semanticGate != nil {
				var relevant []string
				for _, item := range fresh {
					if wake, _, _ := r.semanticGate.ShouldWakeLLM(bot.Goal, item); wake {
						relevant = append(relevant, item)
					}
				}
				fresh = relevant
			}
			if len(fresh) == 0 {
				if r.triggerRepo != nil && len(all) > 0 {
					_ = r.triggerRepo.SetSeenHashes(bot.ID, all)
				}
				return true, &domain.BotRunReport{
					Summary:      botSilentSummary,
					Verified:     []string{"Nenhuma novidade relevante desde a última checagem"},
					ShouldNotify: false,
				}
			}
		}
	}
	return false, nil
}
