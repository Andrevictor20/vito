package finance

import (
	"context"
	"database/sql"
	"strings"
	"time"
)

// GmailReceiptCandidate representa um recibo extraído do Gmail para cruzamento com compras genéricas.
type GmailReceiptCandidate struct {
	StoreHint   string
	ItemSummary string
	AmountCents int64
	OccurredAt  time.Time
}

var genericMarketplaceTokens = []string{
	"amazon",
	"mercado livre",
	"mercadolivre",
	"magalu",
	"magazine luiza",
	"shopee",
}

func isGenericMarketplace(merchantClean string) bool {
	ml := strings.ToLower(strings.TrimSpace(merchantClean))
	for _, tok := range genericMarketplaceTokens {
		if strings.Contains(ml, tok) {
			return true
		}
	}
	return false
}

// EnrichTransactionsWithReceipts cruza compras genéricas (Amazon, ML, Magalu, Shopee)
// com recibos do Gmail em até 24h e mesmo valor (±1 centavo), gravando receipt_summary.
func EnrichTransactionsWithReceipts(ctx context.Context, db *sql.DB, userID string, receipts []GmailReceiptCandidate) (int, error) {
	if len(receipts) == 0 {
		return 0, nil
	}
	rows, err := db.QueryContext(ctx, `
		SELECT pluggy_tx_id, merchant_clean, net_amount_cents, date
		FROM enriched_transactions
		WHERE user_id = ? AND flow_type = 'expense' AND (receipt_summary IS NULL OR receipt_summary = '')
	`, userID)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	type candidate struct {
		id       string
		merchant string
		cents    int64
		at       time.Time
	}
	var txs []candidate
	for rows.Next() {
		var c candidate
		var dateStr string
		if err := rows.Scan(&c.id, &c.merchant, &c.cents, &dateStr); err != nil {
			return 0, err
		}
		if !isGenericMarketplace(c.merchant) {
			continue
		}
		c.at = parseFlexibleTime(dateStr)
		txs = append(txs, c)
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}

	updated := 0
	for _, tx := range txs {
		for _, r := range receipts {
			if strings.TrimSpace(r.ItemSummary) == "" {
				continue
			}
			if absDiff(tx.cents, r.AmountCents) > 1 {
				continue
			}
			if !tx.at.IsZero() && !r.OccurredAt.IsZero() && absDuration(tx.at.Sub(r.OccurredAt)) > 24*time.Hour {
				continue
			}
			if _, err := db.ExecContext(ctx, `
				UPDATE enriched_transactions SET receipt_summary = ? WHERE pluggy_tx_id = ? AND user_id = ?
			`, strings.TrimSpace(r.ItemSummary), tx.id, userID); err != nil {
				return updated, err
			}
			updated++
			break
		}
	}
	return updated, nil
}
