package finance

import (
	"context"
	"crypto/sha1"
	"database/sql"
	"encoding/hex"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const FlowThirdPartyExcluded = "third_party_excluded"

var (
	// Padrões explícitos de parcela (alta confiança): "PARC 03/10", "PARCELA 3 DE 10", "3/10X"
	reExplicitInstallment = regexp.MustCompile(`(?i)\b(?:parc(?:ela)?\.?|p\.)\s*(\d{1,2})\s*(?:/|de)\s*(\d{1,2})\b`)
	reInstallmentDe       = regexp.MustCompile(`(?i)\b(\d{1,2})\s+de\s+(\d{1,2})\b`)
	// Padrão compacto "03/10" ou "3/12" (exige guarda contra datas como "PIX 03/10" ou "DATA 12/05")
	reSlashInstallment = regexp.MustCompile(`(?i)(?:^|\s|\-)(\d{1,2})\s*/\s*(\d{1,2})(?:\s|$|\)|-)`)
	reDateContextHint  = regexp.MustCompile(`(?i)\b(?:pix|ted|doc|transf|transferencia|transferência|boleto|data|em|dia|ref|competencia|competência|salario|salário)\b`)
	reTrailingYear     = regexp.MustCompile(`(?i)\b\d{1,2}/\d{1,2}/\d{2,4}\b`)
)

// ParsedInstallment descreve uma parcela extraída deterministicamente.
type ParsedInstallment struct {
	Current int
	Total   int
	GroupID string
}

// ParseInstallmentPTBR extrai (atual, total) evitando falsos positivos de data (ex.: "PIX 03/10").
// Quando pluggyCurrent e pluggyTotal já vêm válidos (>0 e total>=2), eles têm precedência.
func ParseInstallmentPTBR(description, merchantClean string, pluggyCurrent, pluggyTotal int) (ParsedInstallment, bool) {
	if pluggyCurrent >= 1 && pluggyTotal >= 2 && pluggyCurrent <= pluggyTotal {
		return ParsedInstallment{
			Current: pluggyCurrent,
			Total:   pluggyTotal,
			GroupID: buildInstallmentGroupID(merchantClean, pluggyTotal),
		}, true
	}
	desc := strings.TrimSpace(description)
	if desc == "" {
		return ParsedInstallment{}, false
	}

	if m := reExplicitInstallment.FindStringSubmatch(desc); len(m) == 3 {
		if cur, tot, ok := validInstallmentPair(m[1], m[2]); ok {
			return ParsedInstallment{Current: cur, Total: tot, GroupID: buildInstallmentGroupID(merchantClean, tot)}, true
		}
	}
	if m := reInstallmentDe.FindStringSubmatch(desc); len(m) == 3 {
		if cur, tot, ok := validInstallmentPair(m[1], m[2]); ok {
			return ParsedInstallment{Current: cur, Total: tot, GroupID: buildInstallmentGroupID(merchantClean, tot)}, true
		}
	}
	// Evita confundir datas DD/MM/AAAA ou contextos típicos de data (PIX 03/10, BOLETO 10/11).
	if reTrailingYear.MatchString(desc) || reDateContextHint.MatchString(desc) {
		return ParsedInstallment{}, false
	}
	if m := reSlashInstallment.FindStringSubmatch(desc); len(m) == 3 {
		if cur, tot, ok := validInstallmentPair(m[1], m[2]); ok {
			// Heurística extra: 03/10 em compras de cartão normalmente tem total <= 48 e não parece dia/mês isolado sem contexto
			if tot <= 48 {
				return ParsedInstallment{Current: cur, Total: tot, GroupID: buildInstallmentGroupID(merchantClean, tot)}, true
			}
		}
	}
	return ParsedInstallment{}, false
}

func validInstallmentPair(curStr, totStr string) (int, int, bool) {
	cur, err1 := strconv.Atoi(curStr)
	tot, err2 := strconv.Atoi(totStr)
	if err1 != nil || err2 != nil {
		return 0, 0, false
	}
	if cur < 1 || tot < 2 || cur > tot || tot > 72 {
		return 0, 0, false
	}
	return cur, tot, true
}

func buildInstallmentGroupID(merchantClean string, total int) string {
	key := fmt.Sprintf("%s|%d", strings.ToLower(strings.TrimSpace(merchantClean)), total)
	sum := sha1.Sum([]byte(key))
	return "inst_" + hex.EncodeToString(sum[:8])
}

// UpcomingCommitmentItem representa um item comprometido em um mês futuro.
type UpcomingCommitmentItem struct {
	Kind        string `json:"kind"` // "installment" | "recurring_bill"
	Label       string `json:"label"`
	AmountCents int64  `json:"amount_cents"`
	Detail      string `json:"detail,omitempty"`
}

// UpcomingMonthBucket consolida os compromissos futuros de um mês específico (YYYY-MM).
type UpcomingMonthBucket struct {
	Month                string                   `json:"month"`
	InstallmentsCents    int64                    `json:"installments_cents"`
	RecurringBillsCents  int64                    `json:"recurring_bills_cents"`
	TotalCommittedCents  int64                    `json:"total_committed_cents"`
	DeltaVsCurrentCents  int64                    `json:"delta_vs_current_cents"`
	Items                []UpcomingCommitmentItem `json:"items"`
}

// UpcomingMonthsResponse é o payload de GET /api/v1/finance/upcoming-months.
type UpcomingMonthsResponse struct {
	Scope               string                `json:"scope"`
	CurrentMonthCents   int64                 `json:"current_month_cents"`
	Months              []UpcomingMonthBucket `json:"months"`
	TotalProjectedCents int64                 `json:"total_projected_cents"`
}

// BuildUpcomingMonthsProjection soma parcelas futuras abertas (sem duplicar finance_installment_plans
// com enriched_transactions) + contas fixas/assinaturas ativas para os próximos N meses.
func BuildUpcomingMonthsProjection(ctx context.Context, db *sql.DB, userID string, months int, scope string, now time.Time) (UpcomingMonthsResponse, error) {
	if months <= 0 {
		months = 6
	}
	if months > 12 {
		months = 12
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	EnsureEnrichedTransactions(ctx, db, userID, now)
	scope = normalizeSpaceScope(scope, true)
	resp := UpcomingMonthsResponse{
		Scope:  scope,
		Months: make([]UpcomingMonthBucket, 0, months),
	}

	buckets := make([]UpcomingMonthBucket, months)
	for i := 0; i < months; i++ {
		t := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, i+1, 0)
		buckets[i] = UpcomingMonthBucket{
			Month: t.Format("2006-01"),
			Items: []UpcomingCommitmentItem{},
		}
	}

	seenGroups := map[string]bool{}
	// 1. Base existente: finance_installment_plans (evita duplicação quando já cadastrado pelo sync Pluggy).
	planRows, err := db.QueryContext(ctx, `
		SELECT p.merchant_name, p.installment_count, p.installment_amount,
		       COALESCE(MAX(t.installment_number), 1) AS cur_num
		FROM finance_installment_plans p
		LEFT JOIN finance_transactions t ON t.installment_plan_id = p.id
		WHERE p.user_id = ?
		GROUP BY p.id, p.merchant_name, p.installment_count, p.installment_amount
	`, userID)
	if err == nil {
		for planRows.Next() {
			var merchant string
			var total, cur int
			var amount float64
			if err := planRows.Scan(&merchant, &total, &amount, &cur); err != nil {
				continue
			}
			cents := int64(math.Round(math.Abs(amount) * 100))
			if cents <= 0 || total <= cur {
				continue
			}
			seenGroups[buildInstallmentGroupID(CleanMerchantNamePTBR(merchant), total)] = true
			remaining := total - cur
			for i := 0; i < months && i < remaining; i++ {
				buckets[i].InstallmentsCents += cents
				buckets[i].Items = append(buckets[i].Items, UpcomingCommitmentItem{
					Kind:        "installment",
					Label:       CleanMerchantNamePTBR(merchant),
					AmountCents: cents,
					Detail:      fmt.Sprintf("Parcela %d/%d", cur+i+1, total),
				})
			}
		}
		_ = planRows.Close()
	}

	// 2. Parcelas detectadas em enriched_transactions que não estão em finance_installment_plans.
	scopeClause := ""
	args := []any{userID}
	if scope != "all" {
		scopeClause = " AND space_scope = ?"
		args = append(args, scope)
	}
	enrRows, err := db.QueryContext(ctx, `
		SELECT installment_group_id, merchant_clean, MAX(installment_current), MAX(installment_total), MAX(ABS(amount_cents))
		FROM enriched_transactions
		WHERE user_id = ?
		  AND installment_group_id IS NOT NULL AND installment_group_id != ''
		  AND installment_total >= 2
		  AND flow_type = 'expense'
		  AND is_mine = 1`+scopeClause+`
		GROUP BY installment_group_id, merchant_clean
	`, args...)
	if err == nil {
		for enrRows.Next() {
			var gid, merchant string
			var cur, total int
			var cents int64
			if err := enrRows.Scan(&gid, &merchant, &cur, &total, &cents); err != nil {
				continue
			}
			if seenGroups[gid] || cents <= 0 || total <= cur {
				continue
			}
			seenGroups[gid] = true
			remaining := total - cur
			for i := 0; i < months && i < remaining; i++ {
				buckets[i].InstallmentsCents += cents
				buckets[i].Items = append(buckets[i].Items, UpcomingCommitmentItem{
					Kind:        "installment",
					Label:       merchant,
					AmountCents: cents,
					Detail:      fmt.Sprintf("Parcela %d/%d", cur+i+1, total),
				})
			}
		}
		_ = enrRows.Close()
	}

	// 3. Contas fixas e assinaturas recorrentes (exclui faturas de cartão kind='card_bill').
	recRows, err := db.QueryContext(ctx, `
		SELECT name, expected_amount_cents, COALESCE(due_day, 0), COALESCE(kind, '')
		FROM finance_recurring_bills
		WHERE user_id = ? AND status = 'active' AND COALESCE(kind, '') != 'card_bill'
	`, userID)
	if err == nil {
		var rawBills []RecurringBill
		for recRows.Next() {
			var b RecurringBill
			if err := recRows.Scan(&b.Name, &b.ExpectedAmountCents, &b.DueDay, &b.Kind); err != nil || b.ExpectedAmountCents <= 0 {
				continue
			}
			rawBills = append(rawBills, b)
		}
		_ = recRows.Close()
		for _, b := range dedupeRecurringBills(rawBills) {
			for i := 0; i < months; i++ {
				buckets[i].RecurringBillsCents += b.ExpectedAmountCents
				buckets[i].Items = append(buckets[i].Items, UpcomingCommitmentItem{
					Kind:        "recurring_bill",
					Label:       b.Name,
					AmountCents: b.ExpectedAmountCents,
					Detail:      "Conta fixa / assinatura",
				})
			}
		}
	}

	// Gasto comprometido/realizado no mês atual para cálculo de variação.
	curMonthPrefix := now.Format("2006-01")
	curArgs := []any{userID, curMonthPrefix + "%"}
	curSQL := `SELECT COALESCE(SUM(net_amount_cents), 0) FROM enriched_transactions WHERE user_id = ? AND date LIKE ? AND flow_type = 'expense' AND is_mine = 1`
	if scope != "all" {
		curSQL += ` AND space_scope = ?`
		curArgs = append(curArgs, scope)
	}
	_ = db.QueryRowContext(ctx, curSQL, curArgs...).Scan(&resp.CurrentMonthCents)

	for i := range buckets {
		buckets[i].TotalCommittedCents = buckets[i].InstallmentsCents + buckets[i].RecurringBillsCents
		buckets[i].DeltaVsCurrentCents = buckets[i].TotalCommittedCents - resp.CurrentMonthCents
		resp.TotalProjectedCents += buckets[i].TotalCommittedCents
	}
	resp.Months = buckets
	return resp, nil
}

func normalizeSpaceScope(scope string, allowAll bool) string {
	s := strings.ToLower(strings.TrimSpace(scope))
	switch s {
	case "business", "pj", "trabalho":
		return "business"
	case "personal", "pf", "pessoal":
		return "personal"
	case "all", "tudo":
		if allowAll {
			return "all"
		}
		return "personal"
	default:
		if allowAll && s == "" {
			return "all"
		}
		return "personal"
	}
}

func formatBRLCents(cents int64) string {
	return formatBRL(float64(cents) / 100.0)
}
