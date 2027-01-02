package finance

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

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
			desc := strings.TrimSpace(m.Description)
			if desc == "" {
				desc = strings.TrimSpace(m.AccountName)
				if m.Amount > 0 {
					if desc != "" {
						desc = fmt.Sprintf("%s · %s", desc, formatBRLMilestone(m.Amount))
					} else {
						desc = formatBRLMilestone(m.Amount)
					}
				}
			}
			hashInput := fmt.Sprintf("%s|%s|%s|%s", m.Date, title, desc, m.Status)
			sum := sha256.Sum256([]byte(hashInput))
			hash := hex.EncodeToString(sum[:])

			dayStart, pErr := time.Parse("2006-01-02", m.Date)
			if pErr != nil {
				continue
			}
			dayEnd := dayStart.Add(23*time.Hour + 59*time.Minute + 59*time.Second)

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

func estimateClosingDay(dueDay int) int {
	c := dueDay - 7
	if c <= 0 {
		c += 30
	}
	return c
}

func estimateMilestoneDaysUntilDue(bestDate time.Time, dueDay int) int {
	y, m := bestDate.Year(), bestDate.Month()
	nextDue := time.Date(y, m, minInt(dueDay, daysInMonth(y, m)), 0, 0, 0, 0, time.UTC)
	if !nextDue.After(bestDate.AddDate(0, 0, 15)) {
		nm := nextDue.AddDate(0, 1, 0)
		nextDue = time.Date(nm.Year(), nm.Month(), minInt(dueDay, daysInMonth(nm.Year(), nm.Month())), 0, 0, 0, 0, time.UTC)
	}
	return int(nextDue.Sub(bestDate).Hours() / 24)
}

func formatBRLMilestone(v float64) string {
	neg := v < 0
	if neg {
		v = -v
	}
	raw := fmt.Sprintf("%.2f", v)
	parts := strings.Split(raw, ".")
	intPart := parts[0]
	decPart := "00"
	if len(parts) > 1 {
		decPart = parts[1]
	}
	var b strings.Builder
	n := len(intPart)
	for i, ch := range intPart {
		if i > 0 && (n-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(ch)
	}
	if neg {
		return "-R$ " + b.String() + "," + decPart
	}
	return "R$ " + b.String() + "," + decPart
}
