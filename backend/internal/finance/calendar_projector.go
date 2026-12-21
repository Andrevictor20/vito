package finance

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/platform/timeutil"
	"github.com/google/uuid"
)

func defaultCalendarSyncPrefs(userID string) domain.FinanceCalendarSyncPrefs {
	return domain.FinanceCalendarSyncPrefs{
		UserID:                 userID,
		Enabled:                true,
		SyncCardDue:            true,
		SyncCardClosing:        true,
		SyncPayableBills:       true,
		SyncRecurring:          true,
		SyncLoansInvestments:   true,
		SyncWalletRecharge:     false,
		PushToExternalCalendar: false,
		HideAmountsInCalendar:  true,
		ReminderDaysBefore:     []int{2, 0},
		UpdatedAt:              time.Now().UTC().Format(time.RFC3339),
	}
}

func (r *sqliteFinanceProRepo) GetCalendarSyncPrefs(ctx context.Context, userID string) (*domain.FinanceCalendarSyncPrefs, error) {
	p := defaultCalendarSyncPrefs(userID)
	var en, cd, cc, pb, rc, li, wr, pushExt, hideAmt int
	var remJSON string
	err := r.db.QueryRowContext(ctx, `
		SELECT enabled, sync_card_due, sync_card_closing, sync_payable_bills,
		       sync_recurring, sync_loans_investments, sync_wallet_recharge,
		       push_to_external_calendar, hide_amounts_in_calendar,
		       COALESCE(external_calendar_id,''), reminder_days_before_json, updated_at
		FROM finance_calendar_sync_prefs
		WHERE user_id = ?
	`, userID).Scan(
		&en, &cd, &cc, &pb, &rc, &li, &wr, &pushExt, &hideAmt,
		&p.ExternalCalendarID, &remJSON, &p.UpdatedAt,
	)
	if err == sql.ErrNoRows {
		return &p, nil
	}
	if err != nil {
		return nil, err
	}
	p.Enabled = en != 0
	p.SyncCardDue = cd != 0
	p.SyncCardClosing = cc != 0
	p.SyncPayableBills = pb != 0
	p.SyncRecurring = rc != 0
	p.SyncLoansInvestments = li != 0
	p.SyncWalletRecharge = wr != 0
	p.PushToExternalCalendar = pushExt != 0
	p.HideAmountsInCalendar = hideAmt != 0
	_ = json.Unmarshal([]byte(remJSON), &p.ReminderDaysBefore)
	if len(p.ReminderDaysBefore) == 0 {
		p.ReminderDaysBefore = []int{2, 0}
	}
	return &p, nil
}

