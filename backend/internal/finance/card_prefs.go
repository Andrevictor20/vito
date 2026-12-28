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

// CardPref guarda preferências editáveis pelo Vito sobre um cartão (sem mutar dados do Pluggy).
type CardPref struct {
	AccountID        string `json:"account_id"`
	UserID           string `json:"user_id"`
	IsThirdPartyCard bool   `json:"is_third_party_card"`
	ClosingDay       int    `json:"closing_day"`
	DueDay           int    `json:"due_day"`
	UpdatedAt        string `json:"updated_at"`
}

// UpsertCardPrefs salva ou atualiza preferências de um cartão (cartão de terceiro, fechamento e vencimento).
func UpsertCardPrefs(ctx context.Context, db *sql.DB, userID string, pref CardPref) (CardPref, error) {
	pref.AccountID = strings.TrimSpace(pref.AccountID)
	if pref.AccountID == "" {
		return pref, fmt.Errorf("account_id obrigatório")
	}
	if pref.ClosingDay < 0 || pref.ClosingDay > 31 || pref.DueDay < 0 || pref.DueDay > 31 {
		return pref, fmt.Errorf("closing_day e due_day devem estar entre 1 e 31")
	}
	pref.UserID = userID
	pref.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	isThird := 0
	if pref.IsThirdPartyCard {
		isThird = 1
	}
	var closing, due any
	if pref.ClosingDay > 0 {
		closing = pref.ClosingDay
	}
	if pref.DueDay > 0 {
		due = pref.DueDay
	}
	_, err := db.ExecContext(ctx, `
		INSERT INTO finance_card_prefs (account_id, user_id, is_third_party_card, closing_day, due_day, updated_at)
		VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT(account_id) DO UPDATE SET
			is_third_party_card = excluded.is_third_party_card,
			closing_day = COALESCE(excluded.closing_day, finance_card_prefs.closing_day),
			due_day = COALESCE(excluded.due_day, finance_card_prefs.due_day),
			updated_at = excluded.updated_at
		WHERE finance_card_prefs.user_id = excluded.user_id
	`, pref.AccountID, userID, isThird, closing, due, pref.UpdatedAt)
	return pref, err
}

// ListCardPrefs lista todas as preferências de cartão do usuário.
func ListCardPrefs(ctx context.Context, db *sql.DB, userID string) (map[string]CardPref, error) {
	out := map[string]CardPref{}
	rows, err := db.QueryContext(ctx, `
		SELECT account_id, user_id, is_third_party_card, COALESCE(closing_day, 0), COALESCE(due_day, 0), updated_at
		FROM finance_card_prefs WHERE user_id = ?
	`, userID)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var p CardPref
		var isThird int
		if err := rows.Scan(&p.AccountID, &p.UserID, &isThird, &p.ClosingDay, &p.DueDay, &p.UpdatedAt); err != nil {
			continue
		}
		p.IsThirdPartyCard = isThird == 1
		out[p.AccountID] = p
	}
	return out, nil
}

// TransactionPatch atualiza campos editáveis pelo Vito em enriched_transactions (sem alterar dados brutos do Pluggy).
type TransactionPatch struct {
	IsMine        *bool
	SpaceScope    *string
	TaxDeductible *bool
	CategoryPT    *string
}

