package finance

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"
)

// FinanceADKToolsV2 implementa as 6 tools semânticas do Plano 02 lendo exclusivamente
// de enriched_transactions, finance_accounts, finance_credit_bills e finance_payable_bills.
type FinanceADKToolsV2 struct {
	db *sql.DB
}

// NewFinanceADKToolsV2 instancia o conjunto de tools financeiras v2.
func NewFinanceADKToolsV2(db *sql.DB) *FinanceADKToolsV2 {
	return &FinanceADKToolsV2{db: db}
}

type BankLiquidity struct {
	Institution   string `json:"institution"`
	BalanceCents  int64  `json:"balance_cents"`
	OpenBillCents int64  `json:"open_bill_cents"`
}

type FinancePulseResult struct {
	TotalBankCents     int64           `json:"total_bank_cents"`
	TotalOpenBillCents int64           `json:"total_open_bill_cents"`
	FreeBalanceCents   int64           `json:"free_balance_cents"`
	DailyPaceCents     int64           `json:"daily_pace_cents"`
	ProjectedMonthEnd  int64           `json:"projected_month_end_cents"`
	SpentMonthCents    int64           `json:"spent_month_cents"`
	BankLiquidity      []BankLiquidity `json:"bank_liquidity"`
}

// GetPulse calcula saldo livre real, liquidez por banco, ritmo diário e projeção do mês.
func (t *FinanceADKToolsV2) GetPulse(ctx context.Context, userID string, now time.Time) (FinancePulseResult, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	res := FinancePulseResult{}

	accRows, err := t.db.QueryContext(ctx, `
		SELECT institution_name, account_type, balance
		FROM finance_accounts WHERE user_id = ?
	`, userID)
	if err != nil {
		return res, err
	}
	defer accRows.Close()

	liqMap := map[string]*BankLiquidity{}
	ensureInst := func(raw string) *BankLiquidity {
		name := NormalizeIssuerShortName(raw)
		if name == "" {
			name = strings.TrimSpace(raw)
		}
		if name == "" {
			name = "Banco"
		}
		if _, ok := liqMap[name]; !ok {
			liqMap[name] = &BankLiquidity{Institution: name}
		}
		return liqMap[name]
	}

	for accRows.Next() {
		var inst, accType string
		var bal float64
		if err := accRows.Scan(&inst, &accType, &bal); err != nil {
			return res, err
		}
		cents := int64(math.Round(bal * 100))
		if strings.EqualFold(accType, "BANK") {
			res.TotalBankCents += cents
			ensureInst(inst).BalanceCents += cents
		}
	}
	if err := accRows.Err(); err != nil {
		return res, err
	}

	billRows, err := t.db.QueryContext(ctx, `
		SELECT a.institution_name, b.total_amount
		FROM finance_credit_bills b
		JOIN finance_accounts a ON a.id = b.account_id
		WHERE b.user_id = ? AND UPPER(b.status) = 'OPEN' AND b.total_amount > 0
	`, userID)
	if err != nil {
		return res, err
	}
	defer billRows.Close()
	for billRows.Next() {
		var inst string
		var total float64
		if err := billRows.Scan(&inst, &total); err != nil {
			return res, err
		}
		cents := int64(math.Round(total * 100))
		res.TotalOpenBillCents += cents
		ensureInst(inst).OpenBillCents += cents
	}
	if err := billRows.Err(); err != nil {
		return res, err
	}

	res.FreeBalanceCents = res.TotalBankCents - res.TotalOpenBillCents

	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).Format(time.RFC3339)
	err = t.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(net_amount_cents), 0)
		FROM enriched_transactions
		WHERE user_id = ? AND date >= ? AND flow_type = 'expense'
	`, userID, monthStart).Scan(&res.SpentMonthCents)
	if err != nil {
		return res, err
	}

	day := now.Day()
	if day < 1 {
		day = 1
	}
	daysInMonth := time.Date(now.Year(), now.Month()+1, 0, 0, 0, 0, 0, time.UTC).Day()
	res.DailyPaceCents = res.SpentMonthCents / int64(day)
	res.ProjectedMonthEnd = res.DailyPaceCents * int64(daysInMonth)

	for _, bl := range liqMap {
		res.BankLiquidity = append(res.BankLiquidity, *bl)
	}
	sort.Slice(res.BankLiquidity, func(i, j int) bool {
		return res.BankLiquidity[i].Institution < res.BankLiquidity[j].Institution
	})
	return res, nil
}

type FinanceQueryFilters struct {
	FromDate    string
	ToDate      string
	CategoryPT  string
	Merchant    string
	GroupBy     string // "category" | "merchant" | "total"
	ComparePrev bool
}

type FinanceQueryRow struct {
	Key            string  `json:"key"`
	TotalCents     int64   `json:"total_cents"`
	Count          int     `json:"count"`
	PrevTotalCents int64   `json:"prev_total_cents,omitempty"`
	DeltaPct       float64 `json:"delta_pct,omitempty"`
}

// Query agrega enriched_transactions excluindo internal_transfer e bill_payment.
func (t *FinanceADKToolsV2) Query(ctx context.Context, userID string, f FinanceQueryFilters) ([]FinanceQueryRow, error) {
	groupExpr := "category_pt"
	switch strings.ToLower(strings.TrimSpace(f.GroupBy)) {
	case "merchant":
		groupExpr = "merchant_clean"
	case "total":
		groupExpr = "'Total'"
	}
	baseQuery := func(from, to string) (map[string]FinanceQueryRow, error) {
		args := []any{userID}
		where := []string{"user_id = ?", "flow_type = 'expense'", "net_amount_cents > 0"}
		if from != "" {
			where = append(where, "date >= ?")
			args = append(args, from)
		}
		if to != "" {
			where = append(where, "date <= ?")
			args = append(args, to)
		}
		if f.CategoryPT != "" {
			where = append(where, "LOWER(category_pt) = LOWER(?)")
			args = append(args, f.CategoryPT)
		}
		if f.Merchant != "" {
			where = append(where, "LOWER(merchant_clean) LIKE LOWER(?)")
			args = append(args, "%"+f.Merchant+"%")
		}
		q := fmt.Sprintf(`
			SELECT %s AS grp, COALESCE(SUM(net_amount_cents),0), COUNT(*)
			FROM enriched_transactions
			WHERE %s
			GROUP BY grp
		`, groupExpr, strings.Join(where, " AND "))
		rows, err := t.db.QueryContext(ctx, q, args...)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		out := map[string]FinanceQueryRow{}
		for rows.Next() {
			var r FinanceQueryRow
			if err := rows.Scan(&r.Key, &r.TotalCents, &r.Count); err != nil {
				return nil, err
			}
			out[r.Key] = r
		}
		return out, rows.Err()
	}

	curr, err := baseQuery(f.FromDate, f.ToDate)
	if err != nil {
		return nil, err
	}
	var prev map[string]FinanceQueryRow
	if f.ComparePrev && f.FromDate != "" && f.ToDate != "" {
		ft := parseFlexibleTime(f.FromDate)
		tt := parseFlexibleTime(f.ToDate)
		if !ft.IsZero() && !tt.IsZero() {
			dur := tt.Sub(ft)
			if dur <= 0 {
				dur = 30 * 24 * time.Hour
			}
			pFrom := ft.Add(-dur).Format(time.RFC3339)
			pTo := ft.Add(-time.Second).Format(time.RFC3339)
			prev, err = baseQuery(pFrom, pTo)
			if err != nil {
				return nil, err
			}
		}
	}

	var result []FinanceQueryRow
	for k, r := range curr {
		if prev != nil {
			if p, ok := prev[k]; ok {
				r.PrevTotalCents = p.TotalCents
				if p.TotalCents > 0 {
					r.DeltaPct = math.Round(((float64(r.TotalCents)-float64(p.TotalCents))/float64(p.TotalCents))*1000) / 10
				}
			}
		}
		result = append(result, r)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].TotalCents > result[j].TotalCents })
	return result, nil
}

type PurchaseSimulation struct {
	Store                  string `json:"store"`
	AmountCents            int64  `json:"amount_cents"`
	Installments           int    `json:"installments"`
	InstallmentAmountCents int64  `json:"installment_amount_cents"`
	RecommendedCard        string `json:"recommended_card"`
	RecommendedReason      string `json:"recommended_reason"`
	ReserveAfterFirstCents int64  `json:"reserve_after_first_cents"`
	FitsComfortably        bool   `json:"fits_comfortably"`
}

// SimulatePurchase projeta parcelas, recomenda melhor cartão pela data de fechamento e mede impacto na reserva.
func (t *FinanceADKToolsV2) SimulatePurchase(ctx context.Context, userID string, amountCents int64, installments int, store string, now time.Time) (PurchaseSimulation, error) {
	if installments < 1 {
		installments = 1
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	pulse, err := t.GetPulse(ctx, userID, now)
	if err != nil {
		return PurchaseSimulation{}, err
	}
	perInstallment := amountCents / int64(installments)

	rows, err := t.db.QueryContext(ctx, `
		SELECT name, institution_name, COALESCE(closing_day, 1), COALESCE(available_credit_limit, credit_limit, 0)
		FROM finance_accounts
		WHERE user_id = ? AND UPPER(account_type) = 'CREDIT'
	`, userID)
	if err != nil {
		return PurchaseSimulation{}, err
	}
	defer rows.Close()

	bestCard := ""
	bestDays := -1
	for rows.Next() {
		var name, inst string
		var closingDay int
		var avail float64
		if err := rows.Scan(&name, &inst, &closingDay, &avail); err != nil {
			return PurchaseSimulation{}, err
		}
		if avail > 0 && int64(math.Round(avail*100)) < amountCents {
			continue
		}
		daysUntil := closingDay - now.Day()
		if daysUntil <= 0 {
			daysUntil += 30
		}
		// Melhor cartão é aquele que fechou mais recentemente (maior prazo até o próximo fechamento).
		if daysUntil > bestDays {
			bestDays = daysUntil
			shortInst := NormalizeIssuerShortName(inst)
			if shortInst != "" && !strings.Contains(strings.ToLower(name), strings.ToLower(shortInst)) {
				bestCard = shortInst + " " + name
			} else {
				bestCard = name
			}
		}
	}
	if err := rows.Err(); err != nil {
		return PurchaseSimulation{}, err
	}

	reason := "Melhor janela de fechamento disponível."
	if bestCard == "" {
		bestCard = "Cartão principal"
		reason = "Nenhum limite específico cadastrado; usando referência geral."
	} else {
		reason = fmt.Sprintf("Fecha em aproximadamente %d dias, dando maior prazo de pagamento.", bestDays)
	}
	after := pulse.FreeBalanceCents - perInstallment
	return PurchaseSimulation{
		Store:                  store,
		AmountCents:            amountCents,
		Installments:           installments,
		InstallmentAmountCents: perInstallment,
		RecommendedCard:        bestCard,
		RecommendedReason:      reason,
		ReserveAfterFirstCents: after,
		FitsComfortably:        after >= 0,
	}, nil
}

type FinanceObligation struct {
	Kind        string `json:"kind"` // "credit_bill" | "payable_bill" | "subscription"
	Title       string `json:"title"`
	DueDate     string `json:"due_date"`
	AmountCents int64  `json:"amount_cents"`
}

// GetObligations funde faturas abertas Pluggy, boletos e assinaturas previstas deduplicados.
func (t *FinanceADKToolsV2) GetObligations(ctx context.Context, userID string, days int, now time.Time) ([]FinanceObligation, error) {
	if days <= 0 {
		days = 14
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	horizon := now.AddDate(0, 0, days).Format("2006-01-02")
	var out []FinanceObligation
	seen := map[string]bool{}
	add := func(o FinanceObligation) {
		k := fmt.Sprintf("%s:%s:%d", strings.ToLower(o.Title), o.DueDate, o.AmountCents)
		if seen[k] {
			return
		}
		seen[k] = true
		out = append(out, o)
	}

	billRows, err := t.db.QueryContext(ctx, `
		SELECT a.name, a.institution_name, b.due_date, b.total_amount
		FROM finance_credit_bills b
		JOIN finance_accounts a ON a.id = b.account_id
		WHERE b.user_id = ? AND UPPER(b.status) = 'OPEN' AND b.total_amount > 0 AND b.due_date <= ?
		ORDER BY b.due_date ASC
	`, userID, horizon)
	if err != nil {
		return nil, err
	}
	defer billRows.Close()
	for billRows.Next() {
		var name, inst, due string
		var total float64
		if err := billRows.Scan(&name, &inst, &due, &total); err != nil {
			return nil, err
		}
		title := name
		if s := NormalizeIssuerShortName(inst); s != "" && !strings.Contains(strings.ToLower(name), strings.ToLower(s)) {
			title = s + " " + name
		}
		add(FinanceObligation{Kind: "credit_bill", Title: title, DueDate: due, AmountCents: int64(math.Round(total * 100))})
	}
	if err := billRows.Err(); err != nil {
		return nil, err
	}

	payRows, err := t.db.QueryContext(ctx, `
		SELECT COALESCE(beneficiary_name, 'Boleto'), due_date, amount
		FROM finance_payable_bills
		WHERE user_id = ? AND UPPER(status) = 'PENDING' AND due_date <= ?
		ORDER BY due_date ASC
	`, userID, horizon)
	if err == nil {
		defer payRows.Close()
		for payRows.Next() {
			var title, due string
			var amt float64
			if err := payRows.Scan(&title, &due, &amt); err == nil {
				add(FinanceObligation{Kind: "payable_bill", Title: title, DueDate: due, AmountCents: int64(math.Round(amt * 100))})
			}
		}
	}

	subRows, err := t.db.QueryContext(ctx, `
		SELECT merchant_clean, MAX(date), MAX(net_amount_cents)
		FROM enriched_transactions
		WHERE user_id = ? AND flow_type = 'expense' AND (is_recurring = 1 OR category_pt = 'Assinaturas')
		GROUP BY merchant_clean
	`, userID)
	if err == nil {
		defer subRows.Close()
		for subRows.Next() {
			var merch, lastDate string
			var amt int64
			if err := subRows.Scan(&merch, &lastDate, &amt); err == nil {
				lt := parseFlexibleTime(lastDate)
				if lt.IsZero() {
					continue
				}
				nextDue := lt.AddDate(0, 1, 0)
				if nextDue.After(now.AddDate(0, 0, -2)) && nextDue.Before(now.AddDate(0, 0, days+1)) {
					add(FinanceObligation{Kind: "subscription", Title: merch, DueDate: nextDue.Format("2006-01-02"), AmountCents: amt})
				}
			}
		}
	}

	sort.Slice(out, func(i, j int) bool { return out[i].DueDate < out[j].DueDate })
	return out, nil
}

type SpikeItem struct {
	PluggyTxID    string `json:"pluggy_tx_id"`
	MerchantClean string `json:"merchant_clean"`
	CategoryPT    string `json:"category_pt"`
	Date          string `json:"date"`
	AmountCents   int64  `json:"amount_cents"`
}

// ExplainSpike isola transações acima da média + 1 desvio-padrão na janela do período.
func (t *FinanceADKToolsV2) ExplainSpike(ctx context.Context, userID, fromDate, toDate string) ([]SpikeItem, error) {
	rows, err := t.db.QueryContext(ctx, `
		SELECT pluggy_tx_id, merchant_clean, category_pt, date, net_amount_cents
		FROM enriched_transactions
		WHERE user_id = ? AND flow_type = 'expense' AND net_amount_cents > 0 AND date >= ? AND date <= ?
	`, userID, fromDate, toDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var all []SpikeItem
	var sum float64
	for rows.Next() {
		var it SpikeItem
		if err := rows.Scan(&it.PluggyTxID, &it.MerchantClean, &it.CategoryPT, &it.Date, &it.AmountCents); err != nil {
			return nil, err
		}
		all = append(all, it)
		sum += float64(it.AmountCents)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(all) == 0 {
		return nil, nil
	}
	mean := sum / float64(len(all))
	var variance float64
	for _, it := range all {
		d := float64(it.AmountCents) - mean
		variance += d * d
	}
	stddev := math.Sqrt(variance / float64(len(all)))
	threshold := mean + stddev

	var spikes []SpikeItem
	for _, it := range all {
		if float64(it.AmountCents) >= threshold && (len(all) == 1 || float64(it.AmountCents) > mean) {
			spikes = append(spikes, it)
		}
	}
	sort.Slice(spikes, func(i, j int) bool { return spikes[i].AmountCents > spikes[j].AmountCents })
	return spikes, nil
}

// UpsertRule salva uma regra em finance_rules e dispara reconciliação imediata da janela de 90 dias.
func (t *FinanceADKToolsV2) UpsertRule(ctx context.Context, userID string, rule FinanceRule, now time.Time) (string, ReconcileResult, error) {
	rule.UserID = userID
	id, err := UpsertFinanceRule(ctx, t.db, rule)
	if err != nil {
		return "", ReconcileResult{}, err
	}
	res, err := ReconcileUserWindow(ctx, t.db, userID, ReconcileOptions{WindowDays: 90, Now: now})
	return id, res, err
}
