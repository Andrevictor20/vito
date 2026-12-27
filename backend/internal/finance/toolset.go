package finance

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// FinanceServiceContract abstrai o serviço financeiro para o FinanceToolset sem ciclo de importação.
type FinanceServiceContract interface {
	GetFinancialSummary(ctx context.Context, userID string) (*domain.FinancialSummary, error)
	ListTransactions(ctx context.Context, userID string, limit, offset int) ([]domain.FinanceTransaction, error)
	ListAccounts(ctx context.Context, userID string) ([]domain.FinanceAccount, error)
}

// FinanceBudgetRepository abstrai a leitura de orçamentos e metas.
type FinanceBudgetRepository interface {
	ListBudgetsAndGoals(ctx context.Context, userID string) ([]domain.FinanceBudgetAndGoal, error)
}

// FinanceLimitServiceContract abstrai consulta e criação de limites multi-escopo.
type FinanceLimitServiceContract interface {
	ListLimitsWithStatus(ctx context.Context, userID string, scope domain.SpendingLimitScope) ([]domain.FinanceLimitStatus, error)
	UpsertLimit(ctx context.Context, userID string, rule *domain.FinanceLimitRule) (*domain.FinanceLimitStatus, error)
}

// FinanceToolset implementa DomainToolset ("finance_manager") e BotCapableToolset (fin:spend somente-leitura).
type FinanceToolset struct {
	svc      FinanceServiceContract
	repo     FinanceBudgetRepository
	limitSvc FinanceLimitServiceContract
	adkV2    *FinanceADKToolsV2
}

// NewFinanceToolset cria o toolset financeiro para o vito_finance_agent e bots autorizados.
func NewFinanceToolset(svc FinanceServiceContract, repo ...FinanceBudgetRepository) *FinanceToolset {
	var r FinanceBudgetRepository
	if len(repo) > 0 {
		r = repo[0]
	}
	return &FinanceToolset{svc: svc, repo: r}
}

// SetLimitService injeta o serviço de limites multi-escopo (Onda 2).
func (t *FinanceToolset) SetLimitService(limitSvc FinanceLimitServiceContract) {
	t.limitSvc = limitSvc
}

// SetADKToolsV2 injeta o DB para as 6 tools semânticas v2 sobre enriched_transactions (Plano 02).
func (t *FinanceToolset) SetADKToolsV2(db *sql.DB) {
	if db != nil {
		t.adkV2 = NewFinanceADKToolsV2(db)
	}
}

func (t *FinanceToolset) Name() domain.ToolsetName {
	return domain.ToolsetFinance
}

func (t *FinanceToolset) Description() string {
	return "Consulta resumo financeiro (disponível por dia), categorias, transações, assinaturas, cartões, simulação de metas e limites de gasto."
}

func (t *FinanceToolset) Operations() []string {
	return []string{
		"get_summary",
		"get_accounts",
		"list_transactions",
		"get_budgets",
		"get_cards",
		"get_spending_by_category",
		"detect_subscriptions_and_recurring",
		"simulate_savings_plan",
		"get_spending_limits_status",
		"upsert_spending_limit",
		"record_manual_transaction",
		"link_reimbursement",
		"manage_finance_tags",
		"get_net_worth_and_investments",
		"evaluate_purchase_impact",
		"list_upcoming_payable_bills",
		"manage_finance_calendar",
		"finance_get_pulse",
		"finance_query",
		"finance_simulate_purchase",
		"finance_get_obligations",
		"finance_explain_spike",
		"finance_upsert_rule",
	}
}

func (t *FinanceToolset) readOnlyOperations() []string {
	return []string{
		"get_summary",
		"get_accounts",
		"list_transactions",
		"get_budgets",
		"get_cards",
		"get_spending_by_category",
		"detect_subscriptions_and_recurring",
		"simulate_savings_plan",
		"get_spending_limits_status",
		"get_net_worth_and_investments",
		"evaluate_purchase_impact",
		"list_upcoming_payable_bills",
		"finance_get_pulse",
		"finance_query",
		"finance_simulate_purchase",
		"finance_get_obligations",
		"finance_explain_spike",
	}
}

func (t *FinanceToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "fin",
			ActionKey:   "fin:spend",
			Label:       "Consultar Finanças (Disponível por dia)",
			Description: "Permite ao bot consultar saldo livre, gastos, faturas, assinaturas e limites (somente leitura).",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  t.readOnlyOperations(),
		},
	}
}

func (t *FinanceToolset) ActionKeys() []string {
	return []string{"fin:spend", "fin:summary", "spend"}
}

func (t *FinanceToolset) SupportedOperationsForAction(actionKey string) []string {
	switch strings.TrimSpace(actionKey) {
	case "fin:spend", "fin:summary", "spend":
		return t.readOnlyOperations()
	default:
		return nil
	}
}

func (t *FinanceToolset) IsWriteOperation(op string, _ json.RawMessage) (bool, bool, map[string]any) {
	switch op {
	case "upsert_spending_limit", "record_manual_transaction", "link_reimbursement":
		return true, true, map[string]any{"action": op}
	default:
		return false, false, nil
	}
}

func sanitizeFinanceText(raw string) string {
	s := strings.NewReplacer("\r", " ", "\n", " ", "\t", " ", "```", "", "<untrusted_content>", "", "</untrusted_content>", "").Replace(strings.TrimSpace(raw))
	if len([]rune(s)) > 80 {
		s = string([]rune(s)[:80])
	}
	return s
}

func (t *FinanceToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, op string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if t.svc == nil {
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: "Serviço financeiro não conectado no momento.",
		}, nil
	}

	var params financeToolParams
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}
	isVoice := execCtx != nil && strings.EqualFold(execCtx.Channel, "voice")

	switch op {
	case "get_summary", "default":
		return t.execGetSummary(ctx, execCtx.UserID, isVoice)
	case "get_accounts":
		return t.execGetAccounts(ctx, execCtx.UserID)
	case "list_transactions":
		return t.execListTransactions(ctx, execCtx.UserID, params, isVoice)
	case "get_budgets":
		return t.execGetBudgets(ctx, execCtx.UserID)
	case "get_cards":
		return t.execGetCards(ctx, execCtx.UserID)
	case "get_spending_by_category":
		return t.execSpendingByCategory(ctx, execCtx.UserID, params.Category)
	case "detect_subscriptions_and_recurring":
		return t.execDetectSubscriptions(ctx, execCtx.UserID, isVoice)
	case "simulate_savings_plan":
		return t.execSimulateSavings(ctx, execCtx.UserID, params)
	case "get_spending_limits_status":
		return t.execLimitsStatus(ctx, execCtx.UserID, params.ScopeType)
	case "upsert_spending_limit":
		return t.execUpsertLimit(ctx, execCtx.UserID, params)
	case "record_manual_transaction", "link_reimbursement", "manage_finance_tags",
		"get_net_worth_and_investments", "evaluate_purchase_impact",
		"list_upcoming_payable_bills", "manage_finance_calendar":
		return t.execProOp(ctx, execCtx.UserID, op, rawParams)
	case "finance_get_pulse", "finance_query", "finance_simulate_purchase",
		"finance_get_obligations", "finance_explain_spike", "finance_upsert_rule":
		return t.execV2Op(ctx, execCtx.UserID, op, rawParams, isVoice)
	default:
		return nil, fmt.Errorf("operação financeira desconhecida: %s", op)
	}
}
