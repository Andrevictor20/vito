package finance

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// RecurringBill representa uma conta fixa, assinatura, telefonia, água/luz ou fatura de cartão.
type RecurringBill struct {
	ID                  string  `json:"id"`
	UserID              string  `json:"user_id"`
	Name                string  `json:"name"`
	MerchantKey         string  `json:"merchant_key"`
	Kind                string  `json:"kind"` // subscription | telecom | utility | card_bill | manual
	ExpectedAmountCents int64   `json:"expected_amount_cents"`
	DueDay              int     `json:"due_day"`
	AccountID           string  `json:"account_id,omitempty"`
	IsVariable          bool    `json:"is_variable"`
	Source              string  `json:"source"`
	Status              string  `json:"status"` // active | suggested | paused | dismissed
	LastPaidAt          string  `json:"last_paid_at,omitempty"`
	Confidence          float64 `json:"confidence"`
}

type brCatalogEntry struct {
	pattern    string
	name       string
	kind       string
	isVariable bool
}

var brRecurringCatalog = []brCatalogEntry{
	{"spotify", "Spotify", "subscription", false},
	{"amazon prime", "Amazon Prime", "subscription", false},
	{"prime video", "Amazon Prime", "subscription", false},
	{"google one", "Google One", "subscription", false},
	{"google storage", "Google One", "subscription", false},
	{"netflix", "Netflix", "subscription", false},
	{"youtube", "YouTube Premium", "subscription", false},
	{"disney", "Disney+", "subscription", false},
	{"globoplay", "Globoplay", "subscription", false},
	{"icloud", "iCloud", "subscription", false},
	{"smartfit", "Smart Fit", "subscription", false},
	{"smart fit", "Smart Fit", "subscription", false},
	{"wellhub", "Wellhub", "subscription", false},
	{"gympass", "Gympass", "subscription", false},
	{"totalpass", "TotalPass", "subscription", false},
	{"claro", "Claro", "telecom", true},
	{"nio", "Nio", "telecom", true},
	{"vivo", "Vivo", "telecom", true},
	{"tim ", "TIM", "telecom", true},
	{"oi fibra", "Oi Fibra", "telecom", true},
	{"brisanet", "Brisanet", "telecom", true},
	{"desktop", "Desktop Internet", "telecom", true},
	{"algar", "Algar", "telecom", true},
	{"unifique", "Unifique", "telecom", true},
	{"cpfl", "Energia (CPFL)", "utility", true},
	{"energisa", "Energia (Energisa)", "utility", true},
	{"celesc", "Energia (Celesc)", "utility", true},
	{"coelba", "Energia (Coelba)", "utility", true},
	{"celpe", "Energia (Celpe)", "utility", true},
	{"edp", "Energia (EDP)", "utility", true},
	{"cedae", "Água (Cedae)", "utility", true},
	{"compesa", "Água (Compesa)", "utility", true},
	{"casan", "Água (Casan)", "utility", true},
	{"corsan", "Água (Corsan)", "utility", true},
	{"saae", "Conta de água (SAAE)", "utility", true},
	{"comgas", "Gás (Comgás)", "utility", true},
	{"unimed", "Plano de saúde (Unimed)", "utility", false},
	{"enel", "Energia (Enel)", "utility", true},
	{"cemig", "Energia (Cemig)", "utility", true},
	{"copel", "Energia (Copel)", "utility", true},
	{"neoenergia", "Energia (Neoenergia)", "utility", true},
	{"equatorial", "Energia (Equatorial)", "utility", true},
	{"light", "Energia (Light)", "utility", true},
	{"energia", "Energia elétrica", "utility", true},
	{"sabesp", "Água (Sabesp)", "utility", true},
	{"copasa", "Água (Copasa)", "utility", true},
	{"sanepar", "Água (Sanepar)", "utility", true},
	{"embasa", "Água (Embasa)", "utility", true},
	{"cagece", "Água (Cagece)", "utility", true},
	{"caesb", "Água (Caesb)", "utility", true},
	{"agua", "Conta de água", "utility", true},
	{"água", "Conta de água", "utility", true},
	{"saneamento", "Conta de água", "utility", true},
	{"condominio", "Condomínio", "utility", true},
	{"condomínio", "Condomínio", "utility", true},
	{"aluguel", "Aluguel", "utility", false},
	{"gas", "Gás", "utility", true},
	{"gás", "Gás", "utility", true},
}

