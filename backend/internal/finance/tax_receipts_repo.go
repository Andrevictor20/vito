package finance

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/google/uuid"
)

func resolveReceiptsBaseDir(db *sql.DB) string {
	var dbFile string
	rows, err := db.Query(`PRAGMA database_list`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var seq int
			var name, file string
			if sErr := rows.Scan(&seq, &name, &file); sErr == nil && name == "main" {
				dbFile = file
				break
			}
		}
	}
	if strings.TrimSpace(dbFile) == "" || dbFile == ":memory:" {
		return filepath.Join(os.TempDir(), "vito_finance_receipts")
	}
	return filepath.Join(filepath.Dir(dbFile), "finance_receipts")
}

func mimeToExt(mime string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(strings.Split(mime, ";")[0])) {
	case "image/jpeg", "image/jpg":
		return ".jpg", true
	case "image/png":
		return ".png", true
	case "image/webp":
		return ".webp", true
	case "application/pdf":
		return ".pdf", true
	default:
		return "", false
	}
}

func (r *sqliteFinanceProRepo) SaveReceipt(ctx context.Context, userID, txID, mimeType string, data []byte) (*domain.FinanceReceipt, error) {
	if len(data) == 0 || len(data) > domain.MaxFinanceReceiptBytes {
		return nil, domain.ErrFinanceInvalidPayload
	}
	ext, ok := mimeToExt(mimeType)
	if !ok {
		return nil, domain.ErrFinanceInvalidPayload
	}

	var exists string
	if err := r.db.QueryRowContext(ctx, `SELECT id FROM finance_transactions WHERE user_id = ? AND id = ?`, userID, txID).Scan(&exists); err != nil {
		return nil, domain.ErrFinanceInvalidPayload
	}

	sum := sha256.Sum256(data)
	hashHex := hex.EncodeToString(sum[:])

	var dup domain.FinanceReceipt
	err := r.db.QueryRowContext(ctx, `
		SELECT id, user_id, transaction_id, file_path, mime_type, size_bytes, sha256, created_at
		FROM finance_receipts
		WHERE user_id = ? AND transaction_id = ? AND sha256 = ?
	`, userID, txID, hashHex).Scan(
		&dup.ID, &dup.UserID, &dup.TransactionID, &dup.FilePath, &dup.MimeType, &dup.SizeBytes, &dup.SHA256, &dup.CreatedAt,
	)
	if err == nil {
		return &dup, nil
	}

	id := uuid.NewString()
	userDir := filepath.Join(resolveReceiptsBaseDir(r.db), filepath.Base(userID))
	if mkErr := os.MkdirAll(userDir, 0o700); mkErr != nil {
		return nil, mkErr
	}
	filePath := filepath.Join(userDir, id+ext)
	if wErr := os.WriteFile(filePath, data, 0o600); wErr != nil {
		return nil, wErr
	}

	rec := &domain.FinanceReceipt{
		ID:            id,
		UserID:        userID,
		TransactionID: txID,
		FilePath:      filePath,
		MimeType:      strings.ToLower(strings.TrimSpace(strings.Split(mimeType, ";")[0])),
		SizeBytes:     int64(len(data)),
		SHA256:        hashHex,
		CreatedAt:     time.Now().UTC(),
	}

	if dbErr := database.ExecuteQueuedWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO finance_receipts (id, user_id, transaction_id, file_path, mime_type, size_bytes, sha256, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		`, rec.ID, rec.UserID, rec.TransactionID, rec.FilePath, rec.MimeType, rec.SizeBytes, rec.SHA256, rec.CreatedAt)
		return e
	}); dbErr != nil {
		_ = os.Remove(filePath)
		return nil, dbErr
	}
	return rec, nil
}

func (r *sqliteFinanceProRepo) ListReceipts(ctx context.Context, userID, txID string) ([]domain.FinanceReceipt, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, transaction_id, file_path, mime_type, size_bytes, sha256, created_at
		FROM finance_receipts
		WHERE user_id = ? AND transaction_id = ?
		ORDER BY created_at DESC
	`, userID, txID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []domain.FinanceReceipt
	for rows.Next() {
		var rec domain.FinanceReceipt
		if sErr := rows.Scan(&rec.ID, &rec.UserID, &rec.TransactionID, &rec.FilePath, &rec.MimeType, &rec.SizeBytes, &rec.SHA256, &rec.CreatedAt); sErr == nil {
			out = append(out, rec)
		}
	}
	return out, rows.Err()
}

func (r *sqliteFinanceProRepo) GetReceiptFile(ctx context.Context, userID, receiptID string) (*domain.FinanceReceipt, []byte, error) {
	var rec domain.FinanceReceipt
	err := r.db.QueryRowContext(ctx, `
		SELECT id, user_id, transaction_id, file_path, mime_type, size_bytes, sha256, created_at
		FROM finance_receipts
		WHERE user_id = ? AND id = ?
	`, userID, receiptID).Scan(
		&rec.ID, &rec.UserID, &rec.TransactionID, &rec.FilePath, &rec.MimeType, &rec.SizeBytes, &rec.SHA256, &rec.CreatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil, domain.ErrFinanceInvalidPayload
	}
	if err != nil {
		return nil, nil, err
	}
	raw, rErr := os.ReadFile(rec.FilePath)
	if rErr != nil {
		return nil, nil, rErr
	}
	return &rec, raw, nil
}

func (r *sqliteFinanceProRepo) DeleteReceipt(ctx context.Context, userID, receiptID string) error {
	var filePath string
	err := r.db.QueryRowContext(ctx, `SELECT file_path FROM finance_receipts WHERE user_id = ? AND id = ?`, userID, receiptID).Scan(&filePath)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.ErrFinanceInvalidPayload
	}
	if err != nil {
		return err
	}
	if dbErr := database.ExecuteQueuedWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `DELETE FROM finance_receipts WHERE user_id = ? AND id = ?`, userID, receiptID)
		return e
	}); dbErr != nil {
		return dbErr
	}
	if filePath != "" {
		_ = os.Remove(filePath)
	}
	return nil
}