// UpdateEnrichedTransactionPrefs atualiza is_mine, space_scope, tax_deductible ou category_pt
// recalculando flow_type e net_amount_cents para cartões de terceiro.
func UpdateEnrichedTransactionPrefs(ctx context.Context, db *sql.DB, userID, txID string, patch TransactionPatch) error {
	var accountID, flowType string
	var amountCents int64
	var curIsMine, curTax int
	var curScope, curCat string
	err := db.QueryRowContext(ctx, `
		SELECT account_id, flow_type, amount_cents, is_mine, space_scope, tax_deductible, category_pt
		FROM enriched_transactions
		WHERE user_id = ? AND pluggy_tx_id = ?
	`, userID, txID).Scan(&accountID, &flowType, &amountCents, &curIsMine, &curScope, &curTax, &curCat)
	if err != nil {
		return err
	}
	prefs, _ := ListCardPrefs(ctx, db, userID)
	isThirdCard := prefs[accountID].IsThirdPartyCard

	newIsMine := curIsMine == 1
	if patch.IsMine != nil {
		newIsMine = *patch.IsMine
	}
	newScope := curScope
	if patch.SpaceScope != nil {
		newScope = normalizeSpaceScope(*patch.SpaceScope, false)
	}
	newTax := curTax
	if patch.TaxDeductible != nil {
		if *patch.TaxDeductible {
			newTax = 1
		} else {
			newTax = 0
		}
	}
	newCat := curCat
	if patch.CategoryPT != nil && strings.TrimSpace(*patch.CategoryPT) != "" {
		newCat = strings.TrimSpace(*patch.CategoryPT)
	}

	newFlow := flowType
	newNet := absInt64(amountCents)
	if isThirdCard {
		if newIsMine {
			if newFlow == FlowThirdPartyExcluded {
				newFlow = FlowExpense
			}
		} else {
			newFlow = FlowThirdPartyExcluded
			newNet = 0
		}
	}
	mineInt := 0
	if newIsMine {
		mineInt = 1
	}
	_, err = db.ExecContext(ctx, `
		UPDATE enriched_transactions
		SET is_mine = ?, space_scope = ?, tax_deductible = ?, category_pt = ?,
		    flow_type = ?, net_amount_cents = ?, updated_at = ?
		WHERE user_id = ? AND pluggy_tx_id = ?
	`, mineInt, newScope, newTax, newCat, newFlow, newNet, time.Now().UTC().Format(time.RFC3339), userID, txID)
	return err
}

// BestCardRecommendation representa o cartão com maior prazo até o vencimento hoje.
type BestCardRecommendation struct {
	AccountID          string `json:"account_id"`
	Institution        string `json:"institution"`
	AvailableLimitCents int64 `json:"available_limit_cents"`
	ClosingDay         int    `json:"closing_day"`
	DueDay             int    `json:"due_day"`
	DaysUntilDue       int    `json:"days_until_due"`
	Reason             string `json:"reason"`
}

// RecommendBestCardToday calcula o melhor cartão próprio para comprar hoje usando closing_day e due_day.
func RecommendBestCardToday(ctx context.Context, db *sql.DB, userID string, amountCents int64, now time.Time) (BestCardRecommendation, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	prefs, _ := ListCardPrefs(ctx, db, userID)
	rows, err := db.QueryContext(ctx, `
		SELECT id, institution_name, COALESCE(credit_limit, 0), COALESCE(balance, 0),
		       COALESCE(closing_day, 0), COALESCE(due_day, 0)
		FROM finance_accounts
		WHERE user_id = ? AND UPPER(account_type) = 'CREDIT'
	`, userID)
	if err != nil {
		return BestCardRecommendation{}, err
	}
	defer rows.Close()

	var candidates []BestCardRecommendation
	for rows.Next() {
		var id, inst string
		var limitVal, balVal float64
		var accClose, accDue int
		if err := rows.Scan(&id, &inst, &limitVal, &balVal, &accClose, &accDue); err != nil {
			continue
		}
		p := prefs[id]
		if p.IsThirdPartyCard {
			continue
		}
		closingDay := p.ClosingDay
		if closingDay <= 0 {
			closingDay = accClose
		}
		dueDay := p.DueDay
		if dueDay <= 0 {
			dueDay = accDue
		}
		avail := int64(math.Round((limitVal - math.Abs(balVal)) * 100))
		if amountCents > 0 && limitVal > 0 && avail < amountCents {
			continue
		}
		days := estimateDaysUntilDue(now, closingDay, dueDay)
		name := NormalizeIssuerShortName(inst)
		if name == "" {
			name = inst
		}
		candidates = append(candidates, BestCardRecommendation{
			AccountID:           id,
			Institution:         name,
			AvailableLimitCents: avail,
			ClosingDay:          closingDay,
			DueDay:              dueDay,
			DaysUntilDue:        days,
		})
	}
	if len(candidates) == 0 {
		return BestCardRecommendation{}, fmt.Errorf("nenhum cartão próprio disponível encontrado")
	}
	sort.SliceStable(candidates, func(i, j int) bool {
		if candidates[i].DaysUntilDue != candidates[j].DaysUntilDue {
			return candidates[i].DaysUntilDue > candidates[j].DaysUntilDue
		}
		return candidates[i].AvailableLimitCents > candidates[j].AvailableLimitCents
	})
	best := candidates[0]
	if best.DaysUntilDue > 0 {
		best.Reason = fmt.Sprintf("Passa no %s — você ganha cerca de %d dias até pagar.", best.Institution, best.DaysUntilDue)
	} else {
		best.Reason = fmt.Sprintf("Passa no %s — é o cartão próprio com maior folga de limite.", best.Institution)
	}
	return best, nil
}

