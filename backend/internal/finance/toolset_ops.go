package finance

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type financeToolParams struct {
	Query           string  `json:"query"`
	Category        string  `json:"category"`
	Limit           int     `json:"limit"`
	TargetAmount    float64 `json:"target_amount"`
	Months          int     `json:"months"`
	ScopeType       string  `json:"scope_type"`
	Title           string  `json:"title"`
	AccountID       string  `json:"account_id"`
	MerchantPattern string  `json:"merchant_pattern"`
	PeriodType      string  `json:"period_type"`
	AlertThreshold  int     `json:"alert_threshold"`
}

func (t *FinanceToolset) execGetSummary(ctx context.Context, userID string, isVoice bool) (*domain.ToolExecutionResult, error) {
	summary, err := t.svc.GetFinancialSummary(ctx, userID)
	if err != nil {
		return nil, err
	}
	if isVoice {
		text := fmt.Sprintf("Você pode gastar até %s por dia neste mês. Seu saldo consolidado é %s e as faturas abertas somam %s.",
			formatBRL(summary.SafeToSpendDaily), formatBRL(summary.ConsolidatedBalance), formatBRL(summary.OpenInvoicesTotal))
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: text, SummaryForUser: text, Data: summary}, nil
	}
	text := fmt.Sprintf(
		"Disponível por dia: R$ %.2f | Saldo consolidado: R$ %.2f | Gastos do mês: R$ %.2f | Faturas abertas: R$ %.2f | Instituições conectadas: %d.",
		summary.SafeToSpendDaily, summary.ConsolidatedBalance, summary.MonthExpenses, summary.OpenInvoicesTotal, summary.ConnectedInstitutionsCount,
	)
	var userSb strings.Builder
	userSb.WriteString("**Resumo financeiro**\n")
	userSb.WriteString(fmt.Sprintf("- **Disponível por dia:** %s\n", formatBRL(summary.SafeToSpendDaily)))
	userSb.WriteString(fmt.Sprintf("- **Saldo consolidado:** %s\n", formatBRL(summary.ConsolidatedBalance)))
	userSb.WriteString(fmt.Sprintf("- **Gastos do mês:** %s\n", formatBRL(summary.MonthExpenses)))
	userSb.WriteString(fmt.Sprintf("- **Faturas abertas:** %s", formatBRL(summary.OpenInvoicesTotal)))

	if accounts, accErr := t.svc.ListAccounts(ctx, userID); accErr == nil && len(accounts) > 0 {
		var accLines []string
		var userAccLines []string
		for _, acc := range accounts {
			accLines = append(accLines, fmt.Sprintf("- %s (%s, %s): R$ %.2f", sanitizeFinanceText(acc.Name), sanitizeFinanceText(acc.InstitutionName), acc.AccountType, acc.Balance))
			userAccLines = append(userAccLines, fmt.Sprintf("- %s: %s", formatAccountDisplay(acc), formatBRL(acc.Balance)))
		}
		text += "\nContas conectadas:\n" + strings.Join(accLines, "\n")
		userSb.WriteString("\n\n**Contas conectadas**\n" + strings.Join(userAccLines, "\n"))
	}
	text += "\n(Regra PT-BR: use sempre 'Saldo livre' e 'parcelamento'/'parcelas', nunca 'Safe-to-Spend' nem 'instalação'. O Vito não executa Pix ou transferências bancárias diretas — apenas prepara lembrete ou rascunho para confirmação.)"
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  text,
		SummaryForUser: userSb.String(),
		Data:           summary,
		Cards: []domain.ChatCard{{
			ID:    "finance-summary",
			Type:  "finance_summary",
			Title: "Resumo Financeiro",
			Data: map[string]any{
				"safe_to_spend_daily":  summary.SafeToSpendDaily,
				"consolidated_balance": summary.ConsolidatedBalance,
				"open_invoices_total":  summary.OpenInvoicesTotal,
				"month_expenses":       summary.MonthExpenses,
			},
		}},
	}, nil
}

