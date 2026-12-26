package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"
)

const (
	MemorySourceRouting = "routing"
	MemorySourceFinance = "finance"
	MemorySourceFeed    = "feed"
	MemorySourcePerson  = "person"
)

var (
	ErrMemoryItemNotFound = errors.New("item de memória não encontrado")
	ErrMemorySourceBad    = errors.New("fonte de memória inválida")
)

// MemoryOverviewItem representa uma regra ou aprendizado exibido em linguagem clara na "Memória do Vito".
type MemoryOverviewItem struct {
	ID           string `json:"id"`
	Source       string `json:"source"`
	Label        string `json:"label"`
	Value        string `json:"value"`
	Subtitle     string `json:"subtitle,omitempty"`
	Muted        bool   `json:"muted,omitempty"`
	Confidence   string `json:"confidence,omitempty"`
	VipScore     int    `json:"vip_score,omitempty"`
	CanReactivate bool  `json:"can_reactivate,omitempty"`
	UpdatedAt    string `json:"updated_at,omitempty"`
}

// MemoryOverviewResponse agrega tudo o que o Vito aprendeu sobre roteamento, finanças, feed e pessoas.
type MemoryOverviewResponse struct {
	Routing     []MemoryOverviewItem `json:"routing"`
	Finance     []MemoryOverviewItem `json:"finance"`
	Feed        []MemoryOverviewItem `json:"feed"`
	People      []MemoryOverviewItem `json:"people"`
	TotalCount  int                  `json:"total_count"`
	GeneratedAt string               `json:"generated_at"`
}

// MemoryOverviewPatch descreve alterações permitidas em PATCH /api/v1/memory/item/{source}/{id}.
type MemoryOverviewPatch struct {
	Value       *string `json:"value,omitempty"`
	CategoryPT  *string `json:"category_pt,omitempty"`
	Muted       *bool   `json:"muted,omitempty"`
	ToneProfile *string `json:"tone_profile,omitempty"`
	VipScore    *int    `json:"vip_score,omitempty"`
	Relationship *string `json:"relationship,omitempty"`
}

// MemoryOverviewService lê, edita e esquece regras em user_routing_prefs, finance_rules, feed_preferences e people.
type MemoryOverviewService struct {
	db *sql.DB
}

// NewMemoryOverviewService cria o serviço de visão unificada da "Memória do Vito".
func NewMemoryOverviewService(db *sql.DB) *MemoryOverviewService {
	return &MemoryOverviewService{db: db}
}

// GetOverview retorna a lista limpa e agrupada de tudo que o Vito aprendeu.
func (s *MemoryOverviewService) GetOverview(ctx context.Context, userID string) (*MemoryOverviewResponse, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("memory overview service indisponível")
	}
	uid := strings.TrimSpace(userID)
	resp := &MemoryOverviewResponse{
		Routing:     make([]MemoryOverviewItem, 0),
		Finance:     make([]MemoryOverviewItem, 0),
		Feed:        make([]MemoryOverviewItem, 0),
		People:      make([]MemoryOverviewItem, 0),
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
	}

	if items, err := s.listRouting(ctx, uid); err == nil {
		resp.Routing = items
	}
	if items, err := s.listFinance(ctx, uid); err == nil {
		resp.Finance = items
	}
	if items, err := s.listFeed(ctx, uid); err == nil {
		resp.Feed = items
	}
	if items, err := s.listPeople(ctx, uid); err == nil {
		resp.People = items
	}
	resp.TotalCount = len(resp.Routing) + len(resp.Finance) + len(resp.Feed) + len(resp.People)
	return resp, nil
}