func matchBRCatalog(text string) (brCatalogEntry, bool) {
	tl := strings.ToLower(strings.TrimSpace(text))
	for _, entry := range brRecurringCatalog {
		if strings.Contains(tl, entry.pattern) {
			return entry, true
		}
	}
	return brCatalogEntry{}, false
}

// SyncRecurringBills detecta e atualiza contas recorrentes (catálogo BR + cadência 24–37 dias + faturas).
// Fecha todos os sql.Rows ANTES de escrever (obrigatório para SQLite MaxOpenConns=1).
func SyncRecurringBills(ctx context.Context, db *sql.DB, userID string, now time.Time) error {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	nowStr := now.Format(time.RFC3339)
	var toUpsert []RecurringBill

	// 1. Faturas de cartão abertas/cadastradas.
	cardRows, err := db.QueryContext(ctx, `
		SELECT id, institution_name, name, COALESCE(due_day, 0), ABS(balance)
		FROM finance_accounts
		WHERE user_id = ? AND UPPER(account_type) = 'CREDIT'
	`, userID)
	if err == nil {
		for cardRows.Next() {
			var accID, inst, name string
			var dueDay int
			var bal float64
			if err := cardRows.Scan(&accID, &inst, &name, &dueDay, &bal); err != nil {
				continue
			}
			shortInst := NormalizeIssuerShortName(inst)
			display := strings.TrimSpace(name)
			if shortInst != "" && !strings.Contains(strings.ToLower(display), strings.ToLower(shortInst)) {
				display = strings.TrimSpace(shortInst + " " + display)
			}
			if display == "" {
				display = "Fatura de cartão"
			}
			toUpsert = append(toUpsert, RecurringBill{
				UserID:              userID,
				Name:                display,
				MerchantKey:         "card:" + accID,
				Kind:                "card_bill",
				ExpectedAmountCents: int64(math.Round(bal * 100)),
				DueDay:              dueDay,
				AccountID:           accID,
				IsVariable:          true,
				Source:              "auto_detected",
				Status:              "active",
				Confidence:          1.0,
			})
		}
		_ = cardRows.Close()
	}

	// 2. Varre últimos 180 dias de finance_transactions (funciona mesmo sem is_recurring do Pluggy).
	cutoff := now.AddDate(0, 0, -180).Format(time.RFC3339)
	txRows, err := db.QueryContext(ctx, `
		SELECT COALESCE(NULLIF(clean_merchant_name,''), description), COALESCE(category,''),
		       ABS(amount), occurred_at, COALESCE(is_recurring, 0), COALESCE(account_id,'')
		FROM finance_transactions
		WHERE user_id = ? AND occurred_at >= ? AND (UPPER(transaction_type) = 'DEBIT' OR amount < 0)
		ORDER BY occurred_at DESC
	`, userID, cutoff)
	if err != nil {
		return err
	}

	type seenTx struct {
		name      string
		cat       string
		cents     int64
		at        time.Time
		isRecFlag bool
		accID     string
	}
	grouped := map[string][]seenTx{}
	for txRows.Next() {
		var rawName, cat, atRaw, accID string
		var amt float64
		var recFlag int
		if err := txRows.Scan(&rawName, &cat, &amt, &atRaw, &recFlag, &accID); err != nil {
			continue
		}
		if IsBillPaymentKeyword(rawName, cat) || IsInternalTransferKeyword(rawName, cat, nil) {
			continue
		}
		cleaned := CleanMerchantNamePTBR(rawName)
		key := strings.ToLower(cleaned)
		if entry, ok := matchBRCatalog(rawName + " " + cleaned); ok {
			key = "cat:" + strings.ToLower(entry.name)
			cleaned = entry.name
		}
		grouped[key] = append(grouped[key], seenTx{
			name:      cleaned,
			cat:       cat,
			cents:     int64(math.Round(amt * 100)),
			at:        parseFlexibleTime(atRaw),
			isRecFlag: recFlag != 0,
			accID:     accID,
		})
	}
	if err := txRows.Err(); err != nil {
		_ = txRows.Close()
		return err
	}
	_ = txRows.Close()

	for key, list := range grouped {
		sort.Slice(list, func(i, j int) bool { return list[i].at.After(list[j].at) })
		latest := list[0]
		entry, isKnown := matchBRCatalog(latest.name)

		hasMonthlyCadence := false
		if len(list) >= 2 {
			gapDays := list[0].at.Sub(list[1].at).Hours() / 24
			if gapDays >= 24 && gapDays <= 37 {
				hasMonthlyCadence = true
			}
		}
		if !isKnown && !hasMonthlyCadence && !latest.isRecFlag {
			continue
		}

		kind := "subscription"
		isVar := false
		display := latest.name
		status := "suggested"
		conf := 0.72
		if isKnown {
			kind = entry.kind
			isVar = entry.isVariable
			display = entry.name
			status = "active"
			conf = 0.95
		} else if hasMonthlyCadence || latest.isRecFlag {
			conf = 0.80
		}

		dueDay := 0
		if !latest.at.IsZero() {
			dueDay = latest.at.Day()
		}
		toUpsert = append(toUpsert, RecurringBill{
			UserID:              userID,
			Name:                display,
			MerchantKey:         key,
			Kind:                kind,
			ExpectedAmountCents: latest.cents,
			DueDay:              dueDay,
			AccountID:           latest.accID,
			IsVariable:          isVar,
			Source:              "auto_detected",
			Status:              status,
			LastPaidAt:          latest.at.Format("2006-01-02"),
			Confidence:          conf,
		})
	}
	for _, b := range dedupeRecurringBills(toUpsert) {
		if err := upsertAutoRecurring(ctx, db, b, nowStr); err != nil {
			log.Printf("⚠️ [RecurringBills] falha ao salvar %s: %v", b.Name, err)
		}
	}
	return nil
}