func (t *FinanceToolset) execGetAccounts(ctx context.Context, userID string) (*domain.ToolExecutionResult, error) {
	accounts, err := t.svc.ListAccounts(ctx, userID)
	if err != nil {
		return nil, err
	}
	if len(accounts) == 0 {
		msg := "Nenhuma conta conectada no momento."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg, Data: accounts}, nil
	}
	lines := make([]string, 0, len(accounts))
	userLines := make([]string, 0, len(accounts))
	for _, acc := range accounts {
		extra := ""
		userExtra := ""
		if acc.AvailableCreditLimit != nil {
			extra = fmt.Sprintf(" | limite disponível R$ %.2f", *acc.AvailableCreditLimit)
			userExtra = fmt.Sprintf(" · limite disponível %s", formatBRL(*acc.AvailableCreditLimit))
		}
		lines = append(lines, fmt.Sprintf("- %s (%s, %s, id=%s): saldo/fatura R$ %.2f%s", sanitizeFinanceText(acc.Name), sanitizeFinanceText(acc.InstitutionName), acc.AccountType, acc.ID, acc.Balance, extra))
		userLines = append(userLines, fmt.Sprintf("- %s: %s%s", formatAccountDisplay(acc), formatBRL(acc.Balance), userExtra))
	}
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  fmt.Sprintf("Contas conectadas (%d):\n%s", len(accounts), strings.Join(lines, "\n")),
		SummaryForUser: fmt.Sprintf("**Contas conectadas (%d)**\n%s", len(accounts), strings.Join(userLines, "\n")),
		Data:           accounts,
	}, nil
}

func (t *FinanceToolset) execListTransactions(ctx context.Context, userID string, params financeToolParams, isVoice bool) (*domain.ToolExecutionResult, error) {
	limit := params.Limit
	if limit <= 0 || limit > 50 {
		limit = 15
	}
	txs, err := t.svc.ListTransactions(ctx, userID, limit, 0)
	if err != nil {
		return nil, err
	}
	q := strings.ToLower(strings.TrimSpace(params.Query))
	cat := strings.ToLower(strings.TrimSpace(params.Category))
	accIDFilter := strings.TrimSpace(params.AccountID)
	matchedAccountIDs := t.matchAccountIDsByQuery(ctx, userID, q, accIDFilter)

	var lines []string
	var userLines []string
	var filtered []domain.FinanceTransaction
	for _, tx := range txs {
		if !transactionMatchesFilter(tx, q, cat, accIDFilter, matchedAccountIDs) {
			continue
		}
		filtered = append(filtered, tx)
		lines = append(lines, fmt.Sprintf("- %s: R$ %.2f (%s, %s)", sanitizeFinanceText(tx.Description), tx.Amount, sanitizeFinanceText(tx.Category), tx.OccurredAt.Format("02/01")))
		userLines = append(userLines, fmt.Sprintf("- **%s:** %s (%s · %s)", sanitizeFinanceText(tx.Description), formatBRL(tx.Amount), sanitizeFinanceText(tx.Category), tx.OccurredAt.Format("02/01")))
	}
	if len(lines) == 0 {
		msg := "Nenhuma transação encontrada para os filtros informados."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg, Data: []domain.FinanceTransaction{}}, nil
	}
	if isVoice && len(lines) > 3 {
		lines = lines[:3]
		userLines = userLines[:3]
	}
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  fmt.Sprintf("Transações (%d):\n%s", len(filtered), strings.Join(lines, "\n")),
		SummaryForUser: fmt.Sprintf("**Transações (%d)**\n%s", len(filtered), strings.Join(userLines, "\n")),
		Data:           filtered,
	}, nil
}

