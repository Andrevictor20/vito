package maps

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// MapsCommuteToolset expõe cálculo de rota e alerta de saída preditivo para o ADK e Bots.
type MapsCommuteToolset struct {
	svc *CommuteService
}

// NewMapsCommuteToolset cria o toolset maps_commute.
func NewMapsCommuteToolset(svc *CommuteService) *MapsCommuteToolset {
	return &MapsCommuteToolset{svc: svc}
}

func (t *MapsCommuteToolset) Name() domain.ToolsetName {
	return domain.ToolsetMapsCommute
}

func (t *MapsCommuteToolset) Description() string {
	return "Calcula tempo de deslocamento em trânsito real e horário ideal de saída via Google Maps."
}

func (t *MapsCommuteToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	return false, false, map[string]any{"provider": "google_maps", "operation": operation}
}

func (t *MapsCommuteToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "google_maps",
			ActionKey:   "maps:read",
			Label:       "Consultar trânsito e horário de saída",
			Description: "Estima tempo de deslocamento para compromissos presenciais.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"check_route", "leave_alert"},
		},
	}
}

func (t *MapsCommuteToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if t.svc == nil {
		return nil, fmt.Errorf("CommuteService não inicializado")
	}
	userID := ""
	if execCtx != nil {
		userID = execCtx.UserID
	}
	var params struct {
		Origin      string `json:"origin"`
		Destination string `json:"destination"`
		EventStart  string `json:"event_start"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	switch operation {
	case "check_route", "compute_route":
		est, err := t.svc.CheckRoute(ctx, userID, params.Origin, params.Destination)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          est,
			Cards:         []domain.ChatCard{buildRouteMapCard(est, "")},
			SummaryForLLM: fmt.Sprintf("Trajeto estimado: %s (fonte: %s).", est.Summary, est.CacheSource),
		}, nil
	case "leave_alert", "departure_time":
		startAt, err := time.Parse(time.RFC3339, strings.TrimSpace(params.EventStart))
		if err != nil {
			return nil, fmt.Errorf("event_start deve estar em RFC3339: %w", err)
		}
		leaveAt, est, err := t.svc.ComputeLeaveAlert(ctx, userID, params.Origin, params.Destination, startAt)
		if err != nil {
			return nil, err
		}
		leaveISO := leaveAt.Format(time.RFC3339)
		return &domain.ToolExecutionResult{
			Status: "COMPLETED",
			Data: map[string]any{
				"leave_at": leaveISO,
				"route":    est,
			},
			Cards:         []domain.ChatCard{buildRouteMapCard(est, leaveISO)},
			SummaryForLLM: fmt.Sprintf("Saia às %s (%s de trânsito).", leaveAt.Local().Format("15:04"), est.Summary),
		}, nil
	default:
		return nil, fmt.Errorf("operação desconhecida no maps_commute: %s", operation)
	}
}

func buildRouteMapCard(est *RouteEstimate, leaveAt string) domain.ChatCard {
	if est == nil {
		return domain.ChatCard{Type: "route_map", Title: "Rota estimada"}
	}
	id := "route-" + RoundLocationKey(est.Origin) + "-" + RoundLocationKey(est.Destination)
	data := map[string]any{
		"origin":          est.Origin,
		"destination":     est.Destination,
		"duration_sec":    est.DurationSec,
		"distance_meters": est.DistanceMeters,
		"summary":         est.Summary,
		"cache_source":    est.CacheSource,
	}
	if leaveAt != "" {
		data["leave_at"] = leaveAt
	}
	return domain.ChatCard{
		ID:       id,
		Type:     "route_map",
		Title:    fmt.Sprintf("%s → %s", est.Origin, est.Destination),
		Subtitle: est.Summary,
		Data:     data,
	}
}