func upsertAutoRecurring(ctx context.Context, db *sql.DB, b RecurringBill, nowStr string) error {
	var existingSource, existingStatus string
	err := db.QueryRowContext(ctx, `
		SELECT source, status FROM finance_recurring_bills WHERE user_id = ? AND merchant_key = ?
	`, b.UserID, b.MerchantKey).Scan(&existingSource, &existingStatus)
	if err == nil {
		// Nunca sobrescreve decisão do usuário (confirmado, manual, chat, pausado ou dispensado).
		if existingSource != "auto_detected" || existingStatus == "dismissed" || existingStatus == "paused" || existingStatus == "active" {
			_, _ = db.ExecContext(ctx, `
				UPDATE finance_recurring_bills
				SET expected_amount_cents = CASE WHEN ? > 0 THEN ? ELSE expected_amount_cents END,
				    last_paid_at = CASE WHEN ? <> '' THEN ? ELSE last_paid_at END,
				    updated_at = ?
				WHERE user_id = ? AND merchant_key = ? AND source = 'auto_detected'
			`, b.ExpectedAmountCents, b.ExpectedAmountCents, b.LastPaidAt, b.LastPaidAt, nowStr, b.UserID, b.MerchantKey)
			return nil
		}
	}
	isVar := 0
	if b.IsVariable {
		isVar = 1
	}
	_, err = db.ExecContext(ctx, `
		INSERT INTO finance_recurring_bills (
			id, user_id, name, merchant_key, kind, expected_amount_cents, due_day,
			account_id, is_variable, source, status, last_paid_at, confidence, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(user_id, merchant_key) DO UPDATE SET
			expected_amount_cents = excluded.expected_amount_cents,
			due_day = CASE WHEN excluded.due_day > 0 THEN excluded.due_day ELSE finance_recurring_bills.due_day END,
			last_paid_at = CASE WHEN excluded.last_paid_at <> '' THEN excluded.last_paid_at ELSE finance_recurring_bills.last_paid_at END,
			confidence = excluded.confidence,
			updated_at = excluded.updated_at
	`, "rec_"+uuid.NewString(), b.UserID, b.Name, b.MerchantKey, b.Kind, b.ExpectedAmountCents, b.DueDay,
		b.AccountID, isVar, b.Source, b.Status, b.LastPaidAt, b.Confidence, nowStr, nowStr)
	return err
}