func (t *FinanceToolset) matchAccountIDsByQuery(ctx context.Context, userID, q, accIDFilter string) map[string]bool {
	matched := make(map[string]bool)
	if q == "" || accIDFilter != "" {
		return matched
	}
	accounts, err := t.svc.ListAccounts(ctx, userID)
	if err != nil {
		return matched
	}
	for _, acc := range accounts {
		inst := strings.ToLower(acc.InstitutionName)
		name := strings.ToLower(acc.Name)
		if (inst != "" && (strings.Contains(inst, q) || strings.Contains(q, inst))) ||
			(name != "" && (strings.Contains(name, q) || strings.Contains(q, name))) {
			matched[acc.ID] = true
		}
	}
	return matched
}

func transactionMatchesFilter(tx domain.FinanceTransaction, q, cat, accIDFilter string, matchedAccounts map[string]bool) bool {
	if accIDFilter != "" && tx.AccountID != accIDFilter && tx.PluggyAccountID != accIDFilter {
		return false
	}
	if q != "" {
		textMatch := strings.Contains(strings.ToLower(tx.Description+" "+tx.CleanMerchantName), q)
		if !textMatch && !matchedAccounts[tx.AccountID] {
			return false
		}
	}
	if cat != "" && !strings.Contains(strings.ToLower(tx.Category), cat) {
		return false
	}
	return true
}

func (t *FinanceToolset) execGetBudgets(ctx context.Context, userID string) (*domain.ToolExecutionResult, error) {
	if t.repo == nil {
		msg := "Nenhum orçamento ou meta cadastrada."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg}, nil
	}
	items, err := t.repo.ListBudgetsAndGoals(ctx, userID)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		msg := "Nenhum orçamento ou meta cadastrada."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg, Data: items}, nil
	}
	lines := make([]string, 0, len(items))
	userLines := make([]string, 0, len(items))
	for _, it := range items {
		lines = append(lines, fmt.Sprintf("- [%s] %s: R$ %.2f / R$ %.2f", it.Kind, sanitizeFinanceText(it.Title), it.CurrentAmount, it.TargetAmount))
		userLines = append(userLines, fmt.Sprintf("- **%s** (%s): %s / %s", sanitizeFinanceText(it.Title), formatBudgetKindPT(it.Kind), formatBRL(it.CurrentAmount), formatBRL(it.TargetAmount)))
	}
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  "Orçamentos e metas:\n" + strings.Join(lines, "\n"),
		SummaryForUser: "**Orçamentos e metas**\n" + strings.Join(userLines, "\n"),
		Data:           items,
	}, nil
}

func (t *FinanceToolset) execGetCards(ctx context.Context, userID string) (*domain.ToolExecutionResult, error) {
	accounts, err := t.svc.ListAccounts(ctx, userID)
	if err != nil {
		return nil, err
	}
	var cards []domain.FinanceAccount
	var lines []string
	var userLines []string
	for _, acc := range accounts {
		if !strings.EqualFold(string(acc.AccountType), "CREDIT") {
			continue
		}
		cards = append(cards, acc)
		avail := 0.0
		if acc.AvailableCreditLimit != nil {
			avail = *acc.AvailableCreditLimit
		}
		lines = append(lines, fmt.Sprintf("- %s (%s): fatura R$ %.2f | limite disponível R$ %.2f", sanitizeFinanceText(acc.Name), sanitizeFinanceText(acc.InstitutionName), acc.Balance, avail))
		userLines = append(userLines, fmt.Sprintf("- %s: fatura %s · limite disponível %s", formatAccountDisplay(acc), formatBRL(acc.Balance), formatBRL(avail)))
	}
	if len(cards) == 0 {
		msg := "Nenhum cartão de crédito conectado."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg, Data: cards}, nil
	}
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  "Cartões de crédito:\n" + strings.Join(lines, "\n"),
		SummaryForUser: "**Cartões de crédito**\n" + strings.Join(userLines, "\n"),
		Data:           cards,
	}, nil
}