// UpdateItem atualiza imediatamente uma regra ou preferência na origem real.
func (s *MemoryOverviewService) UpdateItem(ctx context.Context, userID, source, rawID string, patch MemoryOverviewPatch) error {
	if s == nil || s.db == nil {
		return errors.New("memory overview service indisponível")
	}
	uid := strings.TrimSpace(userID)
	id, _ := url.PathUnescape(strings.TrimSpace(rawID))
	now := time.Now().UTC().Format(time.RFC3339)

	switch strings.ToLower(strings.TrimSpace(source)) {
	case MemorySourceRouting:
		prefType, keyName, ok := splitRoutingID(id)
		if !ok {
			return ErrMemoryItemNotFound
		}
		if patch.Value == nil || strings.TrimSpace(*patch.Value) == "" {
			return errors.New("value obrigatório")
		}
		res, err := s.db.ExecContext(ctx, `
			UPDATE user_routing_prefs
			SET target_value = ?, confidence = 'confirmed', updated_at = ?
			WHERE user_id = ? AND pref_type = ? AND key_name = ?
		`, strings.TrimSpace(*patch.Value), now, uid, prefType, keyName)
		return checkAffected(res, err)

	case MemorySourceFinance:
		cat := ""
		if patch.CategoryPT != nil {
			cat = strings.TrimSpace(*patch.CategoryPT)
		} else if patch.Value != nil {
			cat = strings.TrimSpace(*patch.Value)
		}
		if cat == "" {
			return errors.New("value ou category_pt obrigatório")
		}
		res, err := s.db.ExecContext(ctx, `
			UPDATE finance_rules
			SET set_category_pt = ?
			WHERE id = ? AND user_id = ?
		`, cat, id, uid)
		return checkAffected(res, err)

	case MemorySourceFeed:
		mutedInt := 0
		if patch.Muted != nil && *patch.Muted {
			mutedInt = 1
		}
		weight := 1.0
		if mutedInt == 1 {
			weight = 0.0
		}
		res, err := s.db.ExecContext(ctx, `
			UPDATE feed_preferences
			SET muted = ?, weight = ?, updated_at = ?
			WHERE user_id = ? AND topic = ?
		`, mutedInt, weight, now, uid, id)
		return checkAffected(res, err)

	case MemorySourcePerson:
		var sets []string
		var args []any
		if patch.ToneProfile != nil {
			sets = append(sets, "tone_profile = ?")
			args = append(args, strings.TrimSpace(*patch.ToneProfile))
		} else if patch.Value != nil {
			sets = append(sets, "tone_profile = ?")
			args = append(args, strings.TrimSpace(*patch.Value))
		}
		if patch.VipScore != nil {
			sets = append(sets, "vip_score = ?")
			args = append(args, *patch.VipScore)
		}
		if patch.Relationship != nil {
			sets = append(sets, "relationship = ?")
			args = append(args, strings.TrimSpace(*patch.Relationship))
		}
		if len(sets) == 0 {
			return errors.New("nenhum campo para atualizar")
		}
		sets = append(sets, "updated_at = ?")
		args = append(args, now, id, uid)
		res, err := s.db.ExecContext(ctx, `UPDATE people SET `+strings.Join(sets, ", ")+` WHERE id = ? AND user_id = ?`, args...)
		return checkAffected(res, err)

	default:
		return ErrMemorySourceBad
	}
}

// DeleteItem esquece uma regra ou preferência imediatamente (em feed, remove silenciamento/preferência).
func (s *MemoryOverviewService) DeleteItem(ctx context.Context, userID, source, rawID string) error {
	if s == nil || s.db == nil {
		return errors.New("memory overview service indisponível")
	}
	uid := strings.TrimSpace(userID)
	id, _ := url.PathUnescape(strings.TrimSpace(rawID))

	switch strings.ToLower(strings.TrimSpace(source)) {
	case MemorySourceRouting:
		prefType, keyName, ok := splitRoutingID(id)
		if !ok {
			return ErrMemoryItemNotFound
		}
		res, err := s.db.ExecContext(ctx, `
			DELETE FROM user_routing_prefs
			WHERE user_id = ? AND pref_type = ? AND key_name = ?
		`, uid, prefType, keyName)
		return checkAffected(res, err)

	case MemorySourceFinance:
		res, err := s.db.ExecContext(ctx, `DELETE FROM finance_rules WHERE id = ? AND user_id = ?`, id, uid)
		return checkAffected(res, err)

	case MemorySourceFeed:
		res, err := s.db.ExecContext(ctx, `DELETE FROM feed_preferences WHERE user_id = ? AND topic = ?`, uid, id)
		return checkAffected(res, err)

	case MemorySourcePerson:
		res, err := s.db.ExecContext(ctx, `
			UPDATE people
			SET tone_profile = NULL, vip_score = 0, updated_at = ?
			WHERE id = ? AND user_id = ?
		`, time.Now().UTC().Format(time.RFC3339), id, uid)
		return checkAffected(res, err)

	default:
		return ErrMemorySourceBad
	}
}