func estimateDaysUntilDue(now time.Time, closingDay, dueDay int) int {
	if closingDay <= 0 || dueDay <= 0 {
		return 0
	}
	y, m, d := now.Date()
	nextClose := time.Date(y, m, clampDay(closingDay, y, m), 0, 0, 0, 0, time.UTC)
	if !nextClose.After(now) {
		nextClose = time.Date(y, m+1, clampDay(closingDay, y, m+1), 0, 0, 0, 0, time.UTC)
	}
	dueMonth := nextClose.Month()
	dueYear := nextClose.Year()
	if dueDay <= closingDay {
		dueMonth++
	}
	dueDate := time.Date(dueYear, dueMonth, clampDay(dueDay, dueYear, dueMonth), 0, 0, 0, 0, time.UTC)
	diff := int(dueDate.Sub(time.Date(y, m, d, 0, 0, 0, 0, time.UTC)).Hours() / 24)
	if diff < 0 {
		return 0
	}
	return diff
}

func clampDay(day, year int, month time.Month) int {
	last := time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
	if day > last {
		return last
	}
	if day < 1 {
		return 1
	}
	return day
}

// ThirdPartySettlement resume quanto é seu vs. quanto é do titular no cartão de terceiro.
type ThirdPartySettlement struct {
	AccountID          string `json:"account_id"`
	MineTotalCents     int64  `json:"mine_total_cents"`
	OthersTotalCents   int64  `json:"others_total_cents"`
	MineCount          int    `json:"mine_count"`
	OthersCount        int    `json:"others_count"`
	Month              string `json:"month"`
	SuggestedWhatsApp  string `json:"suggested_whatsapp"`
}

// BuildThirdPartySettlement gera o acerto do mês para um cartão marcado como de terceiro.
func BuildThirdPartySettlement(ctx context.Context, db *sql.DB, userID, accountID, month string) (ThirdPartySettlement, error) {
	if strings.TrimSpace(month) == "" {
		month = time.Now().UTC().Format("2006-01")
	}
	res := ThirdPartySettlement{AccountID: accountID, Month: month}
	rows, err := db.QueryContext(ctx, `
		SELECT is_mine, ABS(amount_cents)
		FROM enriched_transactions
		WHERE user_id = ? AND account_id = ? AND date LIKE ?
	`, userID, accountID, month+"%")
	if err != nil {
		return res, err
	}
	defer rows.Close()
	for rows.Next() {
		var isMine int
		var cents int64
		if err := rows.Scan(&isMine, &cents); err != nil {
			continue
		}
		if isMine == 1 {
			res.MineTotalCents += cents
			res.MineCount++
		} else {
			res.OthersTotalCents += cents
			res.OthersCount++
		}
	}
	res.SuggestedWhatsApp = fmt.Sprintf(
		"Acerto %s: minhas compras no cartão somam %s (%d itens).",
		month, formatBRLCents(res.MineTotalCents), res.MineCount,
	)
	return res, nil
}
