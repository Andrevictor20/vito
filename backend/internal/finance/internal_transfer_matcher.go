package finance

import (
	"context"
	"database/sql"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

type rawTransferCandidate struct {
	id         string
	accountID  string
	accType    string
	amount     float64
	desc       string
	occurredAt time.Time
	excluded   bool
}

// MatchInternalTransfers detecta pares de transferência entre contas próprias (±48h)
// e pagamentos de fatura (BANK débito -> CREDIT crédito em ±72h), evitando dupla contagem (F1).
func MatchInternalTransfers(ctx context.Context, db *sql.DB, userID string) (int, error) {
	if db == nil || strings.TrimSpace(userID) == "" {
		return 0, nil
	}

	rows, err := db.QueryContext(ctx, `
		SELECT t.id, COALESCE(t.account_id, ''), COALESCE(a.account_type, 'BANK'),
		       t.amount, LOWER(COALESCE(t.description, '') || ' ' || COALESCE(t.clean_merchant_name, '')),
		       t.occurred_at, COALESCE(t.exclude_from_totals, 0)
		FROM finance_transactions t
		LEFT JOIN finance_accounts a ON a.id = t.account_id
		WHERE t.user_id = ?
		  AND COALESCE(t.linked_transaction_id, '') = ''
		  AND COALESCE(t.is_internal_transfer, 0) = 0
		ORDER BY t.occurred_at ASC
	`, userID)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	var items []rawTransferCandidate
	for rows.Next() {
		var c rawTransferCandidate
		var exInt int
		if sErr := rows.Scan(&c.id, &c.accountID, &c.accType, &c.amount, &c.desc, &c.occurredAt, &exInt); sErr != nil {
			continue
		}
		c.excluded = exInt != 0
		if c.accountID == "" || math.Abs(c.amount) < 0.01 {
			continue
		}
		items = append(items, c)
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}

	used := make(map[string]bool, len(items))
	type pair struct{ outID, inID string }
	var matched []pair

	for i := 0; i < len(items); i++ {
		a := items[i]
		if used[a.id] || a.amount >= 0 {
			continue
		}
		bestIdx := -1
		bestScore := -1
		for j := 0; j < len(items); j++ {
			if i == j {
				continue
			}
			b := items[j]
			if used[b.id] || b.amount <= 0 || a.accountID == b.accountID {
				continue
			}
			if math.Abs(a.amount+b.amount) > 0.01 {
				continue
			}
			delta := math.Abs(b.occurredAt.Sub(a.occurredAt).Hours())

			isBillPay := a.accType == "BANK" && b.accType == "CREDIT" && delta <= 72 && looksLikeBillPayment(a.desc, b.desc)
			isSameOwnerTransfer := a.accType == "BANK" && b.accType == "BANK" && delta <= 48

			if !isBillPay && !isSameOwnerTransfer {
				continue
			}
			score := 1
			if isBillPay {
				score = 4
			} else if looksLikeTransferKeyword(a.desc) || looksLikeTransferKeyword(b.desc) {
				score = 3
			}
			if score > bestScore {
				bestScore = score
				bestIdx = j
			}
		}
		if bestIdx >= 0 {
			b := items[bestIdx]
			used[a.id] = true
			used[b.id] = true
			matched = append(matched, pair{outID: a.id, inID: b.id})
		}
	}

	// Fallback determinístico: pagamento de fatura sem par exato ou crédito em cartão que é pagamento de fatura.
	var singleExcluded []string
	hasCreditAccount := false
	for _, it := range items {
		if it.accType == "CREDIT" {
			hasCreditAccount = true
			break
		}
	}
	for _, it := range items {
		if used[it.id] || it.excluded {
			continue
		}
		if it.accType == "CREDIT" && it.amount > 0 && IsBillPaymentKeyword(it.desc, "") {
			singleExcluded = append(singleExcluded, it.id)
			continue
		}
		if hasCreditAccount && it.accType == "BANK" && it.amount < 0 && IsBillPaymentKeyword(it.desc, "") {
			singleExcluded = append(singleExcluded, it.id)
			continue
		}
	}

	if len(matched) == 0 && len(singleExcluded) == 0 {
		return 0, nil
	}

	err = database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		stmt, prepErr := tx.PrepareContext(ctx, `
			UPDATE finance_transactions
			SET is_internal_transfer = 1,
			    exclude_from_totals = 1,
			    linked_transaction_id = ?
			WHERE user_id = ? AND id = ?
		`)
		if prepErr != nil {
			return prepErr
		}
		defer stmt.Close()

		for _, p := range matched {
			if _, e := stmt.ExecContext(ctx, p.inID, userID, p.outID); e != nil {
				return e
			}
			if _, e := stmt.ExecContext(ctx, p.outID, userID, p.inID); e != nil {
				return e
			}
		}
		if len(singleExcluded) > 0 {
			singleStmt, singleErr := tx.PrepareContext(ctx, `
				UPDATE finance_transactions
				SET is_internal_transfer = 1,
				    exclude_from_totals = 1
				WHERE user_id = ? AND id = ?
			`)
			if singleErr != nil {
				return singleErr
			}
			defer singleStmt.Close()
			for _, id := range singleExcluded {
				if _, e := singleStmt.ExecContext(ctx, userID, id); e != nil {
					return e
				}
			}
		}
		return tx.Commit()
	})
	if err != nil {
		return 0, err
	}
	return len(matched) + len(singleExcluded), nil
}

func looksLikeTransferKeyword(desc string) bool {
	for _, kw := range []string{"pix", "ted", "doc", "transf", "mesma titularidade", "entre contas"} {
		if strings.Contains(desc, kw) {
			return true
		}
	}
	return false
}

func looksLikeBillPayment(debitDesc, creditDesc string) bool {
	combined := debitDesc + " " + creditDesc
	for _, kw := range []string{"fatura", "cartao", "cartão", "pagamento efetuado", "pgto", "bill payment", "credito"} {
		if strings.Contains(combined, kw) {
			return true
		}
	}
	return false
}
