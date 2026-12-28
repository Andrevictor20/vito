package finance

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

// FinanceADKToolsV3 expõe todas as operações do Plano 07 para o ADK (Texto, Voz, WhatsApp, Telegram)
// e consultas somente leitura para o Servidor MCP OAuth 2.1 (Plano 6.5).
// Regra de linguagem: sempre usar "Saldo livre", nunca o jargão em inglês "Safe-to-Spend".
type FinanceADKToolsV3 struct {
	db *sql.DB
}

// NewFinanceADKToolsV3 instancia o catálogo financeiro v3.
func NewFinanceADKToolsV3(db *sql.DB) *FinanceADKToolsV3 {
	return &FinanceADKToolsV3{db: db}
}

// ActionCardDiff representa o payload do mini-card "✓ Editado" com suporte a Desfazer.
type ActionCardDiff struct {
	Entity   string         `json:"entity"`
	EntityID string         `json:"entity_id"`
	Summary  string         `json:"summary"`
	Before   map[string]any `json:"before,omitempty"`
	After    map[string]any `json:"after,omitempty"`
}

// GetFutureCommitments retorna projeção de 3–12 meses (parcelas futuras + contas fixas).
func (t *FinanceADKToolsV3) GetFutureCommitments(ctx context.Context, userID string, months int, scope string) (UpcomingMonthsResponse, error) {
	return BuildUpcomingMonthsProjection(ctx, t.db, userID, months, scope, time.Now().UTC())
}

// BestCardToday recomenda o cartão próprio com maior prazo até o vencimento hoje.
func (t *FinanceADKToolsV3) BestCardToday(ctx context.Context, userID string, amountCents int64) (BestCardRecommendation, error) {
	return RecommendBestCardToday(ctx, t.db, userID, amountCents, time.Now().UTC())
}

// SetCardPrefs marca um cartão como de terceiro ou atualiza fechamento/vencimento.
func (t *FinanceADKToolsV3) SetCardPrefs(ctx context.Context, userID string, pref CardPref) (CardPref, error) {
	return UpsertCardPrefs(ctx, t.db, userID, pref)
}

// MarkTransactionOwner define se uma compra em cartão de terceiro é do usuário (is_mine).
func (t *FinanceADKToolsV3) MarkTransactionOwner(ctx context.Context, userID, txID string, isMine bool) (ActionCardDiff, error) {
	err := UpdateEnrichedTransactionPrefs(ctx, t.db, userID, txID, TransactionPatch{IsMine: &isMine})
	if err != nil {
		return ActionCardDiff{}, err
	}
	label := "marcada como de terceiro (fora do Saldo livre)"
	if isMine {
		label = "marcada como sua (incluída no Saldo livre)"
	}
	summary := fmt.Sprintf("Compra %s", label)
	_, _ = RecordFinanceActionUndo(ctx, t.db, userID, "finance_tx_owner_updated", "Dono da compra atualizado", summary, map[string]any{"tx_id": txID, "is_mine": !isMine}, map[string]any{"tx_id": txID, "is_mine": isMine})
	return ActionCardDiff{
		Entity:   "transaction",
		EntityID: txID,
		Summary:  summary,
		After:    map[string]any{"is_mine": isMine},
	}, nil
}

// QueueExpense adiciona um gasto rápido na fila "Para revisar" (merge automático com Pluggy).
func (t *FinanceADKToolsV3) QueueExpense(ctx context.Context, userID, source, description, categoryPT, accountHint, scope string, amountCents int64) (PendingReviewItem, error) {
	return EnqueuePendingReview(ctx, t.db, userID, PendingReviewItem{
		Source:         source,
		RawDescription: description,
		AmountCents:    amountCents,
		CategoryPT:     categoryPT,
		AccountHint:    accountHint,
		SpaceScope:     scope,
	})
}

// ResolveReview confirma ou descarta um item da fila "Para revisar".
func (t *FinanceADKToolsV3) ResolveReview(ctx context.Context, userID, id, action, categoryPT string) error {
	return ResolvePendingReview(ctx, t.db, userID, id, action, categoryPT)
}

