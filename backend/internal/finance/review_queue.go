package finance

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

// PendingReviewItem representa um lançamento rápido na fila "Para revisar".
type PendingReviewItem struct {
	ID                string `json:"id"`
	UserID            string `json:"user_id"`
	Source            string `json:"source"` // "voice" | "chat" | "share_sheet" | "android_notif"
	RawDescription    string `json:"raw_description"`
	MerchantClean     string `json:"merchant_clean"`
	AmountCents       int64  `json:"amount_cents"`
	CategoryPT        string `json:"category_pt"`
	OccurredAt        string `json:"occurred_at"`
	AccountHint       string `json:"account_hint,omitempty"`
	SpaceScope        string `json:"space_scope"`
	Status            string `json:"status"` // "pending" | "confirmed" | "merged" | "dismissed"
	MatchedPluggyTxID string `json:"matched_pluggy_tx_id,omitempty"`
	CreatedAt         string `json:"created_at"`
}

// EnqueuePendingReview adiciona um lançamento rápido na fila "Para revisar".
func EnqueuePendingReview(ctx context.Context, db *sql.DB, userID string, item PendingReviewItem) (PendingReviewItem, error) {
	if item.AmountCents <= 0 {
		return item, fmt.Errorf("amount_cents deve ser maior que zero")
	}
	if strings.TrimSpace(item.RawDescription) == "" {
		return item, fmt.Errorf("raw_description obrigatório")
	}
	src := strings.ToLower(strings.TrimSpace(item.Source))
	switch src {
	case "voice", "chat", "share_sheet", "android_notif":
	default:
		src = "chat"
	}
	if strings.TrimSpace(item.MerchantClean) == "" {
		item.MerchantClean = CleanMerchantNamePTBR(item.RawDescription)
	}
	if strings.TrimSpace(item.CategoryPT) == "" {
		item.CategoryPT = MapCategoryClosedPTBR("", item.MerchantClean)
	}
	if strings.TrimSpace(item.OccurredAt) == "" {
		item.OccurredAt = time.Now().UTC().Format(time.RFC3339)
	}
	item.ID = "rev_" + uuid.NewString()
	item.UserID = userID
	item.Source = src
	item.SpaceScope = normalizeSpaceScope(item.SpaceScope, false)
	item.Status = "pending"
	item.CreatedAt = time.Now().UTC().Format(time.RFC3339)

	_, err := db.ExecContext(ctx, `
		INSERT INTO finance_pending_reviews (
			id, user_id, source, raw_description, merchant_clean, amount_cents,
			category_pt, occurred_at, account_hint, space_scope, status, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, item.ID, item.UserID, item.Source, item.RawDescription, item.MerchantClean, item.AmountCents,
		item.CategoryPT, item.OccurredAt, item.AccountHint, item.SpaceScope, item.Status, item.CreatedAt)
	return item, err
}

// ListPendingReviews lista itens da fila "Para revisar" (padrão: status='pending').
func ListPendingReviews(ctx context.Context, db *sql.DB, userID, status string) ([]PendingReviewItem, error) {
	if strings.TrimSpace(status) == "" {
		status = "pending"
	}
	rows, err := db.QueryContext(ctx, `
		SELECT id, user_id, source, raw_description, merchant_clean, amount_cents,
		       category_pt, occurred_at, COALESCE(account_hint, ''), space_scope,
		       status, COALESCE(matched_pluggy_tx_id, ''), created_at
		FROM finance_pending_reviews
		WHERE user_id = ? AND status = ?
		ORDER BY occurred_at DESC
	`, userID, status)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PendingReviewItem{}
	for rows.Next() {
		var it PendingReviewItem
		if err := rows.Scan(
			&it.ID, &it.UserID, &it.Source, &it.RawDescription, &it.MerchantClean, &it.AmountCents,
			&it.CategoryPT, &it.OccurredAt, &it.AccountHint, &it.SpaceScope,
			&it.Status, &it.MatchedPluggyTxID, &it.CreatedAt,
		); err != nil {
			continue
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

// ResolvePendingReview confirma, altera categoria ou descarta um item da fila.
func ResolvePendingReview(ctx context.Context, db *sql.DB, userID, id, action, categoryPT string) error {
	var status string
	switch strings.ToLower(strings.TrimSpace(action)) {
	case "confirm", "confirmed":
		status = "confirmed"
	case "dismiss", "dismissed", "discard":
		status = "dismissed"
	default:
		return fmt.Errorf("action inválida: use confirm ou dismiss")
	}
	if strings.TrimSpace(categoryPT) != "" {
		_, err := db.ExecContext(ctx, `
			UPDATE finance_pending_reviews
			SET status = ?, category_pt = ?
			WHERE user_id = ? AND id = ?
		`, status, strings.TrimSpace(categoryPT), userID, id)
		return err
	}
	_, err := db.ExecContext(ctx, `
		UPDATE finance_pending_reviews
		SET status = ?
		WHERE user_id = ? AND id = ?
	`, status, userID, id)
	return err
}

// MergePendingReviewsWithPluggy vincula automaticamente itens pendentes às transações Pluggy
// equivalentes (mesmo valor ±1 centavo, janela ≤ 72h e merchant compatível), preservando a
// categoria revisada pelo usuário e evitando duplicidade.
func MergePendingReviewsWithPluggy(ctx context.Context, db *sql.DB, userID string) (int, error) {
	pending, err := ListPendingReviews(ctx, db, userID, "pending")
	if err != nil || len(pending) == 0 {
		return 0, err
	}

	txRows, err := db.QueryContext(ctx, `
		SELECT pluggy_tx_id, date, amount_cents, merchant_clean
		FROM enriched_transactions
		WHERE user_id = ? AND flow_type = 'expense'
	`, userID)
	if err != nil {
		return 0, err
	}
	type pluggyCandidate struct {
		id       string
		at       time.Time
		cents    int64
		merchant string
	}
	var candidates []pluggyCandidate
	for txRows.Next() {
		var c pluggyCandidate
		var dateStr string
		if err := txRows.Scan(&c.id, &dateStr, &c.cents, &c.merchant); err != nil {
			continue
		}
		c.at = parseFlexibleTime(dateStr)
		c.cents = absInt64(c.cents)
		candidates = append(candidates, c)
	}
	_ = txRows.Close()

	used := map[string]bool{}
	merged := 0
	for _, it := range pending {
		itTime := parseFlexibleTime(it.OccurredAt)
		for _, c := range candidates {
			if used[c.id] {
				continue
			}
			if absDiff(c.cents, absInt64(it.AmountCents)) > 1 {
				continue
			}
			if !itTime.IsZero() && !c.at.IsZero() && absDuration(c.at.Sub(itTime)) > 72*time.Hour {
				continue
			}
			if !merchantsCompatible(it.MerchantClean, c.merchant) && !merchantsCompatible(it.RawDescription, c.merchant) {
				continue
			}
			used[c.id] = true
			if _, err := db.ExecContext(ctx, `
				UPDATE enriched_transactions
				SET category_pt = ?, space_scope = ?, updated_at = ?
				WHERE user_id = ? AND pluggy_tx_id = ?
			`, it.CategoryPT, it.SpaceScope, time.Now().UTC().Format(time.RFC3339), userID, c.id); err != nil {
				continue
			}
			if _, err := db.ExecContext(ctx, `
				UPDATE finance_pending_reviews
				SET status = 'merged', matched_pluggy_tx_id = ?
				WHERE user_id = ? AND id = ?
			`, c.id, userID, it.ID); err != nil {
				continue
			}
			merged++
			break
		}
	}
	return merged, nil
}

func merchantsCompatible(a, b string) bool {
	na := normalizeMerchantToken(a)
	nb := normalizeMerchantToken(b)
	if na == "" || nb == "" {
		return false
	}
	if strings.Contains(na, nb) || strings.Contains(nb, na) {
		return true
	}
	// Casos comuns abreviados de fatura brasileira (ex.: "IFD*BURGER" ↔ "iFood").
	aliasGroups := [][]string{
		{"ifd", "ifood"},
		{"ubr", "uber"},
		{"mp ", "mercadopago", "mercadolivre", "ml "},
		{"amzn", "amazon"},
		{"99*", "99app", "99pop", "99food"},
		{"nflx", "netflix"},
		{"sptfy", "spotify"},
	}
	for _, grp := range aliasGroups {
		ha, hb := false, false
		for _, tok := range grp {
			if strings.Contains(na, tok) {
				ha = true
			}
			if strings.Contains(nb, tok) {
				hb = true
			}
		}
		if ha && hb {
			return true
		}
	}
	return false
}

func normalizeMerchantToken(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	repl := strings.NewReplacer("*", " ", "-", " ", "_", " ", ".", " ", "/", " ")
	s = repl.Replace(s)
	return strings.Join(strings.Fields(s), " ")
}
