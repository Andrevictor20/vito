package finance

import (
	"context"
	"database/sql"
	"errors"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/google/uuid"
)

var (
	reBarcodeDigits = regexp.MustCompile(`\b\d{5}[\s.]?\d{5}\s?\d{5}[\s.]?\d{6}\s?\d{5}[\s.]?\d{6}\s?\d\s?\d{14}\b|\b\d{47,48}\b`)
	rePixPayload    = regexp.MustCompile(`000201[0-9A-Za-zÀ-ÿ\.\-\_\@\*\+\/\=\s]{20,}`)
	reMoneyBRL      = regexp.MustCompile(`R\$\s*([\d\.]+,\d{2})`)
	reDateBR        = regexp.MustCompile(`\b(\d{2})/(\d{2})/(\d{4})\b`)
)

func (r *sqliteFinanceProRepo) ListPayableBills(ctx context.Context, userID, statusFilter string) ([]domain.FinancePayableBill, error) {
	query := `
		SELECT id, user_id, title, COALESCE(issuer_name,''), amount, due_date,
		       COALESCE(barcode_line,''), COALESCE(pix_copy_paste,''), COALESCE(category,'Contas'),
		       source, COALESCE(source_ref_id,''), status, COALESCE(matched_transaction_id,''),
		       COALESCE(recurrence_hint,''), created_at, updated_at
		FROM finance_payable_bills
		WHERE user_id = ?
	`
	args := []any{userID}
	if s := strings.ToUpper(strings.TrimSpace(statusFilter)); s != "" && s != "ALL" {
		query += ` AND status = ?`
		args = append(args, s)
	}
	query += ` ORDER BY CASE status WHEN 'OVERDUE' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END, due_date ASC`

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.FinancePayableBill
	for rows.Next() {
		var b domain.FinancePayableBill
		if err := rows.Scan(
			&b.ID, &b.UserID, &b.Title, &b.IssuerName, &b.Amount, &b.DueDate,
			&b.BarcodeLine, &b.PixCopyPaste, &b.Category, &b.Source, &b.SourceRefID,
			&b.Status, &b.MatchedTransactionID, &b.RecurrenceHint, &b.CreatedAt, &b.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (r *sqliteFinanceProRepo) UpsertPayableBill(ctx context.Context, userID string, in domain.FinancePayableBill) (*domain.FinancePayableBill, error) {
	title := SanitizeFinancialDescription(in.Title)
	if strings.TrimSpace(userID) == "" || title == "" || in.Amount <= 0 || strings.TrimSpace(in.DueDate) == "" {
		return nil, domain.ErrFinanceInvalidPayload
	}
	now := time.Now().UTC()
	if in.ID == "" {
		in.ID = uuid.NewString()
	}
	if in.CreatedAt.IsZero() {
		in.CreatedAt = now
	}
	in.UpdatedAt = now
	in.UserID = userID
	in.Title = title
	in.IssuerName = SanitizeFinancialDescription(in.IssuerName)
	if in.Source == "" {
		in.Source = "MANUAL"
	}
	if in.Category == "" {
		in.Category = "Contas"
	}
	if in.Status == "" {
		in.Status = "PENDING"
		if in.DueDate < now.Format("2006-01-02") {
			in.Status = "OVERDUE"
		}
	}

	err := database.ExecuteQueuedWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO finance_payable_bills (
				id, user_id, title, issuer_name, amount, due_date,
				barcode_line, pix_copy_paste, category, source, source_ref_id,
				status, matched_transaction_id, recurrence_hint, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				title = excluded.title,
				issuer_name = excluded.issuer_name,
				amount = excluded.amount,
				due_date = excluded.due_date,
				barcode_line = excluded.barcode_line,
				pix_copy_paste = excluded.pix_copy_paste,
				category = excluded.category,
				status = excluded.status,
				matched_transaction_id = excluded.matched_transaction_id,
				recurrence_hint = excluded.recurrence_hint,
				updated_at = excluded.updated_at
			WHERE finance_payable_bills.user_id = excluded.user_id
		`, in.ID, in.UserID, in.Title, in.IssuerName, in.Amount, in.DueDate,
			strings.TrimSpace(in.BarcodeLine), strings.TrimSpace(in.PixCopyPaste),
			in.Category, in.Source, in.SourceRefID, in.Status,
			nullIfEmpty(in.MatchedTransactionID), in.RecurrenceHint, in.CreatedAt, in.UpdatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	_, _ = r.ReconcilePayableBills(ctx, userID)
	return &in, nil
}

func (r *sqliteFinanceProRepo) DeletePayableBill(ctx context.Context, userID, billID string) error {
	rows, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, `DELETE FROM finance_payable_bills WHERE user_id = ? AND id = ?`, userID, billID)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrFinanceInvalidPayload
	}
	return nil
}

func (r *sqliteFinanceProRepo) MarkPayableBillPaid(ctx context.Context, userID, billID, matchedTxID string) error {
	rows, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return r.db.ExecContext(ctx, `
			UPDATE finance_payable_bills
			SET status = 'PAID',
			    matched_transaction_id = COALESCE(NULLIF(?, ''), matched_transaction_id),
			    updated_at = ?
			WHERE user_id = ? AND id = ?
		`, matchedTxID, time.Now().UTC(), userID, billID)
	})
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrFinanceInvalidPayload
	}
	return nil
}

// ReconcilePayableBills vincula boletos pendentes a débitos compatíveis (±1% valor, ±5 dias).
func (r *sqliteFinanceProRepo) ReconcilePayableBills(ctx context.Context, userID string) (int, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, amount, due_date
		FROM finance_payable_bills
		WHERE user_id = ? AND status IN ('PENDING', 'OVERDUE')
	`, userID)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	type pending struct {
		id, due string
		amount  float64
	}
	var list []pending
	for rows.Next() {
		var p pending
		if sErr := rows.Scan(&p.id, &p.amount, &p.due); sErr == nil {
			list = append(list, p)
		}
	}
	if len(list) == 0 {
		return 0, nil
	}

	reconciled := 0
	for _, p := range list {
		dueTime, pErr := time.Parse("2006-01-02", p.due)
		if pErr != nil {
			continue
		}
		minAmt := p.amount * 0.99
		maxAmt := p.amount * 1.01
		from := dueTime.AddDate(0, 0, -5).UTC()
		to := dueTime.AddDate(0, 0, 6).UTC()

		var txID string
		qErr := r.db.QueryRowContext(ctx, `
			SELECT id
			FROM finance_transactions
			WHERE user_id = ? AND amount < 0
			  AND COALESCE(exclude_from_totals, 0) = 0
			  AND ABS(amount) >= ? AND ABS(amount) <= ?
			  AND occurred_at >= ? AND occurred_at <= ?
			ORDER BY ABS(ABS(amount) - ?) ASC
			LIMIT 1
		`, userID, minAmt, maxAmt, from, to, p.amount).Scan(&txID)
		if errors.Is(qErr, sql.ErrNoRows) || txID == "" {
			continue
		}
		if err := r.MarkPayableBillPaid(ctx, userID, p.id, txID); err == nil {
			reconciled++
		}
	}
	return reconciled, nil
}

// ParsePayableBillFromText extrai título, valor, vencimento e linha digitável/Pix de texto de e-mail ou WhatsApp.
func ParsePayableBillFromText(subject, body, source, sourceRefID string) (domain.FinancePayableBill, bool) {
	cleanSub := SanitizeFinancialDescription(subject)
	cleanBody := SanitizeFinancialDescription(body)
	combined := cleanSub + " " + cleanBody

	var amount float64
	if m := reMoneyBRL.FindStringSubmatch(combined); len(m) > 1 {
		numStr := strings.ReplaceAll(strings.ReplaceAll(m[1], ".", ""), ",", ".")
		if parsed, err := strconv.ParseFloat(numStr, 64); err == nil {
			amount = math.Round(parsed*100) / 100
		}
	}

	dueDate := time.Now().UTC().AddDate(0, 0, 5).Format("2006-01-02")
	if dm := reDateBR.FindStringSubmatch(combined); len(dm) == 4 {
		candidate := dm[3] + "-" + dm[2] + "-" + dm[1]
		if _, err := time.Parse("2006-01-02", candidate); err == nil {
			dueDate = candidate
		}
	}

	barcode := ""
	if bm := reBarcodeDigits.FindString(combined); bm != "" {
		barcode = strings.Join(strings.Fields(strings.ReplaceAll(bm, ".", "")), "")
	}
	pix := ""
	if pm := rePixPayload.FindString(combined); pm != "" {
		pix = strings.TrimSpace(pm)
	}

	title := cleanSub
	if title == "" {
		title = "Boleto"
	}
	if amount <= 0 && barcode == "" && pix == "" {
		return domain.FinancePayableBill{}, false
	}
	if amount <= 0 {
		amount = 1
	}

	src := strings.ToUpper(strings.TrimSpace(source))
	if src == "" {
		src = "MANUAL"
	}
	return domain.FinancePayableBill{
		Title:        title,
		Amount:       amount,
		DueDate:      dueDate,
		BarcodeLine:  barcode,
		PixCopyPaste: pix,
		Source:       src,
		SourceRefID:  strings.TrimSpace(sourceRefID),
		Category:     "Contas",
	}, true
}

// IngestScannedBills persiste boletos extraídos do Gmail/WhatsApp de forma idempotente e sanitizada (F9).
func (r *sqliteFinanceProRepo) IngestScannedBills(ctx context.Context, userID, source string, bills []domain.ScannedBill) (int, error) {
	if len(bills) == 0 || userID == "" {
		return 0, nil
	}
	src := strings.ToUpper(strings.TrimSpace(source))
	if src == "" {
		src = "GMAIL"
	}
	created := 0
	now := time.Now().UTC()

	for _, sb := range bills {
		if sb.AmountBRL <= 0 && strings.TrimSpace(sb.Barcode) == "" {
			continue
		}
		refID := strings.TrimSpace(sb.MessageID)
		if refID != "" {
			var existing string
			if r.db.QueryRowContext(ctx, `
				SELECT id FROM finance_payable_bills
				WHERE user_id = ? AND source = ? AND source_ref_id = ?
			`, userID, src, refID).Scan(&existing) == nil && existing != "" {
				continue
			}
		}

		title := SanitizeFinancialDescription(sb.Subject)
		issuer := SanitizeFinancialDescription(sb.Beneficiary)
		if title == "" {
			title = issuer
		}
		if title == "" {
			title = "Boleto"
		}
		due := now.AddDate(0, 0, 5).Format("2006-01-02")
		if sb.DueDate != nil && !sb.DueDate.IsZero() {
			due = sb.DueDate.UTC().Format("2006-01-02")
		}
		amt := sb.AmountBRL
		if amt <= 0 {
			amt = 1
		}

		if _, err := r.UpsertPayableBill(ctx, userID, domain.FinancePayableBill{
			Title:       title,
			IssuerName:  issuer,
			Amount:      math.Round(amt*100) / 100,
			DueDate:     due,
			BarcodeLine: strings.TrimSpace(sb.Barcode),
			Category:    "Contas",
			Source:      src,
			SourceRefID: refID,
			Status:      "PENDING",
		}); err == nil {
			created++
		}
	}

	if created > 0 {
		_, _ = r.ReconcilePayableBills(ctx, userID)
		_, _ = r.ProjectToAgenda(ctx, userID, now)
	}
	return created, nil
}
