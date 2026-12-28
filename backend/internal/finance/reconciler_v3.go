package finance

import (
	"context"
	"database/sql"
	"time"
)

// EnsureEnrichedTransactions garante que usuários com finance_transactions já sincronizadas
// tenham enriched_transactions atualizadas antes de consultar projeções ou retrospectiva.
func EnsureEnrichedTransactions(ctx context.Context, db *sql.DB, userID string, now time.Time) {
	if db == nil || userID == "" {
		return
	}
	var enrCount, rawCount int
	_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM enriched_transactions WHERE user_id = ?`, userID).Scan(&enrCount)
	_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM finance_transactions WHERE user_id = ?`, userID).Scan(&rawCount)
	if rawCount == 0 || (enrCount > 0 && enrCount >= rawCount) {
		return
	}
	_, _ = ReconcileUserWindow(ctx, db, userID, ReconcileOptions{
		WindowDays: 365,
		Now:        now,
	})
}

// PostReconcileV3Hook executa as etapas pós-reconciliação do Plano 07:
// 1. Extração determinística de parcelas em enriched_transactions (preservando Pluggy quando presente).
// 2. Exclusão de compras não marcadas como is_mine em cartões de terceiro.
// 3. Merge automático da fila "Para revisar" com transações Pluggy (≤ 72h, ±1 centavo).
// 4. Avaliação deduplicada de alertas de teto (80% / 100%).
func PostReconcileV3Hook(ctx context.Context, db *sql.DB, userID string, now time.Time) ([]BudgetAlertTrigger, int, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	// 1. Preenche installment_current / installment_total / installment_group_id quando ainda vazio.
	rows, err := db.QueryContext(ctx, `
		SELECT e.pluggy_tx_id, e.merchant_clean, COALESCE(t.description, ''),
		       COALESCE(t.installment_number, 0), COALESCE(t.total_installments, 0)
		FROM enriched_transactions e
		LEFT JOIN finance_transactions t ON t.pluggy_transaction_id = e.pluggy_tx_id AND t.user_id = e.user_id
		WHERE e.user_id = ? AND (e.installment_total IS NULL OR e.installment_total = 0)
	`, userID)
	if err == nil {
		type instUpdate struct {
			id      string
			cur     int
			tot     int
			groupID string
		}
		var updates []instUpdate
		for rows.Next() {
			var id, merchant, desc string
			var pc, pt int
			if err := rows.Scan(&id, &merchant, &desc, &pc, &pt); err != nil {
				continue
			}
			if parsed, ok := ParseInstallmentPTBR(desc, merchant, pc, pt); ok {
				updates = append(updates, instUpdate{id: id, cur: parsed.Current, tot: parsed.Total, groupID: parsed.GroupID})
			}
		}
		_ = rows.Close()
		for _, u := range updates {
			_, _ = db.ExecContext(ctx, `
				UPDATE enriched_transactions
				SET installment_current = ?, installment_total = ?, installment_group_id = ?
				WHERE user_id = ? AND pluggy_tx_id = ?
			`, u.cur, u.tot, u.groupID, userID, u.id)
		}
	}

	// 2. Cartão de terceiro: compras não marcadas explicitamente como is_mine ficam fora do Saldo livre.
	prefs, _ := ListCardPrefs(ctx, db, userID)
	for accID, p := range prefs {
		if !p.IsThirdPartyCard {
			continue
		}
		_, _ = db.ExecContext(ctx, `
			UPDATE enriched_transactions
			SET flow_type = ?, net_amount_cents = 0, is_mine = 0
			WHERE user_id = ? AND account_id = ? AND is_mine != 1 AND flow_type = 'expense'
		`, FlowThirdPartyExcluded, userID, accID)
	}

	// 3. Merge automático da fila "Para revisar".
	merged, _ := MergePendingReviewsWithPluggy(ctx, db, userID)

	// 4. Alertas de teto (80% / 100%).
	triggers, err := EvaluateBudgetAlerts(ctx, db, userID, now)
	return triggers, merged, err
}
