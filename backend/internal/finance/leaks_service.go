package finance

import (
	"context"
	"math"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func (r *sqliteFinanceProRepo) GetLeaksAudit(ctx context.Context, userID string, months int) (*domain.FinanceLeaksReport, error) {
	if months <= 0 || months > 24 {
		months = 12
	}
	since := time.Now().UTC().AddDate(0, -months, 0)
	report := &domain.FinanceLeaksReport{
		Months:                   months,
		Groups:                   []domain.FinanceLeakGroup{},
		OverlappingSubscriptions: []domain.FinanceOverlappingSubGroup{},
	}

	groupOrder := []string{"Tarifas Bancárias", "Anuidades", "Juros & Multas", "IOF"}
	groupMap := map[string]*domain.FinanceLeakGroup{}
	for _, g := range groupOrder {
		groupMap[g] = &domain.FinanceLeakGroup{Group: g, Items: []domain.FinanceLeakItem{}}
	}

	// 1. Encargos registrados nas faturas de cartão (finance_charges)
	billRows, err := r.db.QueryContext(ctx, `
		SELECT b.id, b.due_date, COALESCE(b.finance_charges, 0), COALESCE(a.institution_name, '')
		FROM finance_credit_bills b
		LEFT JOIN finance_accounts a ON a.id = b.account_id
		WHERE b.user_id = ? AND COALESCE(b.finance_charges, 0) > 0 AND b.due_date >= ?
		ORDER BY b.due_date DESC
	`, userID, since.Format("2006-01-02"))
	if err == nil {
		defer billRows.Close()
		for billRows.Next() {
			var id, dueDate, inst string
			var amt float64
			if sErr := billRows.Scan(&id, &dueDate, &amt, &inst); sErr != nil {
				continue
			}
			g := groupMap["Juros & Multas"]
			g.Total += amt
			g.Count++
			g.Items = append(g.Items, domain.FinanceLeakItem{
				ID:          id,
				Title:       "Encargos de fatura " + inst,
				Group:       "Juros & Multas",
				Amount:      amt,
				OccurredAt:  dueDate,
				AccountName: inst,
			})
		}
	}

	// 2. Transações de tarifa, anuidade, juros/multas e IOF
	txRows, err := r.db.QueryContext(ctx, `
		SELECT t.id, COALESCE(NULLIF(t.clean_merchant_name,''), t.description),
		       ABS(t.amount), t.occurred_at, COALESCE(a.institution_name, '')
		FROM finance_transactions t
		LEFT JOIN finance_accounts a ON a.id = t.account_id
		WHERE t.user_id = ? AND t.amount < 0
		  AND COALESCE(t.exclude_from_totals, 0) = 0
		  AND t.occurred_at >= ?
		ORDER BY t.occurred_at DESC
	`, userID, since)
	if err == nil {
		defer txRows.Close()
		for txRows.Next() {
			var id, title, inst string
			var amt float64
			var occ time.Time
			if sErr := txRows.Scan(&id, &title, &amt, &occ, &inst); sErr != nil {
				continue
			}
			grp := classifyLeakGroup(title)
			if grp == "" {
				continue
			}
			g := groupMap[grp]
			g.Total += amt
			g.Count++
			g.Items = append(g.Items, domain.FinanceLeakItem{
				ID:          id,
				Title:       title,
				Group:       grp,
				Amount:      amt,
				OccurredAt:  occ.UTC().Format("2006-01-02"),
				AccountName: inst,
			})
		}
	}

	for _, name := range groupOrder {
		g := groupMap[name]
		g.Total = math.Round(g.Total*100) / 100
		if g.Count > 0 {
			report.Total12M += g.Total
			report.Groups = append(report.Groups, *g)
		}
	}
	report.Total12M = math.Round(report.Total12M*100) / 100

	// 3. Assinaturas sobrepostas por grupo funcional
	subRows, err := r.db.QueryContext(ctx, `
		SELECT COALESCE(NULLIF(clean_merchant_name,''), description) AS merchant,
		       COALESCE(category, 'Assinaturas'), ABS(amount), occurred_at
		FROM finance_transactions
		WHERE user_id = ? AND is_recurring = 1 AND amount < 0 AND COALESCE(exclude_from_totals, 0) = 0
		ORDER BY occurred_at DESC
	`, userID)
	if err == nil {
		defer subRows.Close()
		seenMerchant := map[string]bool{}
		byCluster := map[string][]domain.SubscriptionItem{}
		for subRows.Next() {
			var sub domain.SubscriptionItem
			if sErr := subRows.Scan(&sub.MerchantName, &sub.Category, &sub.Amount, &sub.LastChargedAt); sErr != nil {
				continue
			}
			key := strings.ToLower(strings.TrimSpace(sub.MerchantName))
			if seenMerchant[key] {
				continue
			}
			seenMerchant[key] = true
			sub.Frequency = "monthly"
			cluster := classifyOverlapCluster(sub.MerchantName)
			if cluster != "" {
				byCluster[cluster] = append(byCluster[cluster], sub)
			}
		}
		for cluster, svcs := range byCluster {
			if len(svcs) < 2 {
				continue
			}
			tot := 0.0
			for _, s := range svcs {
				tot += s.Amount
			}
			report.OverlappingSubscriptions = append(report.OverlappingSubscriptions, domain.FinanceOverlappingSubGroup{
				Category:     cluster,
				MonthlyTotal: math.Round(tot*100) / 100,
				Services:     svcs,
			})
		}
	}

	return report, nil
}

func classifyLeakGroup(title string) string {
	low := strings.ToLower(title)
	switch {
	case strings.Contains(low, "iof"):
		return "IOF"
	case strings.Contains(low, "anuidade"):
		return "Anuidades"
	case strings.Contains(low, "juros") || strings.Contains(low, "multa") || strings.Contains(low, "encargo") || strings.Contains(low, "rotativo") || strings.Contains(low, "mora"):
		return "Juros & Multas"
	case strings.Contains(low, "tarifa") || strings.Contains(low, "pacote de serv") || strings.Contains(low, "cesta de serv") || strings.Contains(low, "manutenção de conta") || strings.Contains(low, "manutencao de conta"):
		return "Tarifas Bancárias"
	default:
		return ""
	}
}

func classifyOverlapCluster(merchant string) string {
	low := strings.ToLower(merchant)
	switch {
	case containsAny(low, "netflix", "prime video", "amazon prime", "max", "hbo", "disney", "globoplay", "paramount", "apple tv", "premiere"):
		return "Streaming Vídeo"
	case containsAny(low, "spotify", "deezer", "apple music", "youtube music", "tidal"):
		return "Música"
	case containsAny(low, "icloud", "google one", "dropbox", "onedrive"):
		return "Cloud Storage"
	case containsAny(low, "chatgpt", "openai", "claude", "cursor", "copilot"):
		return "IA"
	default:
		return ""
	}
}

func containsAny(s string, terms ...string) bool {
	for _, t := range terms {
		if strings.Contains(s, t) {
			return true
		}
	}
	return false
}