func (t *FinanceToolset) execSpendingByCategory(ctx context.Context, userID, categoryFilter string) (*domain.ToolExecutionResult, error) {
	summary, err := t.svc.GetFinancialSummary(ctx, userID)
	if err != nil {
		return nil, err
	}
	catFilter := strings.ToLower(strings.TrimSpace(categoryFilter))
	var lines []string
	var userLines []string
	for _, c := range summary.CategorySpending {
		if catFilter != "" && !strings.Contains(strings.ToLower(c.Category), catFilter) {
			continue
		}
		lines = append(lines, fmt.Sprintf("- %s: R$ %.2f (%.1f%% do mês, variação %.1f%%)", sanitizeFinanceText(c.Category), c.TotalAmount, c.Percentage, c.DeltaPercent))
		userLines = append(userLines, fmt.Sprintf("- **%s:** %s (%.1f%% do mês)", sanitizeFinanceText(c.Category), formatBRL(c.TotalAmount), c.Percentage))
	}
	if len(lines) == 0 {
		msg := "Sem gastos registrados por categoria neste mês."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg, Data: summary.CategorySpending}, nil
	}
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  "Gastos por categoria:\n" + strings.Join(lines, "\n"),
		SummaryForUser: "**Gastos por categoria**\n" + strings.Join(userLines, "\n"),
		Data:           summary.CategorySpending,
	}, nil
}

func (t *FinanceToolset) execDetectSubscriptions(ctx context.Context, userID string, isVoice bool) (*domain.ToolExecutionResult, error) {
	summary, err := t.svc.GetFinancialSummary(ctx, userID)
	if err != nil {
		return nil, err
	}
	var bills []RecurringBill
	var recurringTotal float64
	if t.adkV2 != nil && t.adkV2.db != nil {
		if rawBills, bErr := ListRecurringBills(ctx, t.adkV2.db, userID); bErr == nil && len(rawBills) > 0 {
			var cents int64
			for _, b := range rawBills {
				if strings.EqualFold(b.Status, "dismissed") {
					continue
				}
				bills = append(bills, b)
				cents += b.ExpectedAmountCents
			}
			recurringTotal = float64(cents) / 100.0
		}
	}
	if len(summary.Subscriptions) == 0 && len(bills) == 0 {
		msg := "Nenhuma assinatura recorrente detectada."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg, Data: summary.Subscriptions}, nil
	}
	subTotal := 0.0
	subLines := make([]string, 0, len(summary.Subscriptions))
	subUserLines := make([]string, 0, len(summary.Subscriptions))
	for _, sub := range summary.Subscriptions {
		subTotal += sub.Amount
		reaj, userReaj := "", ""
		if sub.IsPriceIncreased {
			reaj = fmt.Sprintf(" [REAJUSTE de R$ %.2f]", sub.PreviousAmount)
			userReaj = fmt.Sprintf(" · reajuste de %s", formatBRL(sub.PreviousAmount))
		}
		subLines = append(subLines, fmt.Sprintf("- %s: R$ %.2f (%s)%s", sanitizeFinanceText(sub.MerchantName), sub.Amount, sub.Frequency, reaj))
		subUserLines = append(subUserLines, fmt.Sprintf("- **%s:** %s (%s)%s", sanitizeFinanceText(sub.MerchantName), formatBRL(sub.Amount), formatFrequencyPT(sub.Frequency), userReaj))
	}
	billLines := make([]string, 0, len(bills))
	billUserLines := make([]string, 0, len(bills))
	for _, b := range bills {
		amt := float64(b.ExpectedAmountCents) / 100.0
		billLines = append(billLines, fmt.Sprintf("- %s: R$ %.2f (dia %d)", sanitizeFinanceText(b.Name), amt, b.DueDay))
		billUserLines = append(billUserLines, fmt.Sprintf("- **%s:** %s (dia %d)", sanitizeFinanceText(b.Name), formatBRL(amt), b.DueDay))
	}
	var data any = summary.Subscriptions
	if len(bills) > 0 {
		data = map[string]any{
			"subscriptions":   summary.Subscriptions,
			"recurring_bills": bills,
			"recurring_total": recurringTotal,
		}
	}
	if isVoice {
		var parts []string
		if len(summary.Subscriptions) > 0 {
			parts = append(parts, fmt.Sprintf("%d assinaturas recorrentes somando %s por mês", len(summary.Subscriptions), formatBRL(subTotal)))
		}
		if len(bills) > 0 {
			parts = append(parts, fmt.Sprintf("%d contas fixas e recorrentes somando %s", len(bills), formatBRL(recurringTotal)))
		}
		voiceMsg := "Você tem " + strings.Join(parts, " e ") + "."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: voiceMsg, SummaryForUser: voiceMsg, Data: data}, nil
	}
	var llmParts, userParts []string
	if len(summary.Subscriptions) > 0 {
		llmParts = append(llmParts, fmt.Sprintf("Assinaturas (%d, total R$ %.2f/mês):\n%s", len(summary.Subscriptions), subTotal, strings.Join(subLines, "\n")))
		userParts = append(userParts, fmt.Sprintf("**Assinaturas recorrentes (%d · total %s/mês)**\n%s", len(summary.Subscriptions), formatBRL(subTotal), strings.Join(subUserLines, "\n")))
	}
	if len(bills) > 0 {
		llmParts = append(llmParts, fmt.Sprintf("Contas fixas/recorrentes (%d, total R$ %.2f/mês):\n%s", len(bills), recurringTotal, strings.Join(billLines, "\n")))
		userParts = append(userParts, fmt.Sprintf("**Contas fixas/recorrentes (%d · total %s/mês)**\n%s", len(bills), formatBRL(recurringTotal), strings.Join(billUserLines, "\n")))
	}
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  strings.Join(llmParts, "\n\n"),
		SummaryForUser: strings.Join(userParts, "\n\n"),
		Data:           data,
	}, nil
}