func (r *sqliteFinanceProRepo) GetTaxSummary(ctx context.Context, userID string, year int) (*domain.FinanceTaxSummary, error) {
	if year < 2000 || year > 2100 {
		year = time.Now().UTC().Year()
	}
	start := time.Date(year, 1, 1, 0, 0, 0, 0, time.UTC)
	end := start.AddDate(1, 0, 0)

	rows, err := r.db.QueryContext(ctx, `
		SELECT t.id, COALESCE(NULLIF(t.clean_merchant_name,''), t.description),
		       t.occurred_at, ABS(t.amount), COALESCE(t.category,''),
		       COALESCE(t.tax_deductible_category,''),
		       (SELECT COUNT(*) FROM finance_receipts fr WHERE fr.transaction_id = t.id AND fr.user_id = t.user_id)
		FROM finance_transactions t
		WHERE t.user_id = ? AND t.amount < 0
		  AND COALESCE(t.exclude_from_totals, 0) = 0
		  AND t.occurred_at >= ? AND t.occurred_at < ?
		ORDER BY t.occurred_at DESC
	`, userID, start, end)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	summary := &domain.FinanceTaxSummary{
		Year:       year,
		Categories: []domain.FinanceTaxCategoryTotal{},
		Items:      []domain.FinanceTaxDeductibleItem{},
	}
	catTotals := map[string]*domain.FinanceTaxCategoryTotal{}

	for rows.Next() {
		var id, desc, cat, explicitTax string
		var occ time.Time
		var amt float64
		var recCount int
		if sErr := rows.Scan(&id, &desc, &occ, &amt, &cat, &explicitTax, &recCount); sErr != nil {
			continue
		}
		taxCat := strings.TrimSpace(explicitTax)
		if taxCat == "" {
			taxCat = suggestTaxCategory(desc, cat)
		}
		if taxCat == "" {
			continue
		}
		item := domain.FinanceTaxDeductibleItem{
			TransactionID: id,
			Description:   desc,
			OccurredAt:    occ.UTC().Format("2006-01-02"),
			Amount:        amt,
			TaxCategory:   taxCat,
			HasReceipt:    recCount > 0,
			ReceiptCount:  recCount,
		}
		summary.Items = append(summary.Items, item)
		summary.TotalDeductible += amt
		if recCount == 0 {
			summary.MissingReceipts++
		}
		ct := catTotals[taxCat]
		if ct == nil {
			ct = &domain.FinanceTaxCategoryTotal{Category: taxCat}
			catTotals[taxCat] = ct
		}
		ct.Total += amt
		ct.Count++
		if recCount == 0 {
			ct.MissingReceiptCount++
		}
	}
	for _, ct := range catTotals {
		summary.Categories = append(summary.Categories, *ct)
	}
	return summary, rows.Err()
}

