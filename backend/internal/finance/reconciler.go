package finance

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	FlowExpense          = "expense"
	FlowIncome           = "income"
	FlowInternalTransfer = "internal_transfer"
	FlowBillPayment      = "bill_payment"
	FlowReimbursement    = "reimbursement"
)

// FinanceRule representa uma regra determinística ensinada pelo usuário (finance_rules).
type FinanceRule struct {
	ID             string
	UserID         string
	MatchType      string // "merchant" | "description_regex" | "person_id"
	MatchValue     string
	SetFlowType    string
	SetCategoryPT  string
	SetIsRecurring *bool
	Note           string
	CreatedAt      string
}

// ReconcileOptions parametriza a janela e identificadores do titular para o reconciliador.
type ReconcileOptions struct {
	WindowDays      int
	Now             time.Time
	SelfIdentifiers []string // CPF (apenas dígitos ou formatado) e nome completo do titular
}

// ReconcileResult resume o que foi processado na execução determinística.
type ReconcileResult struct {
	Processed         int
	RulesApplied      int
	BillPayments      int
	InternalTransfers int
}

type rawTxForReconcile struct {
	txID          string
	pluggyTxID    string
	accountID     string
	accountType   string // "BANK" | "CREDIT"
	description   string
	rawMerchant   string
	amountCents   int64
	txType        string // "DEBIT" | "CREDIT"
	category      string
	isRecurring   bool
	occurredAt    time.Time
	occurredAtRaw string
	personID      string
	matterID      string
	receiptSum    string
	// Campos computados no pipeline
	merchantClean  string
	categoryPT     string
	flowType       string
	netAmountCents int64
	linkedTxID     string
	ruleID         string
	ruleFlowLocked bool
}

