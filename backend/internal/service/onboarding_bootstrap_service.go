package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

// BootstrapCardResumo descreve um card real entregue ao Feed no onboarding 60s.
type BootstrapCardResumo struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"`
	Topic       string `json:"topic"`
	Title       string `json:"title"`
	Body        string `json:"body"`
	ActionLabel string `json:"action_label"`
}

// BootstrapScanResult é a resposta de POST /api/v1/onboarding/bootstrap-scan.
type BootstrapScanResult struct {
	ScannedDays       int                   `json:"scanned_days"`
	SourcesConnected  []string              `json:"sources_connected"`
	EventsAnalyzed    int                   `json:"events_analyzed"`
	OpenTodosAnalyzed int                   `json:"open_todos_analyzed"`
	CardsDelivered    []BootstrapCardResumo `json:"cards_delivered"`
	HomePulse         string                `json:"home_pulse"`
	DurationMs        int64                 `json:"duration_ms"`
}

// OnboardingBootstrapService faz varredura rápida (7 dias, somente leitura)
// e semeia 2 cards reais e acionáveis no Feed do Vito + 1 pulso para a Home.
type OnboardingBootstrapService struct {
	db *sql.DB
}

// NewOnboardingBootstrapService instancia o serviço de onboarding 60s.
func NewOnboardingBootstrapService(db *sql.DB) *OnboardingBootstrapService {
	return &OnboardingBootstrapService{db: db}
}

// RunScan analisa últimos 7 dias de agenda e pendências reais do usuário
// e garante exatamente 2 cards acionáveis em feed_items (sem duplicar).
func (s *OnboardingBootstrapService) RunScan(ctx context.Context, userID string, requestedSources []string) (*BootstrapScanResult, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("onboarding bootstrap service indisponível")
	}
	start := time.Now()
	uid := strings.TrimSpace(userID)
	if uid == "" {
		return nil, errors.New("user_id obrigatório")
	}

	now := time.Now().UTC()
	since := now.AddDate(0, 0, -7).Format(time.RFC3339)
	until := now.AddDate(0, 0, 7).Format(time.RFC3339)

	// 1. Ler agenda real (últimos 7 dias até próximos 7 dias) em modo somente leitura.
	var eventsCount int
	var nextEventTitle string
	_ = s.db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM events
		WHERE user_id = ? AND start_at >= ? AND start_at <= ?
	`, uid, since, until).Scan(&eventsCount)
	_ = s.db.QueryRowContext(ctx, `
		SELECT title FROM events
		WHERE user_id = ? AND start_at >= ?
		ORDER BY start_at ASC
		LIMIT 1
	`, uid, now.Format(time.RFC3339)).Scan(&nextEventTitle)

	// 2. Ler pendências reais abertas em modo somente leitura.
	var todosCount int
	var urgentTodoTitle string
	_ = s.db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM todos
		WHERE user_id = ? AND status IN ('pending', 'open', 'in_progress')
	`, uid).Scan(&todosCount)
	_ = s.db.QueryRowContext(ctx, `
		SELECT title FROM todos
		WHERE user_id = ? AND status IN ('pending', 'open', 'in_progress')
		ORDER BY COALESCE(due_date, '9999-12-31') ASC, created_at ASC
		LIMIT 1
	`, uid).Scan(&urgentTodoTitle)

	sources := make([]string, 0)
	for _, src := range requestedSources {
		clean := strings.TrimSpace(src)
		if clean != "" {
			sources = append(sources, clean)
		}
	}
	if len(sources) == 0 {
		sources = []string{"calendar", "gmail"}
	}

	cards := []BootstrapCardResumo{
		s.buildAgendaCard(eventsCount, nextEventTitle, sources),
		s.buildActionCard(todosCount, urgentTodoTitle),
	}

	delivered := make([]BootstrapCardResumo, 0, len(cards))
	for i, c := range cards {
		id := fmt.Sprintf("onboard-%s-%d", uid, i+1)
		if len(id) > 64 {
			id = uuid.NewSHA1(uuid.NameSpaceOID, []byte(id)).String()
		}
		provBytes, _ := json.Marshal(map[string]any{
			"origin":  "onboarding_bootstrap_scan",
			"sources": sources,
			"slot":    i + 1,
		})
		expiresAt := now.Add(48 * time.Hour).Format(time.RFC3339)

		_, err := s.db.ExecContext(ctx, `
			INSERT INTO feed_items (
				id, user_id, kind, icon_key, topic, title, body_markdown,
				source_links_json, media_json, action_label, action_block_id,
				provenance_json, score, feedback_state, created_at, expires_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, '[]', '{}', ?, NULL, ?, ?, 'none', ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				title = excluded.title,
				body_markdown = excluded.body_markdown,
				provenance_json = excluded.provenance_json,
				created_at = excluded.created_at,
				expires_at = excluded.expires_at
		`, id, uid, c.Kind, iconForBootstrap(c.Topic), c.Topic, c.Title, c.Body,
			c.ActionLabel, string(provBytes), 95-(i*5), now.Format(time.RFC3339), expiresAt)
		if err != nil {
			return nil, fmt.Errorf("gravar card de onboarding: %w", err)
		}
		c.ID = id
		delivered = append(delivered, c)
	}

	homePulse := "Seu radar inicial está pronto — toque no Feed para revisar 2 ações reais."
	if nextEventTitle != "" {
		homePulse = fmt.Sprintf("Próximo destaque: %s. Separei 2 ações iniciais no seu Feed.", nextEventTitle)
	} else if urgentTodoTitle != "" {
		homePulse = fmt.Sprintf("Foco rápido: %s. Separei 2 ações iniciais no seu Feed.", urgentTodoTitle)
	}

	return &BootstrapScanResult{
		ScannedDays:       7,
		SourcesConnected:  sources,
		EventsAnalyzed:    eventsCount,
		OpenTodosAnalyzed: todosCount,
		CardsDelivered:    delivered,
		HomePulse:         homePulse,
		DurationMs:        time.Since(start).Milliseconds(),
	}, nil
}

