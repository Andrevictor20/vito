package proactive

import (
	"context"
	"database/sql"
	"strings"
	"time"
)

// AdjustPreference atualiza o peso de um tópico em feed_preferences.
func (s *FeedService) AdjustPreference(ctx context.Context, userID, topic string, delta float64, muted bool) (*FeedPreference, error) {
	topic = strings.ToLower(strings.TrimSpace(topic))
	if topic == "" {
		topic = "geral"
	}
	cur, _ := s.GetPreference(ctx, userID, topic)
	weight := 1.0
	if cur != nil {
		weight = cur.Weight
	}
	weight += delta
	if weight < 0.1 {
		weight = 0.1
	} else if weight > 3.0 {
		weight = 3.0
	}
	mutedInt := 0
	if muted {
		mutedInt = 1
	}
	nowISO := time.Now().UTC().Format(time.RFC3339)
	pref := FeedPreference{
		UserID:    userID,
		Topic:     topic,
		Weight:    weight,
		Muted:     muted,
		UpdatedAt: nowISO,
	}
	err := s.execWrite(ctx, func() error {
		_, e := s.db.ExecContext(ctx, `
			INSERT INTO feed_preferences (user_id, topic, weight, muted, updated_at)
			VALUES (?, ?, ?, ?, ?)
			ON CONFLICT(user_id, topic) DO UPDATE SET
				weight = excluded.weight,
				muted = excluded.muted,
				updated_at = excluded.updated_at
		`, pref.UserID, pref.Topic, pref.Weight, mutedInt, pref.UpdatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &pref, nil
}

// GetPreference lê a preferência de um tópico específico.
func (s *FeedService) GetPreference(ctx context.Context, userID, topic string) (*FeedPreference, error) {
	if s == nil || s.db == nil {
		return nil, nil
	}
	var p FeedPreference
	var mutedInt int
	err := s.db.QueryRowContext(ctx, `
		SELECT user_id, topic, weight, muted, updated_at
		FROM feed_preferences
		WHERE user_id = ? AND topic = ?
	`, userID, strings.ToLower(strings.TrimSpace(topic))).Scan(&p.UserID, &p.Topic, &p.Weight, &mutedInt, &p.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	p.Muted = mutedInt != 0
	return &p, nil
}

// ListPreferences lista todas as preferências aprendidas pelo usuário.
func (s *FeedService) ListPreferences(ctx context.Context, userID string) ([]FeedPreference, error) {
	if s == nil || s.db == nil {
		return []FeedPreference{}, nil
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT user_id, topic, weight, muted, updated_at
		FROM feed_preferences
		WHERE user_id = ?
		ORDER BY muted ASC, weight DESC, topic ASC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []FeedPreference{}
	for rows.Next() {
		var p FeedPreference
		var mutedInt int
		if err := rows.Scan(&p.UserID, &p.Topic, &p.Weight, &mutedInt, &p.UpdatedAt); err != nil {
			return nil, err
		}
		p.Muted = mutedInt != 0
		out = append(out, p)
	}
	return out, rows.Err()
}
