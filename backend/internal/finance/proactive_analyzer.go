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

// ProactiveAlertCandidate representa um sinal deduplicado para AttentionBudgetService / Gatekeeper.
type ProactiveAlertCandidate struct {
	Fingerprint string `json:"fingerprint"`
	Kind        string `json:"kind"`     // "duplicate_charge" | "subscription_hike" | "liquidity_gap"
	Severity    string `json:"severity"` // "high" | "medium" | "low"
	Title       string `json:"title"`
	Detail      string `json:"detail"`
	AmountCents int64  `json:"amount_cents"`
	AccountID   string `json:"account_id,omitempty"`
}

var knownRecurringMerchants = map[string]bool{
	"amazon prime": true,
	"spotify":      true,
	"google one":   true,
	"netflix":      true,
	"claro":        true,
	"icloud":       true,
	"youtube":      true,
	"globoplay":    true,
	"disney":       true,
}

// AnalyzeProactiveSignals roda logo após a reconciliação e emite candidatos com fingerprint deduplicado.
func AnalyzeProactiveSignals(ctx context.Context, db *sql.DB, userID string, now time.Time) ([]ProactiveAlertCandidate, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	cutoff := now.AddDate(0, 0, -90).Format(time.RFC3339)

	rows, err := db.QueryContext(ctx, `
		SELECT pluggy_tx_id, account_id, date, net_amount_cents, merchant_clean, category_pt, flow_type, is_recurring
		FROM enriched_transactions
		WHERE user_id = ? AND date >= ? AND flow_type = 'expense' AND net_amount_cents > 0
		ORDER BY date DESC
	`, userID, cutoff)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type txItem struct {
		id          string
		accountID   string
		at          time.Time
		amountCents int64
		merchant    string
		cat         string
		isRecurring bool
	}
	var items []txItem
	for rows.Next() {
		var it txItem
		var dateStr string
		var flow string
		var rec int
		if err := rows.Scan(&it.id, &it.accountID, &dateStr, &it.amountCents, &it.merchant, &it.cat, &flow, &rec); err != nil {
			return nil, err
		}
		it.at = parseFlexibleTime(dateStr)
		it.isRecurring = rec != 0
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	var alerts []ProactiveAlertCandidate
	seen := map[string]bool{}
	push := func(c ProactiveAlertCandidate) {
		if c.Fingerprint == "" || seen[c.Fingerprint] {
			return
		}
		seen[c.Fingerprint] = true
		alerts = append(alerts, c)
	}

	// 1. Cobrança duplicada: mesmo banco, merchant_clean e valor em < 15 minutos.
	for i := 0; i < len(items); i++ {
		for j := i + 1; j < len(items); j++ {
			a, b := items[i], items[j]
			if a.accountID != b.accountID || a.amountCents != b.amountCents {
				continue
			}
			if !strings.EqualFold(a.merchant, b.merchant) {
				continue
			}
			diff := absDuration(a.at.Sub(b.at))
			if diff <= 15*time.Minute {
				fp := fmt.Sprintf("dup:%s:%s:%d:%s", a.accountID, strings.ToLower(a.merchant), a.amountCents, a.at.Format("2006-01-02"))
				push(ProactiveAlertCandidate{
					Fingerprint: fp,
					Kind:        "duplicate_charge",
					Severity:    "high",
					Title:       "Possível cobrança duplicada",
					Detail:      fmt.Sprintf("%s cobrou %s duas vezes em menos de 15 minutos.", a.merchant, formatCentsBRL(a.amountCents)),
					AmountCents: a.amountCents,
					AccountID:   a.accountID,
				})
			}
		}
	}

	// 2. Assinaturas híbridas & reajustes (cadência 26–35 dias + catálogo conhecido).
	byMerchant := map[string][]txItem{}
	for _, it := range items {
		k := strings.ToLower(strings.TrimSpace(it.merchant))
		if k != "" {
			byMerchant[k] = append(byMerchant[k], it)
		}
	}
	for k, list := range byMerchant {
		if len(list) < 2 {
			continue
		}
		sort.Slice(list, func(i, j int) bool { return list[i].at.Before(list[j].at) })
		prev := list[len(list)-2]
		curr := list[len(list)-1]
		gapDays := curr.at.Sub(prev.at).Hours() / 24
		isSub := knownRecurringMerchants[k] || curr.isRecurring || strings.EqualFold(curr.cat, "Assinaturas") || (gapDays >= 26 && gapDays <= 35)
		if isSub && curr.amountCents > prev.amountCents && gapDays >= 20 && gapDays <= 45 {
			fp := fmt.Sprintf("sub_hike:%s:%d->%d:%s", k, prev.amountCents, curr.amountCents, curr.at.Format("2006-01"))
			diff := curr.amountCents - prev.amountCents
			push(ProactiveAlertCandidate{
				Fingerprint: fp,
				Kind:        "subscription_hike",
				Severity:    "medium",
				Title:       fmt.Sprintf("Reajuste em %s", curr.merchant),
				Detail:      fmt.Sprintf("Subiu de %s para %s (+%s).", formatCentsBRL(prev.amountCents), formatCentsBRL(curr.amountCents), formatCentsBRL(diff)),
				AmountCents: diff,
				AccountID:   curr.accountID,
			})
		}
	}

	// 3. Gap de liquidez por banco (D-5): saldo BANK daquela instituição vs fatura aberta CREDIT.
	gapAlerts, err := detectLiquidityGaps(ctx, db, userID, now)
	if err != nil {
		return nil, err
	}
	for _, g := range gapAlerts {
		push(g)
	}

	return alerts, nil
}

func detectLiquidityGaps(ctx context.Context, db *sql.DB, userID string, now time.Time) ([]ProactiveAlertCandidate, error) {
	accRows, err := db.QueryContext(ctx, `
		SELECT id, institution_name, account_type, balance
		FROM finance_accounts
		WHERE user_id = ?
	`, userID)
	if err != nil {
		return nil, err
	}
	defer accRows.Close()

	bankBalances := map[string]int64{} // institution normalized -> sum cents
	accInstitution := map[string]string{}
	for accRows.Next() {
		var id, inst, accType string
		var bal float64
		if err := accRows.Scan(&id, &inst, &accType, &bal); err != nil {
			return nil, err
		}
		norm := NormalizeIssuerShortName(inst)
		if norm == "" {
			norm = strings.TrimSpace(inst)
		}
		accInstitution[id] = norm
		if strings.EqualFold(accType, "BANK") {
			bankBalances[norm] += int64(math.Round(bal * 100))
		}
	}
	if err := accRows.Err(); err != nil {
		return nil, err
	}

	billRows, err := db.QueryContext(ctx, `
		SELECT id, account_id, due_date, total_amount
		FROM finance_credit_bills
		WHERE user_id = ? AND UPPER(status) = 'OPEN' AND total_amount > 0
	`, userID)
	if err != nil {
		return nil, err
	}
	defer billRows.Close()

	var out []ProactiveAlertCandidate
	for billRows.Next() {
		var billID, accID, dueStr string
		var total float64
		if err := billRows.Scan(&billID, &accID, &dueStr, &total); err != nil {
			return nil, err
		}
		due := parseFlexibleTime(dueStr)
		if due.IsZero() {
			continue
		}
		daysLeft := int(math.Ceil(due.Sub(now).Hours() / 24))
		if daysLeft < 0 || daysLeft > 5 {
			continue
		}
		inst := accInstitution[accID]
		if inst == "" {
			continue
		}
		billCents := int64(math.Round(total * 100))
		avail := bankBalances[inst]
		if avail >= billCents {
			continue
		}
		shortfall := billCents - avail
		donor, donorBal := findBestDonorBank(bankBalances, inst, shortfall)
		detail := fmt.Sprintf("Saldo %s (%s) abaixo da fatura (%s, D-%d).", inst, formatCentsBRL(avail), formatCentsBRL(billCents), daysLeft)
		if donor != "" {
			detail += fmt.Sprintf(" Transfira %s de %s (saldo %s).", formatCentsBRL(shortfall), donor, formatCentsBRL(donorBal))
		}
		out = append(out, ProactiveAlertCandidate{
			Fingerprint: fmt.Sprintf("liq_gap:%s:%s", billID, due.Format("2006-01-02")),
			Kind:        "liquidity_gap",
			Severity:    "high",
			Title:       fmt.Sprintf("Falta saldo no %s para fatura", inst),
			Detail:      detail,
			AmountCents: shortfall,
			AccountID:   accID,
		})
	}
	return out, billRows.Err()
}

func findBestDonorBank(balances map[string]int64, targetInst string, shortfall int64) (string, int64) {
	bestName := ""
	var bestBal int64
	for inst, bal := range balances {
		if strings.EqualFold(inst, targetInst) || bal <= 0 {
			continue
		}
		if bal >= shortfall && (bestName == "" || bal > bestBal) {
			bestName, bestBal = inst, bal
		}
	}
	return bestName, bestBal
}

func formatCentsBRL(cents int64) string {
	neg := cents < 0
	if neg {
		cents = -cents
	}
	reais := cents / 100
	rem := cents % 100
	s := fmt.Sprintf("R$ %d,%02d", reais, rem)
	if neg {
		return "-" + s
	}
	return s
}