func (r *sqliteFinanceProRepo) UpsertCalendarSyncPrefs(ctx context.Context, userID string, prefs domain.FinanceCalendarSyncPrefs) (*domain.FinanceCalendarSyncPrefs, error) {
	prefs.UserID = userID
	prefs.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	if len(prefs.ReminderDaysBefore) == 0 {
		prefs.ReminderDaysBefore = []int{2, 0}
	}
	remBytes, _ := json.Marshal(prefs.ReminderDaysBefore)

	err := database.ExecuteQueuedWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO finance_calendar_sync_prefs (
				user_id, enabled, sync_card_due, sync_card_closing, sync_payable_bills,
				sync_recurring, sync_loans_investments, sync_wallet_recharge,
				push_to_external_calendar, hide_amounts_in_calendar, external_calendar_id,
				reminder_days_before_json, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(user_id) DO UPDATE SET
				enabled = excluded.enabled,
				sync_card_due = excluded.sync_card_due,
				sync_card_closing = excluded.sync_card_closing,
				sync_payable_bills = excluded.sync_payable_bills,
				sync_recurring = excluded.sync_recurring,
				sync_loans_investments = excluded.sync_loans_investments,
				sync_wallet_recharge = excluded.sync_wallet_recharge,
				push_to_external_calendar = excluded.push_to_external_calendar,
				hide_amounts_in_calendar = excluded.hide_amounts_in_calendar,
				external_calendar_id = excluded.external_calendar_id,
				reminder_days_before_json = excluded.reminder_days_before_json,
				updated_at = excluded.updated_at
		`, userID, boolToInt(prefs.Enabled), boolToInt(prefs.SyncCardDue), boolToInt(prefs.SyncCardClosing),
			boolToInt(prefs.SyncPayableBills), boolToInt(prefs.SyncRecurring), boolToInt(prefs.SyncLoansInvestments),
			boolToInt(prefs.SyncWalletRecharge), boolToInt(prefs.PushToExternalCalendar), boolToInt(prefs.HideAmountsInCalendar),
			strings.TrimSpace(prefs.ExternalCalendarID), string(remBytes), prefs.UpdatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &prefs, nil
}

func (r *sqliteFinanceProRepo) BuildFinanceMilestones(ctx context.Context, userID string, from, to time.Time) ([]domain.FinanceCalendarMilestone, error) {
	if from.IsZero() {
		from = time.Now().UTC().Truncate(24 * time.Hour)
	}
	if to.IsZero() || to.Before(from) {
		to = from.AddDate(0, 0, 90)
	}
	prefs, err := r.GetCalendarSyncPrefs(ctx, userID)
	if err != nil {
		return nil, err
	}
	var out []domain.FinanceCalendarMilestone

	// 1 & 2. Cartões: Vencimento da fatura + Fechamento de ciclo
	if prefs.SyncCardDue || prefs.SyncCardClosing {
		rows, qErr := r.db.QueryContext(ctx, `
			SELECT c.id,
			       CASE
			         WHEN LOWER(TRIM(COALESCE(c.institution_name, ''))) IN ('', 'meupluggy', 'meu pluggy', 'pluggy')
			         THEN COALESCE((
			           SELECT b.name FROM finance_accounts b
			           WHERE b.user_id = c.user_id AND b.connection_id = c.connection_id AND b.account_type = 'BANK'
			           LIMIT 1
			         ), c.institution_name)
			         ELSE c.institution_name
			       END,
			       c.name, ABS(c.balance), c.closing_day, c.due_day
			FROM finance_accounts c
			WHERE c.user_id = ? AND c.account_type = 'CREDIT'
		`, userID)
		if qErr == nil {
			defer rows.Close()
			for rows.Next() {
				var id, inst, name string
				var bal float64
				var closingDay, dueDay sql.NullInt64
				if sErr := rows.Scan(&id, &inst, &name, &bal, &closingDay, &dueDay); sErr != nil {
					continue
				}
				cardLabel := formatCardWithIssuer(inst, name)
				if prefs.SyncCardDue && dueDay.Valid && dueDay.Int64 >= 1 && dueDay.Int64 <= 31 {
					for _, d := range occurrencesInRange(int(dueDay.Int64), from, to) {
						ds := d.Format("2006-01-02")
						out = append(out, domain.FinanceCalendarMilestone{
							Key:            "card_due:" + id + ":" + ds,
							Kind:           "CARD_BILL_DUE",
							Title:          "Fatura " + cardLabel,
							Date:           ds,
							Amount:         bal,
							Status:         "OPEN",
							AccountName:    inst,
							SourceEntityID: id,
						})
					}
				}
				if prefs.SyncCardClosing && closingDay.Valid && closingDay.Int64 >= 1 && closingDay.Int64 <= 31 {
					for _, d := range occurrencesInRange(int(closingDay.Int64), from, to) {
						ds := d.Format("2006-01-02")
						out = append(out, domain.FinanceCalendarMilestone{
							Key:            "card_close:" + id + ":" + ds,
							Kind:           "CARD_CYCLE_CLOSING",
							Title:          "Fechamento " + cardLabel + " (melhor dia amanhã)",
							Date:           ds,
							AccountName:    inst,
							SourceEntityID: id,
						})
					}
				}
			}
		}
	}

	// 3. Boletos e Contas a Pagar (F9)
	if prefs.SyncPayableBills {
		bills, bErr := r.ListPayableBills(ctx, userID, "ALL")
		if bErr == nil {
			fromStr := from.Format("2006-01-02")
			toStr := to.Format("2006-01-02")
			for _, b := range bills {
				if b.Status == "DISMISSED" || b.DueDate < fromStr || b.DueDate > toStr {
					continue
				}
				out = append(out, domain.FinanceCalendarMilestone{
					Key:            "bill:" + b.ID,
					Kind:           "PAYABLE_BILL_DUE",
					Title:          "Boleto " + b.Title,
					Date:           b.DueDate,
					Amount:         b.Amount,
					Status:         b.Status,
					AccountName:    b.IssuerName,
					SourceEntityID: b.ID,
				})
			}
		}
	}

	// 4. Recargas de carteiras manuais (opcional)
	if prefs.SyncWalletRecharge {
		wRows, wErr := r.db.QueryContext(ctx, `
			SELECT id, name, COALESCE(monthly_credit_amount, 0), monthly_credit_day
			FROM finance_accounts
			WHERE user_id = ? AND COALESCE(source, 'OPEN_FINANCE') = 'MANUAL' AND monthly_credit_day IS NOT NULL
		`, userID)
		if wErr == nil {
			defer wRows.Close()
			for wRows.Next() {
				var id, name string
				var amt float64
				var day int
				if wRows.Scan(&id, &name, &amt, &day) == nil && day >= 1 && day <= 31 {
					for _, d := range occurrencesInRange(day, from, to) {
						ds := d.Format("2006-01-02")
						out = append(out, domain.FinanceCalendarMilestone{
							Key:            "wallet_rec:" + id + ":" + ds,
							Kind:           "WALLET_RECHARGE",
							Title:          "Recarga " + name,
							Date:           ds,
							Amount:         amt,
							SourceEntityID: id,
						})
					}
				}
			}
		}
	}

	// 5. Vencimentos de Empréstimos & Investimentos (F4)
	if prefs.SyncLoansInvestments {
		fromStr := from.Format("2006-01-02")
		toStr := to.Format("2006-01-02")
		invRows, iErr := r.db.QueryContext(ctx, `
			SELECT id, name, institution_name, balance, due_date
			FROM finance_investments
			WHERE user_id = ? AND COALESCE(due_date,'') >= ? AND COALESCE(due_date,'') <= ?
		`, userID, fromStr, toStr)
		if iErr == nil {
			defer invRows.Close()
			for invRows.Next() {
				var id, name, inst, due string
				var bal float64
				if invRows.Scan(&id, &name, &inst, &bal, &due) == nil {
					out = append(out, domain.FinanceCalendarMilestone{
						Key:            "inv_mat:" + id + ":" + due,
						Kind:           "INVESTMENT_MATURITY",
						Title:          "Vencimento " + name,
						Date:           due,
						Amount:         bal,
						AccountName:    inst,
						SourceEntityID: id,
					})
				}
			}
		}
	}

	// 6. Assinaturas Recorrentes
	if prefs.SyncRecurring {
		subRows, sErr := r.db.QueryContext(ctx, `
			SELECT description, MAX(ABS(amount)), MAX(occurred_at)
			FROM finance_transactions
			WHERE user_id = ? AND COALESCE(is_recurring, 0) = 1 AND amount < 0
			GROUP BY LOWER(TRIM(description))
			LIMIT 25
		`, userID)
		if sErr == nil {
			defer subRows.Close()
			for subRows.Next() {
				var desc string
				var amt float64
				var rawLastAt any
				if subRows.Scan(&desc, &amt, &rawLastAt) != nil {
					continue
				}
				lastAt := timeutil.ParseDBTime(rawLastAt)
				name := strings.TrimSpace(desc)
				if name == "" || lastAt.IsZero() {
					continue
				}
				slug := strings.NewReplacer(" ", "-", "/", "-", "*", "-", ".", "").Replace(strings.ToLower(name))
				if len(slug) > 28 {
					slug = slug[:28]
				}
				for _, d := range occurrencesInRange(lastAt.Day(), from, to) {
					ds := d.Format("2006-01-02")
					out = append(out, domain.FinanceCalendarMilestone{
						Key:    "sub:" + slug + ":" + ds,
						Kind:   "RECURRING_SUBSCRIPTION",
						Title:  "Assinatura " + name,
						Date:   ds,
						Amount: amt,
						Status: "OPEN",
					})
				}
			}
		}
	}

	// Enriquecer com calendar_event_id se já projetado
	linkRows, lErr := r.db.QueryContext(ctx, `
		SELECT finance_event_key, calendar_event_id FROM finance_calendar_links WHERE user_id = ?
	`, userID)
	if lErr == nil {
		defer linkRows.Close()
		linkMap := map[string]string{}
		for linkRows.Next() {
			var k, evID string
			if linkRows.Scan(&k, &evID) == nil {
				linkMap[k] = evID
			}
		}
		for i := range out {
			if evID, ok := linkMap[out[i].Key]; ok {
				out[i].CalendarEventID = evID
			}
		}
	}

	return out, nil
}

// ProjectToAgenda projeta os marcos financeiros na Agenda do Vito de forma idempotente (source='vito_finance', all-day).
func (r *sqliteFinanceProRepo) ProjectToAgenda(ctx context.Context, userID string, now time.Time) (int, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	prefs, err := r.GetCalendarSyncPrefs(ctx, userID)
	if err != nil || !prefs.Enabled {
		return 0, err
	}
	from := now.UTC().Truncate(24 * time.Hour)
	to := from.AddDate(0, 0, 90)
	milestones, err := r.BuildFinanceMilestones(ctx, userID, from, to)
	if err != nil {
		return 0, err
	}

	existing := map[string]struct{ eventID, hash string }{}
	rows, err := r.db.QueryContext(ctx, `
		SELECT finance_event_key, calendar_event_id, content_hash
		FROM finance_calendar_links
		WHERE user_id = ?
	`, userID)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var k, evID, h string
			if rows.Scan(&k, &evID, &h) == nil {
				existing[k] = struct{ eventID, hash string }{evID, h}
			}
		}
	}

	seen := map[string]bool{}
	projected := 0
	var upserted []*domain.Event
	var deletedIDs []string
	err = database.ExecuteQueuedWrite(ctx, func() error {
		tx, txErr := r.db.BeginTx(ctx, nil)
		if txErr != nil {
			return txErr
		}
		defer tx.Rollback()

		for _, m := range milestones {
			seen[m.Key] = true
			title := m.Title
			if m.Status == "PAID" {
				title = "✅ Pago — " + title
			}
			desc := m.AccountName
			if !prefs.HideAmountsInCalendar && m.Amount > 0 {
				desc = fmt.Sprintf("%s · R$ %.2f", m.AccountName, m.Amount)
			}
			hashInput := fmt.Sprintf("%s|%s|%s|%s", m.Date, title, desc, m.Status)
			sum := sha256.Sum256([]byte(hashInput))
			hash := hex.EncodeToString(sum[:])

			dayStart, pErr := time.Parse("2006-01-02", m.Date)
			if pErr != nil {
				continue
			}
			dayEnd := dayStart.Add(23*time.Hour + 59*time.Minute)

			if prev, ok := existing[m.Key]; ok {
				if prev.hash == hash {
					continue
				}
				if _, e := tx.ExecContext(ctx, `
					UPDATE events SET title = ?, description = ?, start_at = ?, end_at = ?, updated_at = ?
					WHERE id = ? AND user_id = ?
				`, title, desc, dayStart, dayEnd, now.UTC(), prev.eventID, userID); e != nil {
					return e
				}
				if _, e := tx.ExecContext(ctx, `
					UPDATE finance_calendar_links SET content_hash = ?, status = ?, occurrence_date = ?, updated_at = ?
					WHERE user_id = ? AND finance_event_key = ?
				`, hash, m.Status, m.Date, now.UTC().Format(time.RFC3339), userID, m.Key); e != nil {
					return e
				}
				upserted = append(upserted, &domain.Event{
					ID: prev.eventID, UserID: userID, Title: title, Description: desc,
					StartAt: dayStart, EndAt: dayEnd, Source: "vito_finance", Category: "finance", UpdatedAt: now.UTC(),
				})
				projected++
				continue
			}

			evID := uuid.NewString()
			if _, e := tx.ExecContext(ctx, `
				INSERT INTO events (id, user_id, title, description, start_at, end_at, source, category, created_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, 'vito_finance', 'finance', ?, ?)
			`, evID, userID, title, desc, dayStart, dayEnd, now.UTC(), now.UTC()); e != nil {
				return e
			}
			if _, e := tx.ExecContext(ctx, `
				INSERT INTO finance_calendar_links (
					id, user_id, finance_event_key, event_kind, source_entity_id,
					calendar_event_id, occurrence_date, content_hash, status, updated_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			`, uuid.NewString(), userID, m.Key, m.Kind, m.SourceEntityID,
				evID, m.Date, hash, m.Status, now.UTC().Format(time.RFC3339)); e != nil {
				return e
			}
			upserted = append(upserted, &domain.Event{
				ID: evID, UserID: userID, Title: title, Description: desc,
				StartAt: dayStart, EndAt: dayEnd, Source: "vito_finance", Category: "finance", CreatedAt: now.UTC(), UpdatedAt: now.UTC(),
			})
			projected++
		}

		// Limpar links que saíram do conjunto ativo (ex.: boleto DISMISSED)
		for k, prev := range existing {
			if seen[k] {
				continue
			}
			_, _ = tx.ExecContext(ctx, `DELETE FROM events WHERE id = ? AND user_id = ? AND source = 'vito_finance'`, prev.eventID, userID)
			_, _ = tx.ExecContext(ctx, `DELETE FROM finance_calendar_links WHERE user_id = ? AND finance_event_key = ?`, userID, k)
			deletedIDs = append(deletedIDs, prev.eventID)
		}

		return tx.Commit()
	})
	if err == nil {
		r.pushProjectedEventsToExternal(ctx, userID, prefs, upserted, deletedIDs)
	}
	return projected, err
}

func occurrencesInRange(day int, from, to time.Time) []time.Time {
	var dates []time.Time
	cur := time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, time.UTC)
	for !cur.After(to) {
		d := time.Date(cur.Year(), cur.Month(), minInt(day, daysInMonth(cur.Year(), cur.Month())), 0, 0, 0, 0, time.UTC)
		if !d.Before(from) && !d.After(to) {
			dates = append(dates, d)
		}
		cur = cur.AddDate(0, 1, 0)
	}
	return dates
}
