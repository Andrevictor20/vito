package proactive

import (
	"context"
	"time"
)

// Dismiss marca um card como feito/dispensado sem silenciar o tópico.
func (s *FeedService) Dismiss(ctx context.Context, userID, itemID string) error {
	nowISO := time.Now().UTC().Format(time.RFC3339)
	return s.execWrite(ctx, func() error {
		_, e := s.db.ExecContext(ctx, `
			UPDATE feed_items
			SET dismissed_at = ?, read_at = COALESCE(read_at, ?)
			WHERE id = ? AND user_id = ?
		`, nowISO, nowISO, itemID, userID)
		return e
	})
}

// MarkRead marca um card específico como lido.
func (s *FeedService) MarkRead(ctx context.Context, userID, itemID string) error {
	nowISO := time.Now().UTC().Format(time.RFC3339)
	return s.execWrite(ctx, func() error {
		_, e := s.db.ExecContext(ctx, `
			UPDATE feed_items SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?
		`, nowISO, itemID, userID)
		return e
	})
}

// MarkAllRead marca todos os itens ativos do usuário como lidos.
func (s *FeedService) MarkAllRead(ctx context.Context, userID string) (int64, error) {
	nowISO := time.Now().UTC().Format(time.RFC3339)
	var affected int64
	err := s.execWrite(ctx, func() error {
		res, e := s.db.ExecContext(ctx, `
			UPDATE feed_items
			SET read_at = ?
			WHERE user_id = ? AND read_at IS NULL AND dismissed_at IS NULL AND feedback_state != 'muted'
		`, nowISO, userID)
		if e != nil {
			return e
		}
		affected, _ = res.RowsAffected()
		return nil
	})
	return affected, err
}

// ListSnoozed lista os itens atualmente pausados para o usuário poder reativá-los.
func (s *FeedService) ListSnoozed(ctx context.Context, userID string, limit int) ([]FeedItem, error) {
	if s == nil || s.db == nil {
		return []FeedItem{}, nil
	}
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	nowISO := time.Now().UTC().Format(time.RFC3339)
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, user_id, kind, icon_key, topic, title, body_markdown,
		       source_links_json, media_json, action_label, action_block_id,
		       provenance_json, score, feedback_state, snoozed_until,
		       discussed_chat_id, read_at, dismissed_at, group_key, created_at, expires_at
		FROM feed_items
		WHERE user_id = ?
		  AND dismissed_at IS NULL
		  AND feedback_state != 'muted'
		  AND snoozed_until IS NOT NULL
		  AND snoozed_until > ?
		ORDER BY snoozed_until ASC
		LIMIT ?
	`, userID, nowISO, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []FeedItem{}
	for rows.Next() {
		it, err := scanFeedItem(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, *it)
	}
	return items, rows.Err()
}

// Unsnooze remove a pausa de um card do Feed.
func (s *FeedService) Unsnooze(ctx context.Context, userID, itemID string) error {
	return s.execWrite(ctx, func() error {
		_, e := s.db.ExecContext(ctx, `
			UPDATE feed_items SET snoozed_until = NULL WHERE id = ? AND user_id = ?
		`, itemID, userID)
		return e
	})
}