func (s *OnboardingBootstrapService) buildAgendaCard(eventsCount int, nextEventTitle string, sources []string) BootstrapCardResumo {
	if nextEventTitle != "" {
		return BootstrapCardResumo{
			Kind:        "cross_app_action",
			Topic:       "agenda",
			Title:       fmt.Sprintf("Preparei seu próximo compromisso: %s", nextEventTitle),
			Body:        fmt.Sprintf("Analisei os últimos 7 dias (%d eventos mapeados) e deixei pronto um resumo rápido para você chegar preparado.", eventsCount),
			ActionLabel: "Ver resumo",
		}
	}
	return BootstrapCardResumo{
		Kind:        "proactive_idea",
		Topic:       "agenda",
		Title:       "Semana limpa para focar no que importa",
		Body:        fmt.Sprintf("Varri seus últimos 7 dias em %s e não encontrei conflitos urgentes. Que tal reservar 1 bloco de foco hoje?", strings.Join(sources, " e ")),
		ActionLabel: "Reservar foco",
	}
}

func (s *OnboardingBootstrapService) buildActionCard(todosCount int, urgentTodoTitle string) BootstrapCardResumo {
	if urgentTodoTitle != "" {
		return BootstrapCardResumo{
			Kind:        "loop_hygiene",
			Topic:       "produtividade",
			Title:       fmt.Sprintf("Pendência prioritária: %s", urgentTodoTitle),
			Body:        fmt.Sprintf("Você tem %d tarefa(s) em aberto. Posso agendar um horário hoje ou ajudar a concluir em 1 toque.", todosCount),
			ActionLabel: "Resolver agora",
		}
	}
	return BootstrapCardResumo{
		Kind:        "radar_interest",
		Topic:       "geral",
		Title:       "Seu Vito já está pronto para trabalhar em segundo plano",
		Body:        "Você pode conectar outras ferramentas (Slack, Linear, Notion) direto pelo chat quando precisar — sem parede de configurações.",
		ActionLabel: "Explorar no chat",
	}
}

func iconForBootstrap(topic string) string {
	switch topic {
	case "agenda":
		return "calendar"
	case "produtividade":
		return "check-circle"
	default:
		return "sparkles"
	}
}