func (r *sqliteFinanceProRepo) ExportTaxZip(ctx context.Context, userID string, year int) ([]byte, error) {
	summary, err := r.GetTaxSummary(ctx, userID, year)
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)

	var csvBuf bytes.Buffer
	cw := csv.NewWriter(&csvBuf)
	_ = cw.Write([]string{"data", "estabelecimento", "categoria_irpf", "valor", "possui_recibo"})
	for _, it := range summary.Items {
		hasRec := "nao"
		if it.HasReceipt {
			hasRec = "sim"
		}
		_ = cw.Write([]string{it.OccurredAt, it.Description, it.TaxCategory, fmt.Sprintf("%.2f", it.Amount), hasRec})
	}
	cw.Flush()

	csvEntry, err := zw.Create(fmt.Sprintf("dedutiveis_%d.csv", summary.Year))
	if err != nil {
		return nil, err
	}
	if _, err := csvEntry.Write(csvBuf.Bytes()); err != nil {
		return nil, err
	}

	idx := 1
	for _, it := range summary.Items {
		if !it.HasReceipt {
			continue
		}
		recs, _ := r.ListReceipts(ctx, userID, it.TransactionID)
		for _, rec := range recs {
			raw, rErr := os.ReadFile(rec.FilePath)
			if rErr != nil {
				continue
			}
			ext := filepath.Ext(rec.FilePath)
			entry, cErr := zw.Create(fmt.Sprintf("recibos/%03d_%s_%s%s", idx, it.OccurredAt, it.TaxCategory, ext))
			if cErr == nil {
				_, _ = entry.Write(raw)
				idx++
			}
		}
	}

	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func suggestTaxCategory(desc, cat string) string {
	combined := strings.ToLower(desc + " " + cat)
	switch {
	case containsAny(combined, "médic", "medic", "dentist", "odonto", "psicolog", "psicólog", "laborat", "exame", "unimed", "bradesco saude", "bradesco saúde", "amil", "sulamerica", "sulamérica", "hospital", "clínica", "clinica", "fisioterap"):
		return "HEALTH"
	case containsAny(combined, "escola", "faculdade", "universidade", "pós-grad", "pos-grad", "mestrado", "colégio", "colegio", "educação", "educacao", "mensalidade escolar"):
		return "EDUCATION"
	case containsAny(combined, "pgbl", "previdência", "previdencia"):
		return "PENSION_PGBL"
	default:
		return ""
	}
}

// PurgeUserReceiptsDir remove todos os comprovantes em disco do usuário (conformidade LGPD /account/delete).
func PurgeUserReceiptsDir(db *sql.DB, userID string) error {
	cleanUID := strings.TrimSpace(userID)
	if cleanUID == "" || strings.Contains(cleanUID, "..") || strings.ContainsAny(cleanUID, "/\\") {
		return domain.ErrFinanceInvalidPayload
	}
	return os.RemoveAll(filepath.Join(resolveReceiptsBaseDir(db), cleanUID))
}