// ListRecurringBills lista todas as contas recorrentes (exceto dispensadas) ordenadas por tipo e dia.
func ListRecurringBills(ctx context.Context, db *sql.DB, userID string) ([]RecurringBill, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT id, user_id, name, merchant_key, kind, expected_amount_cents, COALESCE(due_day,0),
		       COALESCE(account_id,''), is_variable, source, status, COALESCE(last_paid_at,''), confidence
		FROM finance_recurring_bills
		WHERE user_id = ? AND status <> 'dismissed'
		ORDER BY CASE kind
			WHEN 'card_bill' THEN 0
			WHEN 'telecom' THEN 1
			WHEN 'utility' THEN 2
			WHEN 'subscription' THEN 3
			ELSE 4 END, COALESCE(due_day, 99) ASC, name ASC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	raw := []RecurringBill{}
	for rows.Next() {
		var b RecurringBill
		var isVar int
		if err := rows.Scan(&b.ID, &b.UserID, &b.Name, &b.MerchantKey, &b.Kind, &b.ExpectedAmountCents,
			&b.DueDay, &b.AccountID, &isVar, &b.Source, &b.Status, &b.LastPaidAt, &b.Confidence); err != nil {
			return nil, err
		}
		b.IsVariable = isVar != 0
		raw = append(raw, b)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return dedupeRecurringBills(raw), nil
}

func isGenericPaymentLabel(name string) bool {
	nl := strings.ToLower(strings.TrimSpace(name))
	return strings.Contains(nl, "pagto debito automatico") ||
		strings.Contains(nl, "debito automatico") ||
		strings.Contains(nl, "débito automático") ||
		strings.Contains(nl, "pgto debito") ||
		strings.Contains(nl, "pagamento efetuado")
}

func dueDaysClose(a, b int) bool {
	if a <= 0 || b <= 0 {
		return false
	}
	d := a - b
	if d < 0 {
		d = -d
	}
	return d <= 5 || d >= 26
}

// dedupeRecurringBills remove duplicados com mesmo valor exato (±1 centavo) e vencimento próximo (≤ 5 dias),
// sempre preferindo o lançamento mais descritivo (ex.: "cp parc shopping inter" sobre "Pagto Debito Automatico").
func dedupeRecurringBills(items []RecurringBill) []RecurringBill {
	out := make([]RecurringBill, 0, len(items))
	for _, cand := range items {
		if cand.Kind == "card_bill" {
			out = append(out, cand)
			continue
		}
		merged := false
		for i := range out {
			ex := out[i]
			if ex.Kind == "card_bill" {
				continue
			}
			sameAmt := absDiff(ex.ExpectedAmountCents, cand.ExpectedAmountCents) <= 1 && cand.ExpectedAmountCents > 0
			if sameAmt && dueDaysClose(ex.DueDay, cand.DueDay) {
				if isGenericPaymentLabel(ex.Name) && !isGenericPaymentLabel(cand.Name) {
					out[i] = cand
				}
				merged = true
				break
			}
		}
		if !merged {
			out = append(out, cand)
		}
	}
	return out
}

// UpsertManualRecurringBill salva/atualiza uma conta fixa pelo usuário ou chat IA.
func UpsertManualRecurringBill(ctx context.Context, db *sql.DB, b RecurringBill) (RecurringBill, error) {
	nowStr := time.Now().UTC().Format(time.RFC3339)
	if b.ID == "" {
		b.ID = "rec_" + uuid.NewString()
	}
	b.Name = strings.TrimSpace(b.Name)
	if b.MerchantKey == "" {
		b.MerchantKey = "manual:" + strings.ToLower(b.Name)
	}
	if b.Kind == "" {
		b.Kind = "manual"
		if e, ok := matchBRCatalog(b.Name); ok {
			b.Kind = e.kind
			b.IsVariable = e.isVariable
		}
	}
	if b.Status == "" {
		b.Status = "active"
	}
	if b.Source == "" {
		b.Source = "manual"
	}
	isVar := 0
	if b.IsVariable {
		isVar = 1
	}
	_, err := db.ExecContext(ctx, `
		INSERT INTO finance_recurring_bills (
			id, user_id, name, merchant_key, kind, expected_amount_cents, due_day,
			account_id, is_variable, source, status, last_paid_at, confidence, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1.0, ?, ?)
		ON CONFLICT(user_id, merchant_key) DO UPDATE SET
			name = excluded.name,
			kind = excluded.kind,
			expected_amount_cents = excluded.expected_amount_cents,
			due_day = excluded.due_day,
			is_variable = excluded.is_variable,
			source = excluded.source,
			status = excluded.status,
			updated_at = excluded.updated_at
	`, b.ID, b.UserID, b.Name, b.MerchantKey, b.Kind, b.ExpectedAmountCents, b.DueDay,
		b.AccountID, isVar, b.Source, b.Status, b.LastPaidAt, nowStr, nowStr)
	return b, err
}

// RegisterRecurringBillsRoutes registra GET/POST/PATCH/DELETE em /api/v1/finance/recurring.
func RegisterRecurringBillsRoutes(r chi.Router, db *sql.DB) {
	r.Route("/finance/recurring", func(rr chi.Router) {
		rr.Get("/", func(w http.ResponseWriter, req *http.Request) {
			userID, ok := middleware.UserIDFromContext(req.Context())
			if !ok {
				httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
				return
			}
			if err := SyncRecurringBills(req.Context(), db, userID, time.Now().UTC()); err != nil {
				log.Printf("⚠️ [RecurringBills] SyncRecurringBills(%s): %v", userID, err)
			}
			bills, err := ListRecurringBills(req.Context(), db, userID)
			if err != nil {
				httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao listar contas recorrentes")
				return
			}
			var totalCents int64
			for _, b := range bills {
				if b.Status == "active" {
					totalCents += b.ExpectedAmountCents
				}
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"items":              bills,
				"monthly_total_cents": totalCents,
			})
		})

		rr.Post("/", func(w http.ResponseWriter, req *http.Request) {
			userID, ok := middleware.UserIDFromContext(req.Context())
			if !ok {
				httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
				return
			}
			var body RecurringBill
			if err := json.NewDecoder(req.Body).Decode(&body); err != nil || strings.TrimSpace(body.Name) == "" {
				httpx.WriteJSONError(w, http.StatusBadRequest, "informe o nome da conta")
				return
			}
			body.UserID = userID
			saved, err := UpsertManualRecurringBill(req.Context(), db, body)
			if err != nil {
				httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao salvar conta recorrente")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(saved)
		})

		rr.Patch("/{id}", func(w http.ResponseWriter, req *http.Request) {
			userID, ok := middleware.UserIDFromContext(req.Context())
			if !ok {
				httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
				return
			}
			id := chi.URLParam(req, "id")
			var body struct {
				Status              string `json:"status"`
				DueDay              *int   `json:"due_day"`
				ExpectedAmountCents *int64 `json:"expected_amount_cents"`
			}
			if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
				httpx.WriteJSONError(w, http.StatusBadRequest, "dados inválidos")
				return
			}
			if body.Status != "" {
				_, _ = db.ExecContext(req.Context(), `
					UPDATE finance_recurring_bills SET status = ?, source = 'user_confirmed', updated_at = ?
					WHERE id = ? AND user_id = ?
				`, body.Status, time.Now().UTC().Format(time.RFC3339), id, userID)
			}
			if body.DueDay != nil {
				_, _ = db.ExecContext(req.Context(), `
					UPDATE finance_recurring_bills SET due_day = ?, source = 'user_confirmed', updated_at = ?
					WHERE id = ? AND user_id = ?
				`, *body.DueDay, time.Now().UTC().Format(time.RFC3339), id, userID)
			}
			if body.ExpectedAmountCents != nil {
				_, _ = db.ExecContext(req.Context(), `
					UPDATE finance_recurring_bills SET expected_amount_cents = ?, source = 'user_confirmed', updated_at = ?
					WHERE id = ? AND user_id = ?
				`, *body.ExpectedAmountCents, time.Now().UTC().Format(time.RFC3339), id, userID)
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{"ok": true, "id": id, "status": fmt.Sprintf("%s", body.Status)})
		})
	})
}