// ReconcileUserWindow executa o pipeline determinístico em 4 etapas dentro de uma única transação SQLite.
func ReconcileUserWindow(ctx context.Context, db *sql.DB, userID string, opts ReconcileOptions) (ReconcileResult, error) {
	if opts.WindowDays <= 0 {
		opts.WindowDays = 90
	}
	now := opts.Now
	if now.IsZero() {
		now = time.Now().UTC()
	}
	cutoff := now.AddDate(0, 0, -opts.WindowDays).Format(time.RFC3339)
	nowStr := now.UTC().Format(time.RFC3339)

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return ReconcileResult{}, fmt.Errorf("begin reconcile tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	rules, err := loadFinanceRulesTx(ctx, tx, userID)
	if err != nil {
		return ReconcileResult{}, err
	}
	rows, err := loadRawTransactionsTx(ctx, tx, userID, cutoff)
	if err != nil {
		return ReconcileResult{}, err
	}

	res := ReconcileResult{Processed: len(rows)}

	// Etapa 4 base (pré-calcula merchant_clean, category_pt e flow_type inicial)
	for i := range rows {
		r := &rows[i]
		srcName := r.rawMerchant
		if strings.TrimSpace(srcName) == "" {
			srcName = r.description
		}
		r.merchantClean = CleanMerchantNamePTBR(srcName)
		r.categoryPT = MapCategoryClosedPTBR(r.category, r.merchantClean)
		r.flowType = defaultFlowType(r.txType, r.accountType, r.amountCents)
		r.netAmountCents = absInt64(r.amountCents)
	}

	// Etapa 1: Regras do usuário (precedência máxima).
	for i := range rows {
		r := &rows[i]
		for _, rule := range rules {
			if ruleMatchesTx(rule, r) {
				r.ruleID = rule.ID
				res.RulesApplied++
				if rule.SetCategoryPT != "" {
					r.categoryPT = rule.SetCategoryPT
				}
				if rule.SetIsRecurring != nil {
					r.isRecurring = *rule.SetIsRecurring
				}
				if rule.SetFlowType != "" {
					r.flowType = rule.SetFlowType
					r.ruleFlowLocked = true
					if rule.SetFlowType == FlowInternalTransfer || rule.SetFlowType == FlowBillPayment {
						r.netAmountCents = 0
					}
				}
				break
			}
		}
	}

	// Etapa 2: Pareamento 1-para-1 de Pagamento de Fatura (BANK saída vs CREDIT crédito, ±1 centavo, ≤ 72h).
	paired := make([]bool, len(rows))
	for i := range rows {
		if paired[i] || rows[i].ruleFlowLocked {
			continue
		}
		if rows[i].accountType != "BANK" || !isOutflow(rows[i].txType, rows[i].amountCents) {
			continue
		}
		best := -1
		var bestDiff time.Duration
		for j := range rows {
			if i == j || paired[j] || rows[j].ruleFlowLocked {
				continue
			}
			if rows[j].accountType != "CREDIT" || isOutflow(rows[j].txType, rows[j].amountCents) {
				continue
			}
			if absDiff(absInt64(rows[i].amountCents), absInt64(rows[j].amountCents)) > 1 {
				continue
			}
			diff := absDuration(rows[i].occurredAt.Sub(rows[j].occurredAt))
			if diff <= 72*time.Hour && (best == -1 || diff < bestDiff) {
				best = j
				bestDiff = diff
			}
		}
		if best != -1 {
			paired[i], paired[best] = true, true
			rows[i].flowType, rows[best].flowType = FlowBillPayment, FlowBillPayment
			rows[i].netAmountCents, rows[best].netAmountCents = 0, 0
			rows[i].linkedTxID, rows[best].linkedTxID = rows[best].pluggyTxID, rows[i].pluggyTxID
			res.BillPayments++
		}
	}
	// Fallback determinístico por keywords para bill_payment quando só há uma ponta conectada.
	for i := range rows {
		if paired[i] || rows[i].ruleFlowLocked || rows[i].flowType == FlowBillPayment {
			continue
		}
		if IsBillPaymentKeyword(rows[i].description, rows[i].category) {
			rows[i].flowType = FlowBillPayment
			rows[i].netAmountCents = 0
			paired[i] = true
			res.BillPayments++
		}
	}

	// Etapa 3: Pareamento 1-para-1 de Transferência Interna (BANK A saída vs BANK B entrada, ≤ 48h).
	for i := range rows {
		if paired[i] || rows[i].ruleFlowLocked {
			continue
		}
		if rows[i].accountType != "BANK" || !isOutflow(rows[i].txType, rows[i].amountCents) {
			continue
		}
		best := -1
		var bestDiff time.Duration
		for j := range rows {
			if i == j || paired[j] || rows[j].ruleFlowLocked {
				continue
			}
			if rows[j].accountType != "BANK" || rows[j].accountID == rows[i].accountID {
				continue
			}
			if isOutflow(rows[j].txType, rows[j].amountCents) {
				continue
			}
			if absDiff(absInt64(rows[i].amountCents), absInt64(rows[j].amountCents)) > 1 {
				continue
			}
			diff := absDuration(rows[i].occurredAt.Sub(rows[j].occurredAt))
			if diff <= 48*time.Hour && (best == -1 || diff < bestDiff) {
				best = j
				bestDiff = diff
			}
		}
		if best != -1 {
			paired[i], paired[best] = true, true
			rows[i].flowType, rows[best].flowType = FlowInternalTransfer, FlowInternalTransfer
			rows[i].netAmountCents, rows[best].netAmountCents = 0, 0
			rows[i].linkedTxID, rows[best].linkedTxID = rows[best].pluggyTxID, rows[i].pluggyTxID
			res.InternalTransfers++
		}
	}
	// Fallback determinístico por keywords / CPF / nome do próprio usuário.
	for i := range rows {
		if paired[i] || rows[i].ruleFlowLocked || rows[i].flowType == FlowBillPayment || rows[i].flowType == FlowInternalTransfer {
			continue
		}
		if IsInternalTransferKeyword(rows[i].description, rows[i].category, opts.SelfIdentifiers) {
			rows[i].flowType = FlowInternalTransfer
			rows[i].netAmountCents = 0
			paired[i] = true
			res.InternalTransfers++
		}
	}

	// Persiste projeção em enriched_transactions.
	stmt, err := tx.PrepareContext(ctx, `
		INSERT INTO enriched_transactions (
			pluggy_tx_id, user_id, account_id, account_type, date,
			amount_cents, flow_type, net_amount_cents, merchant_clean, category_pt,
			person_id, matter_id, receipt_summary, is_recurring, linked_tx_id, rule_id, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(pluggy_tx_id) DO UPDATE SET
			account_id = excluded.account_id,
			account_type = excluded.account_type,
			date = excluded.date,
			amount_cents = excluded.amount_cents,
			flow_type = excluded.flow_type,
			net_amount_cents = excluded.net_amount_cents,
			merchant_clean = excluded.merchant_clean,
			category_pt = excluded.category_pt,
			is_recurring = excluded.is_recurring,
			linked_tx_id = excluded.linked_tx_id,
			rule_id = excluded.rule_id,
			updated_at = excluded.updated_at
	`)
	if err != nil {
		return ReconcileResult{}, fmt.Errorf("prepare enriched upsert: %w", err)
	}
	defer stmt.Close()

	for _, r := range rows {
		recInt := 0
		if r.isRecurring {
			recInt = 1
		}
		var linkedVal, ruleVal any
		if r.linkedTxID != "" {
			linkedVal = r.linkedTxID
		}
		if r.ruleID != "" {
			ruleVal = r.ruleID
		}
		var personVal, matterVal, receiptVal any
		if r.personID != "" {
			personVal = r.personID
		}
		if r.matterID != "" {
			matterVal = r.matterID
		}
		if r.receiptSum != "" {
			receiptVal = r.receiptSum
		}
		if _, err := stmt.ExecContext(ctx,
			r.pluggyTxID, userID, r.accountID, r.accountType, r.occurredAtRaw,
			r.amountCents, r.flowType, r.netAmountCents, r.merchantClean, r.categoryPT,
			personVal, matterVal, receiptVal, recInt, linkedVal, ruleVal, nowStr,
		); err != nil {
			return ReconcileResult{}, fmt.Errorf("upsert enriched tx %s: %w", r.pluggyTxID, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return ReconcileResult{}, fmt.Errorf("commit reconcile tx: %w", err)
	}
	_, _, _ = PostReconcileV3Hook(ctx, db, userID, now)
	return res, nil
}

// UpsertFinanceRule insere ou atualiza uma regra do usuário e retorna seu ID.
func UpsertFinanceRule(ctx context.Context, db *sql.DB, r FinanceRule) (string, error) {
	if r.ID == "" {
		r.ID = "frule_" + uuid.NewString()
	}
	if r.CreatedAt == "" {
		r.CreatedAt = time.Now().UTC().Format(time.RFC3339)
	}
	var setFlow, setCat, setNote any
	if strings.TrimSpace(r.SetFlowType) != "" {
		setFlow = strings.TrimSpace(r.SetFlowType)
	}
	if strings.TrimSpace(r.SetCategoryPT) != "" {
		setCat = strings.TrimSpace(r.SetCategoryPT)
	}
	if strings.TrimSpace(r.Note) != "" {
		setNote = strings.TrimSpace(r.Note)
	}
	var setRec any
	if r.SetIsRecurring != nil {
		if *r.SetIsRecurring {
			setRec = 1
		} else {
			setRec = 0
		}
	}
	_, err := db.ExecContext(ctx, `
		INSERT INTO finance_rules (
			id, user_id, match_type, match_value, set_flow_type, set_category_pt, set_is_recurring, note, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			match_type = excluded.match_type,
			match_value = excluded.match_value,
			set_flow_type = excluded.set_flow_type,
			set_category_pt = excluded.set_category_pt,
			set_is_recurring = excluded.set_is_recurring,
			note = excluded.note
	`, r.ID, r.UserID, r.MatchType, r.MatchValue, setFlow, setCat, setRec, setNote, r.CreatedAt)
	if err != nil {
		return "", err
	}
	return r.ID, nil
}

func loadFinanceRulesTx(ctx context.Context, tx *sql.Tx, userID string) ([]FinanceRule, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT id, user_id, match_type, match_value, COALESCE(set_flow_type,''), COALESCE(set_category_pt,''),
		       set_is_recurring, COALESCE(note,''), created_at
		FROM finance_rules
		WHERE user_id = ?
		ORDER BY created_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []FinanceRule
	for rows.Next() {
		var r FinanceRule
		var rec sql.NullInt64
		if err := rows.Scan(&r.ID, &r.UserID, &r.MatchType, &r.MatchValue, &r.SetFlowType, &r.SetCategoryPT, &rec, &r.Note, &r.CreatedAt); err != nil {
			return nil, err
		}
		if rec.Valid {
			v := rec.Int64 != 0
			r.SetIsRecurring = &v
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func loadRawTransactionsTx(ctx context.Context, tx *sql.Tx, userID, cutoffISO string) ([]rawTxForReconcile, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT t.id, t.pluggy_transaction_id, COALESCE(t.account_id,''),
		       COALESCE(a.account_type,'BANK'), t.description, COALESCE(t.clean_merchant_name,''),
		       t.amount, t.transaction_type, COALESCE(t.category,''), COALESCE(t.is_recurring,0),
		       t.occurred_at,
		       COALESCE(e.person_id,''), COALESCE(e.matter_id,''), COALESCE(e.receipt_summary,'')
		FROM finance_transactions t
		LEFT JOIN finance_accounts a ON a.id = t.account_id
		LEFT JOIN enriched_transactions e ON e.pluggy_tx_id = t.pluggy_transaction_id
		WHERE t.user_id = ? AND t.occurred_at >= ?
		ORDER BY t.occurred_at DESC
	`, userID, cutoffISO)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []rawTxForReconcile
	for rows.Next() {
		var r rawTxForReconcile
		var amount float64
		var rec int
		if err := rows.Scan(
			&r.txID, &r.pluggyTxID, &r.accountID, &r.accountType,
			&r.description, &r.rawMerchant, &amount, &r.txType, &r.category, &rec, &r.occurredAtRaw,
			&r.personID, &r.matterID, &r.receiptSum,
		); err != nil {
			return nil, err
		}
		r.accountType = strings.ToUpper(strings.TrimSpace(r.accountType))
		if r.accountType != "CREDIT" {
			r.accountType = "BANK"
		}
		r.amountCents = int64(math.Round(amount * 100))
		r.isRecurring = rec != 0
		r.occurredAt = parseFlexibleTime(r.occurredAtRaw)
		out = append(out, r)
	}
	return out, rows.Err()
}

func ruleMatchesTx(rule FinanceRule, tx *rawTxForReconcile) bool {
	val := strings.TrimSpace(rule.MatchValue)
	if val == "" {
		return false
	}
	switch rule.MatchType {
	case "merchant":
		return strings.Contains(strings.ToLower(tx.merchantClean), strings.ToLower(val)) ||
			strings.Contains(strings.ToLower(tx.description), strings.ToLower(val))
	case "description_regex":
		re, err := regexp.Compile("(?i)" + val)
		if err != nil {
			return false
		}
		return re.MatchString(tx.description) || re.MatchString(tx.merchantClean)
	case "person_id":
		return tx.personID != "" && tx.personID == val
	default:
		return false
	}
}

func isOutflow(txType string, amountCents int64) bool {
	t := strings.ToUpper(strings.TrimSpace(txType))
	if t == "DEBIT" {
		return true
	}
	if t == "CREDIT" {
		return false
	}
	return amountCents < 0
}

func defaultFlowType(txType, _ string, amountCents int64) string {
	if isOutflow(txType, amountCents) {
		return FlowExpense
	}
	return FlowIncome
}

func parseFlexibleTime(s string) time.Time {
	s = strings.TrimSpace(s)
	for _, layout := range []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05",
		"2006-01-02T15:04:05",
		"2006-01-02",
	} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.UTC()
		}
	}
	return time.Time{}
}

func absInt64(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

func absDiff(a, b int64) int64 {
	d := a - b
	if d < 0 {
		return -d
	}
	return d
}

func absDuration(d time.Duration) time.Duration {
	if d < 0 {
		return -d
	}
	return d
}