// EditTransaction edita metadados editáveis pelo Vito (categoria, escopo PF/PJ, is_mine, tax_deductible).
func (t *FinanceADKToolsV3) EditTransaction(ctx context.Context, userID, txID string, patch TransactionPatch) (ActionCardDiff, error) {
	var oldCat, oldScope string
	var oldMine, oldTax int
	_ = t.db.QueryRowContext(ctx, `
		SELECT category_pt, space_scope, is_mine, tax_deductible
		FROM enriched_transactions WHERE user_id = ? AND pluggy_tx_id = ?
	`, userID, txID).Scan(&oldCat, &oldScope, &oldMine, &oldTax)

	if err := UpdateEnrichedTransactionPrefs(ctx, t.db, userID, txID, patch); err != nil {
		return ActionCardDiff{}, err
	}
	after := map[string]any{}
	if patch.CategoryPT != nil {
		after["category_pt"] = *patch.CategoryPT
	}
	if patch.SpaceScope != nil {
		after["space_scope"] = normalizeSpaceScope(*patch.SpaceScope, false)
	}
	if patch.IsMine != nil {
		after["is_mine"] = *patch.IsMine
	}
	if patch.TaxDeductible != nil {
		after["tax_deductible"] = *patch.TaxDeductible
	}
	before := map[string]any{
		"category_pt":    oldCat,
		"space_scope":    oldScope,
		"is_mine":        oldMine == 1,
		"tax_deductible": oldTax == 1,
	}
	_, _ = RecordFinanceActionUndo(ctx, t.db, userID, "finance_tx_edited", "Lançamento editado", "Lançamento atualizado", before, after)
	return ActionCardDiff{
		Entity:   "transaction",
		EntityID: txID,
		Summary:  "Lançamento atualizado",
		Before:   before,
		After:    after,
	}, nil
}

// UpsertBudgetAlert cria ou atualiza um alerta de teto por categoria em linguagem natural.
func (t *FinanceADKToolsV3) UpsertBudgetAlert(ctx context.Context, userID, categoryPT string, limitCents int64, warnAtPct int) (BudgetAlert, error) {
	return UpsertBudgetAlert(ctx, t.db, userID, categoryPT, limitCents, warnAtPct)
}

// ManageGoal executa create/list/update/delete/emergency_suggestion em metas financeiras.
func (t *FinanceADKToolsV3) ManageGoal(ctx context.Context, userID, action string, goal FinanceGoal) (any, error) {
	switch strings.ToLower(strings.TrimSpace(action)) {
	case "create":
		return CreateGoal(ctx, t.db, userID, goal)
	case "list", "":
		return ListGoals(ctx, t.db, userID, time.Now().UTC())
	case "delete":
		return map[string]string{"status": "deleted"}, DeleteGoal(ctx, t.db, userID, goal.ID)
	case "emergency_suggestion":
		return SuggestEmergencyFund(ctx, t.db, userID, time.Now().UTC())
	case "update":
		patch := map[string]any{}
		if goal.Title != "" {
			patch["title"] = goal.Title
		}
		if goal.TargetCents > 0 {
			patch["target_cents"] = goal.TargetCents
		}
		if goal.CurrentCents >= 0 {
			patch["current_cents"] = goal.CurrentCents
		}
		if goal.TargetDate != "" {
			patch["target_date"] = goal.TargetDate
		}
		if goal.Status != "" {
			patch["status"] = goal.Status
		}
		return map[string]string{"status": "updated"}, UpdateGoal(ctx, t.db, userID, goal.ID, patch)
	default:
		return nil, fmt.Errorf("action inválida: %s", action)
	}
}

// GetRetrospective retorna a retrospectiva mensal (YYYY-MM) ou anual (YYYY) com total dedutível.
func (t *FinanceADKToolsV3) GetRetrospective(ctx context.Context, userID, period, scope string) (RetrospectiveReport, error) {
	return BuildRetrospective(ctx, t.db, userID, period, scope, time.Now().UTC())
}