func (t *FinanceToolset) execSimulateSavings(ctx context.Context, userID string, params financeToolParams) (*domain.ToolExecutionResult, error) {
	if params.TargetAmount <= 0 {
		msg := "Informe um valor alvo positivo para simular a meta."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg}, nil
	}
	months := params.Months
	if months <= 0 {
		months = 6
	}
	monthlySave := params.TargetAmount / float64(months)
	dailyImpact := monthlySave / 30.0
	summary, _ := t.svc.GetFinancialSummary(ctx, userID)
	newSafe := 0.0
	if summary != nil {
		newSafe = summary.SafeToSpendDaily - dailyImpact
	}
	msg := fmt.Sprintf("Para juntar R$ %.2f em %d meses, reserve R$ %.2f/mês (R$ %.2f/dia). Seu disponível por dia ajustado ficaria em R$ %.2f.", params.TargetAmount, months, monthlySave, dailyImpact, newSafe)
	userMsg := fmt.Sprintf("Para juntar **%s** em **%d meses**, reserve **%s/mês** (%s/dia). Seu saldo livre diário ajustado ficaria em **%s**.", formatBRL(params.TargetAmount), months, formatBRL(monthlySave), formatBRL(dailyImpact), formatBRL(newSafe))
	return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: userMsg, Data: map[string]any{"monthly_save": monthlySave, "daily_impact": dailyImpact, "adjusted_safe_to_spend": newSafe}}, nil
}

