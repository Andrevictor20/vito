package proactive

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// Tipos de cards suportados pelo Feed do Vito.
const (
	FeedKindCrossApp      = "cross_app_action"
	FeedKindRadar         = "radar_interest"
	FeedKindLoopHygiene   = "loop_hygiene"
	FeedKindCollaboration = "collaboration_network"
	FeedKindProactiveIdea = "proactive_idea"
)

// FeedItem representa um card curado no Feed do Vito.
type FeedItem struct {
	ID              string         `json:"id"`
	UserID          string         `json:"user_id"`
	Kind            string         `json:"kind"`
	IconKey         string         `json:"icon_key"`
	Topic           string         `json:"topic"`
	Title           string         `json:"title"`
	BodyMarkdown    string         `json:"body_markdown"`
	SourceLinks     []SourceLink   `json:"source_links"`
	Media           map[string]any `json:"media"`
	ActionLabel     string         `json:"action_label,omitempty"`
	ActionBlockID   string         `json:"action_block_id,omitempty"`
	Provenance      map[string]any `json:"provenance"`
	Score           int            `json:"score"`
	FeedbackState   string         `json:"feedback_state"` // none | liked | muted | less_frequent
	SnoozedUntil    string         `json:"snoozed_until,omitempty"`
	DiscussedChatID string         `json:"discussed_chat_id,omitempty"`
	ReadAt          string         `json:"read_at,omitempty"`
	DismissedAt     string         `json:"dismissed_at,omitempty"`
	GroupKey        string         `json:"group_key,omitempty"`
	CreatedAt       string         `json:"created_at"`
	ExpiresAt       string         `json:"expires_at,omitempty"`
}

// SourceLink é um link inline para a fonte original de um card do Feed.
type SourceLink struct {
	Label   string `json:"label"`
	Toolkit string `json:"toolkit,omitempty"`
	Ref     string `json:"ref,omitempty"`
}

// FeedPreference armazena o peso e estado silenciado aprendido para cada tópico.
type FeedPreference struct {
	UserID    string  `json:"user_id"`
	Topic     string  `json:"topic"`
	Weight    float64 `json:"weight"`
	Muted     bool    `json:"muted"`
	UpdatedAt string  `json:"updated_at"`
}

// RoutinePromoter converte uma sugestão do Feed em Rotina 2.0 em 1 toque.
type RoutinePromoter func(ctx context.Context, userID string, item FeedItem) (routineID string, err error)

// DiscussResult contém o ID da conversa e o contexto injetado no Chat Principal.
type DiscussResult struct {
	ConversationID string   `json:"conversation_id"`
	InjectedPrompt string   `json:"injected_prompt"`
	Item           FeedItem `json:"item"`
}

// FeedService gerencia a leitura, calibração, feedback, snooze e discussão do Feed do Vito.
type FeedService struct {
	db      *sql.DB
	promote RoutinePromoter
}

// NewFeedService cria uma nova instância de FeedService.
func NewFeedService(db *sql.DB) *FeedService {
	return &FeedService{db: db}
}

// SetRoutinePromoter conecta o criador de Rotinas 2.0 para promoção em 1 toque.
func (s *FeedService) SetRoutinePromoter(fn RoutinePromoter) {
	s.promote = fn
}