func (s *MemoryOverviewService) listRouting(ctx context.Context, uid string) ([]MemoryOverviewItem, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT pref_type, key_name, target_value, confidence, updated_at
		FROM user_routing_prefs
		WHERE user_id = ?
		ORDER BY updated_at DESC
	`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]MemoryOverviewItem, 0)
	for rows.Next() {
		var pt, key, val, conf, upd string
		if err := rows.Scan(&pt, &key, &val, &conf, &upd); err != nil {
			continue
		}
		label := formatRoutingLabel(pt, key)
		out = append(out, MemoryOverviewItem{
			ID:         pt + ":" + key,
			Source:     MemorySourceRouting,
			Label:      label,
			Value:      val,
			Confidence: conf,
			UpdatedAt:  upd,
		})
	}
	return out, nil
}

func (s *MemoryOverviewService) listFinance(ctx context.Context, uid string) ([]MemoryOverviewItem, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, match_type, match_value, COALESCE(set_category_pt, ''), COALESCE(set_flow_type, ''), COALESCE(note, ''), created_at
		FROM finance_rules
		WHERE user_id = ?
		ORDER BY created_at DESC
	`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]MemoryOverviewItem, 0)
	for rows.Next() {
		var id, mt, mv, cat, flow, note, cr string
		if err := rows.Scan(&id, &mt, &mv, &cat, &flow, &note, &cr); err != nil {
			continue
		}
		val := cat
		if val == "" {
			val = flow
		}
		label := mv
		if strings.EqualFold(mt, "merchant") {
			label = "Lançamentos de " + mv
		} else if strings.EqualFold(mt, "person_id") {
			label = "Pix/Transferência para " + mv
		}
		out = append(out, MemoryOverviewItem{
			ID:        id,
			Source:    MemorySourceFinance,
			Label:     label,
			Value:     val,
			Subtitle:  note,
			UpdatedAt: cr,
		})
	}
	return out, nil
}

func (s *MemoryOverviewService) listFeed(ctx context.Context, uid string) ([]MemoryOverviewItem, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT topic, weight, muted, updated_at
		FROM feed_preferences
		WHERE user_id = ?
		ORDER BY muted DESC, updated_at DESC
	`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]MemoryOverviewItem, 0)
	for rows.Next() {
		var topic, upd string
		var weight float64
		var mutedInt int
		if err := rows.Scan(&topic, &weight, &mutedInt, &upd); err != nil {
			continue
		}
		muted := mutedInt == 1
		val := "Priorizado"
		label := "Tema no Feed: " + topic
		if muted {
			val = "Silenciado"
			label = "Silenciado no Feed: " + topic
		} else if weight < 0.8 {
			val = "Menos frequente"
		}
		out = append(out, MemoryOverviewItem{
			ID:            topic,
			Source:        MemorySourceFeed,
			Label:         label,
			Value:         val,
			Muted:         muted,
			CanReactivate: muted,
			UpdatedAt:     upd,
		})
	}
	return out, nil
}

func (s *MemoryOverviewService) listPeople(ctx context.Context, uid string) ([]MemoryOverviewItem, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, display_name, COALESCE(relationship, ''), vip_score, COALESCE(tone_profile, ''), updated_at
		FROM people
		WHERE user_id = ? AND (COALESCE(tone_profile, '') != '' OR vip_score > 0 OR COALESCE(relationship, '') != '')
		ORDER BY vip_score DESC, updated_at DESC
	`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]MemoryOverviewItem, 0)
	for rows.Next() {
		var id, name, rel, tone, upd string
		var vip int
		if err := rows.Scan(&id, &name, &rel, &vip, &tone, &upd); err != nil {
			continue
		}
		val := tone
		if val == "" && vip > 0 {
			val = fmt.Sprintf("Prioridade %d", vip)
		}
		if val == "" {
			val = rel
		}
		out = append(out, MemoryOverviewItem{
			ID:        id,
			Source:    MemorySourcePerson,
			Label:     name,
			Value:     val,
			Subtitle:  rel,
			VipScore:  vip,
			UpdatedAt: upd,
		})
	}
	return out, nil
}

func splitRoutingID(id string) (prefType, keyName string, ok bool) {
	parts := strings.SplitN(id, ":", 2)
	if len(parts) != 2 || strings.TrimSpace(parts[0]) == "" || strings.TrimSpace(parts[1]) == "" {
		return "", "", false
	}
	return strings.TrimSpace(parts[0]), strings.TrimSpace(parts[1]), true
}

func formatRoutingLabel(prefType, keyName string) string {
	switch prefType {
	case "category_default":
		if strings.EqualFold(keyName, "task") || strings.EqualFold(keyName, "tarefas") {
			return "Tarefas padrão"
		}
		return "Padrão para " + keyName
	case "lexicon":
		return "Atalho: " + keyName
	case "channel_style":
		return "Estilo em " + keyName
	default:
		return keyName
	}
}

func checkAffected(res sql.Result, err error) error {
	if err != nil {
		return err
	}
	if res == nil {
		return ErrMemoryItemNotFound
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrMemoryItemNotFound
	}
	return nil
}