func (t *FinanceToolset) execLimitsStatus(ctx context.Context, userID, scopeType string) (*domain.ToolExecutionResult, error) {
	if t.limitSvc == nil {
		msg := "Motor de limites ainda não inicializado."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg}, nil
	}
	statuses, err := t.limitSvc.ListLimitsWithStatus(ctx, userID, domain.SpendingLimitScope(scopeType))
	if err != nil {
		return nil, err
	}
	if len(statuses) == 0 {
		msg := "Nenhum limite de gasto configurado ainda."
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: msg, SummaryForUser: msg, Data: statuses}, nil
	}
	lines := make([]string, 0, len(statuses))
	userLines := make([]string, 0, len(statuses))
	for _, st := range statuses {
		lines = append(lines, fmt.Sprintf("- [%s] %s: R$ %.2f / R$ %.2f (%.0f%% - %s)", st.Rule.ScopeType, sanitizeFinanceText(st.Rule.Title), st.SpentAmount, st.Rule.TargetAmount, st.PercentUsed, st.StatusLabel))
		userLines = append(userLines, fmt.Sprintf("- **%s** (%s): %s / %s (%.0f%% · %s)", sanitizeFinanceText(st.Rule.Title), formatLimitScopePT(st.Rule.ScopeType), formatBRL(st.SpentAmount), formatBRL(st.Rule.TargetAmount), st.PercentUsed, st.StatusLabel))
	}
	sorted := make([]domain.FinanceLimitStatus, len(statuses))
	copy(sorted, statuses)
	sort.Slice(sorted, func(i, j int) bool {
		return sorted[i].PercentUsed > sorted[j].PercentUsed
	})
	limitCards := make([]domain.ChatCard, 0, 3)
	for _, st := range sorted {
		if len(limitCards) >= 3 {
			break
		}
		limitCards = append(limitCards, domain.ChatCard{
			ID:    st.Rule.ID,
			Type:  "spending_limit_alert",
			Title: sanitizeFinanceText(st.Rule.Title),
			Data: map[string]any{
				"spent_amount":  st.SpentAmount,
				"target_amount": st.Rule.TargetAmount,
			},
		})
	}
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  "Limites de gasto:\n" + strings.Join(lines, "\n"),
		SummaryForUser: "**Limites de gasto**\n" + strings.Join(userLines, "\n"),
		Data:           statuses,
		Cards:          limitCards,
	}, nil
}

func (t *FinanceToolset) execUpsertLimit(ctx context.Context, userID string, params financeToolParams) (*domain.ToolExecutionResult, error) {
	if t.limitSvc == nil {
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: "Serviço de limites indisponível."}, nil
	}
	scope := domain.SpendingLimitScope(strings.ToUpper(strings.TrimSpace(params.ScopeType)))
	if scope == "" {
		scope = domain.LimitScopeCategory
	}
	thresholds := []int{80, 100}
	if params.AlertThreshold > 0 && params.AlertThreshold < 100 {
		thresholds = []int{params.AlertThreshold, 100}
	}
	rule := &domain.FinanceLimitRule{
		ScopeType:        scope,
		Title:            sanitizeFinanceText(params.Title),
		CategoryFilter:   sanitizeFinanceText(params.Category),
		AccountID:        params.AccountID,
		MerchantPattern:  sanitizeFinanceText(params.MerchantPattern),
		PeriodType:       domain.LimitPeriodType(strings.ToUpper(strings.TrimSpace(params.PeriodType))),
		TargetAmount:     params.TargetAmount,
		AlertThresholds:  thresholds,
		PaceAlertEnabled: true,
		NotifyChannels:   []string{"in_app", "push"},
		IncludePending:   true,
		IsActive:         true,
	}
	if rule.Title == "" {
		rule.Title = "Limite " + string(scope)
	}
	st, err := t.limitSvc.UpsertLimit(ctx, userID, rule)
	if err != nil {
		return nil, err
	}
	msg := fmt.Sprintf("Limite '%s' salvo: teto %s (consumo atual %s · %.0f%%).", st.Rule.Title, formatBRL(st.Rule.TargetAmount), formatBRL(st.SpentAmount), st.PercentUsed)
	return &domain.ToolExecutionResult{
		Status:         "COMPLETED",
		SummaryForLLM:  fmt.Sprintf("Limite '%s' salvo: teto R$ %.2f (consumo atual R$ %.2f / %.0f%%).", st.Rule.Title, st.Rule.TargetAmount, st.SpentAmount, st.PercentUsed),
		SummaryForUser: msg,
		Data:           st,
		Cards: []domain.ChatCard{{
			ID:          st.Rule.ID,
			Type:        "finance",
			Title:       st.Rule.Title,
			Subtitle:    fmt.Sprintf("Teto %s · %.0f%% usado", formatBRL(st.Rule.TargetAmount), st.PercentUsed),
			ActionLabel: "Ver finanças",
		}},
	}, nil
}