func (s *FeedService) execWrite(ctx context.Context, fn func() error) error {
	if s == nil || s.db == nil {
		return nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if q := database.DefaultWriterQueue(); q != nil {
		return q.Execute(ctx, fn)
	}
	return fn()
}

// CreateItem persiste um novo item no Feed do Vito.
func (s *FeedService) CreateItem(ctx context.Context, item FeedItem) (*FeedItem, error) {
	if item.ID == "" {
		item.ID = uuid.New().String()
	}
	if item.Topic == "" {
		item.Topic = "geral"
	}
	if item.IconKey == "" {
		item.IconKey = defaultIconForKind(item.Kind)
	}
	if item.FeedbackState == "" {
		item.FeedbackState = "none"
	}
	if item.SourceLinks == nil {
		item.SourceLinks = []SourceLink{}
	}
	if item.Media == nil {
		item.Media = map[string]any{}
	}
	if item.Provenance == nil {
		item.Provenance = map[string]any{}
	}
	if item.CreatedAt == "" {
		item.CreatedAt = time.Now().UTC().Format(time.RFC3339)
	}
	linksJSON, _ := json.Marshal(item.SourceLinks)
	mediaJSON, _ := json.Marshal(item.Media)
	provJSON, _ := json.Marshal(item.Provenance)
	err := s.execWrite(ctx, func() error {
		_, e := s.db.ExecContext(ctx, `
			INSERT INTO feed_items (
				id, user_id, kind, icon_key, topic, title, body_markdown,
				source_links_json, media_json, action_label, action_block_id,
				provenance_json, score, feedback_state, snoozed_until,
				discussed_chat_id, read_at, dismissed_at, group_key, created_at, expires_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`, item.ID, item.UserID, item.Kind, item.IconKey, strings.ToLower(item.Topic),
			item.Title, item.BodyMarkdown, string(linksJSON), string(mediaJSON),
			item.ActionLabel, nullIfEmpty(item.ActionBlockID), string(provJSON),
			item.Score, item.FeedbackState, nullIfEmpty(item.SnoozedUntil),
			nullIfEmpty(item.DiscussedChatID), nullIfEmpty(item.ReadAt),
			nullIfEmpty(item.DismissedAt), item.GroupKey, item.CreatedAt, nullIfEmpty(item.ExpiresAt))
		return e
	})
	if err != nil {
		return nil, err
	}
	return &item, nil
}

// List retorna itens curados do Feed do Vito filtrados por aba sem contadores inflados.
// Filtros: para_voce | acoes | interesses | sugestoes.
func (s *FeedService) List(ctx context.Context, userID, filter string, limit int) ([]FeedItem, error) {
	if s == nil || s.db == nil {
		return []FeedItem{}, nil
	}
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	nowISO := time.Now().UTC().Format(time.RFC3339)
	whereKind := ""
	switch strings.ToLower(strings.TrimSpace(filter)) {
	case "acoes", "actions":
		whereKind = " AND kind IN ('cross_app_action','loop_hygiene','collaboration_network')"
	case "interesses", "interests":
		whereKind = " AND kind = 'radar_interest'"
	case "sugestoes", "suggestions", "ideas":
		whereKind = " AND kind = 'proactive_idea'"
	}
	query := `
		SELECT id, user_id, kind, icon_key, topic, title, body_markdown,
		       source_links_json, media_json, action_label, action_block_id,
		       provenance_json, score, feedback_state, snoozed_until,
		       discussed_chat_id, read_at, dismissed_at, group_key, created_at, expires_at
		FROM feed_items
		WHERE user_id = ?
		  AND feedback_state != 'muted'
		  AND dismissed_at IS NULL
		  AND (snoozed_until IS NULL OR snoozed_until <= ?)
		  AND (expires_at IS NULL OR expires_at > ?)
	` + whereKind + `
		ORDER BY score DESC, created_at DESC
		LIMIT ?
	`
	rows, err := s.db.QueryContext(ctx, query, userID, nowISO, nowISO, limit)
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

// GetByID busca um único item do Feed pertencente ao usuário.
func (s *FeedService) GetByID(ctx context.Context, userID, itemID string) (*FeedItem, error) {
	row := s.db.QueryRowContext(ctx, `
		SELECT id, user_id, kind, icon_key, topic, title, body_markdown,
		       source_links_json, media_json, action_label, action_block_id,
		       provenance_json, score, feedback_state, snoozed_until,
		       discussed_chat_id, read_at, dismissed_at, group_key, created_at, expires_at
		FROM feed_items
		WHERE id = ? AND user_id = ?
		LIMIT 1
	`, itemID, userID)
	it, err := scanFeedItem(row)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return it, err
}

// RecordFeedback grava liked/muted/less_frequent e calibra feed_preferences para o tópico do card.
func (s *FeedService) RecordFeedback(ctx context.Context, userID, itemID, state string) (*FeedItem, *FeedPreference, error) {
	state = strings.ToLower(strings.TrimSpace(state))
	if state != "liked" && state != "muted" && state != "none" && state != "less_frequent" {
		return nil, nil, fmt.Errorf("estado de feedback inválido: %s", state)
	}
	item, err := s.GetByID(ctx, userID, itemID)
	if err != nil || item == nil {
		return nil, nil, err
	}
	err = s.execWrite(ctx, func() error {
		_, e := s.db.ExecContext(ctx, `
			UPDATE feed_items SET feedback_state = ? WHERE id = ? AND user_id = ?
		`, state, itemID, userID)
		return e
	})
	if err != nil {
		return nil, nil, err
	}
	item.FeedbackState = state

	delta := 0.0
	muted := false
	switch state {
	case "liked":
		delta = 0.25
	case "less_frequent":
		delta = -0.25
	case "muted":
		delta = -0.35
		muted = true
	}
	pref, err := s.AdjustPreference(ctx, userID, item.Topic, delta, muted)
	return item, pref, err
}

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

// Snooze adia temporariamente um card ("24h", "until_monday" ou RFC3339).
func (s *FeedService) Snooze(ctx context.Context, userID, itemID, duration string, now time.Time) (string, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	until := ComputeSnoozeUntil(duration, now)
	untilISO := until.UTC().Format(time.RFC3339)
	err := s.execWrite(ctx, func() error {
		_, e := s.db.ExecContext(ctx, `
			UPDATE feed_items SET snoozed_until = ? WHERE id = ? AND user_id = ?
		`, untilISO, itemID, userID)
		return e
	})
	if err != nil {
		return "", err
	}
	return untilISO, nil
}

// Discuss abre/retorna uma conversation_id no Chat Principal com o contexto do card injetado.
func (s *FeedService) Discuss(ctx context.Context, userID, itemID string) (*DiscussResult, error) {
	item, err := s.GetByID(ctx, userID, itemID)
	if err != nil || item == nil {
		return nil, err
	}
	convID := item.DiscussedChatID
	if convID == "" {
		convID = "feed-" + uuid.New().String()
		if err := s.execWrite(ctx, func() error {
			_, e := s.db.ExecContext(ctx, `
				UPDATE feed_items SET discussed_chat_id = ? WHERE id = ? AND user_id = ?
			`, convID, itemID, userID)
			return e
		}); err != nil {
			return nil, err
		}
		item.DiscussedChatID = convID
	}
	provJSON, _ := json.Marshal(item.Provenance)
	prompt := fmt.Sprintf("Contexto do Feed: %s\n%s\nProveniência: %s", item.Title, item.BodyMarkdown, string(provJSON))
	return &DiscussResult{
		ConversationID: convID,
		InjectedPrompt: prompt,
		Item:           *item,
	}, nil
}

// PromoteToRoutine converte uma sugestão do Feed em uma Rotina 2.0 em 1 toque.
func (s *FeedService) PromoteToRoutine(ctx context.Context, userID, itemID string) (string, error) {
	item, err := s.GetByID(ctx, userID, itemID)
	if err != nil || item == nil {
		return "", err
	}
	if s.promote == nil {
		return "", fmt.Errorf("promotor de rotinas não configurado")
	}
	return s.promote(ctx, userID, *item)
}

// Calibrate interpreta uma instrução em linguagem natural da barra superior do Feed.
func (s *FeedService) Calibrate(ctx context.Context, userID, instruction string) (*FeedPreference, string, error) {
	text := strings.TrimSpace(instruction)
	if text == "" {
		return nil, "", fmt.Errorf("instrução vazia")
	}
	low := strings.ToLower(text)
	muted := strings.Contains(low, "menos ") || strings.Contains(low, "silenci") || strings.Contains(low, "para de") || strings.Contains(low, "não quero")
	delta := 0.3
	if muted {
		delta = -0.5
	}
	topic := extractTopicFromInstruction(low)
	pref, err := s.AdjustPreference(ctx, userID, topic, delta, muted)
	if err != nil {
		return nil, "", err
	}
	msg := fmt.Sprintf("Feed ajustado: vou priorizar mais '%s'.", topic)
	if muted {
		msg = fmt.Sprintf("Feed ajustado: vou reduzir alertas de '%s'.", topic)
	}
	return pref, msg, nil
}

// ComputeSnoozeUntil calcula o horário final de pausa para "24h", "until_monday" ou RFC3339.
func ComputeSnoozeUntil(duration string, now time.Time) time.Time {
	switch strings.ToLower(strings.TrimSpace(duration)) {
	case "", "24h", "1d":
		return now.Add(24 * time.Hour)
	case "until_monday", "segunda", "monday":
		days := (int(time.Monday) - int(now.Weekday()) + 7) % 7
		if days == 0 {
			days = 7
		}
		target := now.AddDate(0, 0, days)
		return time.Date(target.Year(), target.Month(), target.Day(), 8, 0, 0, 0, now.Location())
	default:
		if parsed, err := time.Parse(time.RFC3339, duration); err == nil {
			return parsed
		}
		return now.Add(24 * time.Hour)
	}
}

func extractTopicFromInstruction(low string) string {
	cleaned := low
	prefixes := []string{
		"menos de ", "menos sobre ", "menos ", "mais de ", "mais sobre ", "mais ",
		"acompanhar ", "acompanhe ", "silenciar ", "silencia ", "para de mostrar ",
		"não quero ", "nao quero ", "priorizar ", "priorize ",
	}
	for _, p := range prefixes {
		cleaned = strings.TrimPrefix(cleaned, p)
	}
	cleaned = strings.Trim(cleaned, " .!?\"'")
	if len(cleaned) > 40 {
		parts := strings.Fields(cleaned)
		if len(parts) > 3 {
			cleaned = strings.Join(parts[:3], " ")
		}
	}
	if cleaned == "" {
		return "geral"
	}
	return cleaned
}

func defaultIconForKind(kind string) string {
	switch kind {
	case FeedKindCrossApp:
		return "scissors_receipt"
	case FeedKindRadar:
		return "target_price"
	case FeedKindLoopHygiene:
		return "calendar_conflict"
	case FeedKindCollaboration:
		return "code_bracket"
	case FeedKindProactiveIdea:
		return "spark_idea"
	default:
		return "spark_idea"
	}
}

type scannable interface {
	Scan(dest ...any) error
}

func scanFeedItem(row scannable) (*FeedItem, error) {
	var it FeedItem
	var linksJSON, mediaJSON, provJSON string
	var actionBlock, snoozed, chatID, readAt, dismissedAt, expires sql.NullString
	var groupKey sql.NullString
	if err := row.Scan(
		&it.ID, &it.UserID, &it.Kind, &it.IconKey, &it.Topic, &it.Title, &it.BodyMarkdown,
		&linksJSON, &mediaJSON, &it.ActionLabel, &actionBlock,
		&provJSON, &it.Score, &it.FeedbackState, &snoozed,
		&chatID, &readAt, &dismissedAt, &groupKey, &it.CreatedAt, &expires,
	); err != nil {
		return nil, err
	}
	it.ActionBlockID = actionBlock.String
	it.SnoozedUntil = snoozed.String
	it.DiscussedChatID = chatID.String
	it.ReadAt = readAt.String
	it.DismissedAt = dismissedAt.String
	it.GroupKey = groupKey.String
	it.ExpiresAt = expires.String
	_ = json.Unmarshal([]byte(linksJSON), &it.SourceLinks)
	_ = json.Unmarshal([]byte(mediaJSON), &it.Media)
	_ = json.Unmarshal([]byte(provJSON), &it.Provenance)
	if it.SourceLinks == nil {
		it.SourceLinks = []SourceLink{}
	}
	if it.Media == nil {
		it.Media = map[string]any{}
	}
	if it.Provenance == nil {
		it.Provenance = map[string]any{}
	}
	return &it, nil
}
