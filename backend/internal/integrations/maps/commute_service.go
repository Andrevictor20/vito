package maps

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

const (
	defaultRoutesAPIURL = "https://routes.googleapis.com/directions/v2:computeRoutes"
	defaultDailyQuota   = 300
	defaultCacheTTL     = 10 * time.Minute
)

var ErrDailyQuotaExceeded = errors.New("cota diária de consultas ao Google Maps atingida (circuit breaker 300 req/dia)")

// RouteEstimate representa uma estimativa de deslocamento em trânsito real.
type RouteEstimate struct {
	Origin         string `json:"origin"`
	Destination    string `json:"destination"`
	DurationSec    int    `json:"duration_sec"`
	DistanceMeters int    `json:"distance_meters"`
	Summary        string `json:"summary"`
	CacheSource    string `json:"cache_source"` // "l1_memory" | "l2_sqlite" | "routes_api"
}

type l1Entry struct {
	estimate  RouteEstimate
	expiresAt time.Time
}

// CommuteService calcula tempo de deslocamento com cache L1/L2 (TTL 10m), arredondamento e circuit breaker 300 req/dia.
type CommuteService struct {
	db         *sql.DB
	vaultSvc   *vault.VaultService
	httpClient *http.Client
	routesURL  string
	dailyLimit int
	cacheTTL   time.Duration

	l1Mu sync.RWMutex
	l1   map[string]l1Entry
}

// NewCommuteService cria o serviço de trânsito preditivo do Google Maps.
func NewCommuteService(db *sql.DB, vaultSvc *vault.VaultService, client *http.Client) *CommuteService {
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	return &CommuteService{
		db:         db,
		vaultSvc:   vaultSvc,
		httpClient: client,
		routesURL:  defaultRoutesAPIURL,
		dailyLimit: defaultDailyQuota,
		cacheTTL:   defaultCacheTTL,
		l1:         make(map[string]l1Entry),
	}
}

// SetRoutesURL sobrescreve o endpoint da Routes API v2 (útil em testes).
func (s *CommuteService) SetRoutesURL(u string) {
	if strings.TrimSpace(u) != "" {
		s.routesURL = strings.TrimSpace(u)
	}
}

// RoundLocationKey normaliza endereços ou arredonda coordenadas "lat,lng" para 3 casas decimais (~110m).
func RoundLocationKey(raw string) string {
	trimmed := strings.TrimSpace(raw)
	parts := strings.Split(trimmed, ",")
	if len(parts) == 2 {
		lat, err1 := strconv.ParseFloat(strings.TrimSpace(parts[0]), 64)
		lng, err2 := strconv.ParseFloat(strings.TrimSpace(parts[1]), 64)
		if err1 == nil && err2 == nil {
			rLat := math.Round(lat*1000) / 1000
			rLng := math.Round(lng*1000) / 1000
			return fmt.Sprintf("%.3f,%.3f", rLat, rLng)
		}
	}
	return strings.ToLower(trimmed)
}

// CheckRoute consulta o tempo de trânsito entre origem e destino usando L1 -> L2 -> Routes API v2.
func (s *CommuteService) CheckRoute(ctx context.Context, userID, origin, destination string) (*RouteEstimate, error) {
	if strings.TrimSpace(origin) == "" || strings.TrimSpace(destination) == "" {
		return nil, fmt.Errorf("origin e destination são obrigatórios")
	}
	origKey := RoundLocationKey(origin)
	destKey := RoundLocationKey(destination)
	cacheKey := origKey + "->" + destKey
	now := time.Now().UTC()

	// 1. Cache L1 em memória
	s.l1Mu.RLock()
	if entry, ok := s.l1[cacheKey]; ok && now.Before(entry.expiresAt) {
		s.l1Mu.RUnlock()
		est := entry.estimate
		est.CacheSource = "l1_memory"
		return &est, nil
	}
	s.l1Mu.RUnlock()

	// 2. Cache L2 em SQLite
	if est, ok := s.loadFromL2(ctx, cacheKey, now); ok {
		s.saveToL1(cacheKey, *est, now.Add(s.cacheTTL))
		return est, nil
	}

	// 3. Verifica cota diária (circuit breaker rígido de 300 req/dia)
	allowed, err := s.consumeDailyQuota(ctx, now.Format("2006-01-02"))
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrDailyQuotaExceeded
	}

	apiKey := ""
	if s.vaultSvc != nil && strings.TrimSpace(userID) != "" {
		if creds, credErr := s.vaultSvc.GetDecryptedCredentials(ctx, userID, "google_maps"); credErr == nil {
			apiKey = strings.TrimSpace(creds["api_key"])
		}
	}
	if apiKey == "" {
		return nil, fmt.Errorf("chave Google Maps não configurada no cofre")
	}

	durSec, distMeters, err := s.fetchRoutesV2(ctx, apiKey, origin, destination)
	if err != nil {
		return nil, err
	}
	est := RouteEstimate{
		Origin:         origin,
		Destination:    destination,
		DurationSec:    durSec,
		DistanceMeters: distMeters,
		Summary:        fmt.Sprintf("%d min (%0.1f km)", int(math.Ceil(float64(durSec)/60.0)), float64(distMeters)/1000.0),
		CacheSource:    "routes_api",
	}
	expiresAt := now.Add(s.cacheTTL)
	s.saveToL1(cacheKey, est, expiresAt)
	_ = s.saveToL2(ctx, cacheKey, origKey, destKey, est, expiresAt)
	return &est, nil
}

// ComputeLeaveAlert calcula o horário ideal para sair considerando margem de 10 minutos antes do evento.
func (s *CommuteService) ComputeLeaveAlert(ctx context.Context, userID, origin, destination string, eventStart time.Time) (time.Time, *RouteEstimate, error) {
	est, err := s.CheckRoute(ctx, userID, origin, destination)
	if err != nil {
		return time.Time{}, nil, err
	}
	buffer := 10 * time.Minute
	leaveAt := eventStart.Add(-time.Duration(est.DurationSec)*time.Second - buffer)
	return leaveAt, est, nil
}

// ComputeLeaveAlertSummary retorna o horário de saída e resumo textual (compatível com ReminderWorker).
func (s *CommuteService) ComputeLeaveAlertSummary(ctx context.Context, userID, origin, destination string, eventStart time.Time) (time.Time, string, error) {
	leaveAt, est, err := s.ComputeLeaveAlert(ctx, userID, origin, destination, eventStart)
	if err != nil {
		return time.Time{}, "", err
	}
	return leaveAt, est.Summary, nil
}

// DefaultOriginForUser obtém o endereço padrão de saída (home_address ou work_address) salvo no cofre.
func (s *CommuteService) DefaultOriginForUser(ctx context.Context, userID string) string {
	if s.vaultSvc == nil || strings.TrimSpace(userID) == "" {
		return ""
	}
	creds, err := s.vaultSvc.GetDecryptedCredentials(ctx, userID, "google_maps")
	if err != nil {
		return ""
	}
	if home := strings.TrimSpace(creds["home_address"]); home != "" {
		return home
	}
	return strings.TrimSpace(creds["work_address"])
}

func (s *CommuteService) saveToL1(key string, est RouteEstimate, expiresAt time.Time) {
	s.l1Mu.Lock()
	s.l1[key] = l1Entry{estimate: est, expiresAt: expiresAt}
	s.l1Mu.Unlock()
}

func (s *CommuteService) loadFromL2(ctx context.Context, cacheKey string, now time.Time) (*RouteEstimate, bool) {
	if s.db == nil {
		return nil, false
	}
	var orig, dest, summary string
	var dur, dist int
	var exp time.Time
	err := s.db.QueryRowContext(ctx, `
		SELECT origin_key, dest_key, duration_sec, distance_meters, summary, expires_at
		FROM maps_commute_cache
		WHERE cache_key = ?`, cacheKey).Scan(&orig, &dest, &dur, &dist, &summary, &exp)
	if err != nil || !now.Before(exp) {
		return nil, false
	}
	return &RouteEstimate{
		Origin:         orig,
		Destination:    dest,
		DurationSec:    dur,
		DistanceMeters: dist,
		Summary:        summary,
		CacheSource:    "l2_sqlite",
	}, true
}

func (s *CommuteService) saveToL2(ctx context.Context, cacheKey, origKey, destKey string, est RouteEstimate, expiresAt time.Time) error {
	if s.db == nil {
		return nil
	}
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := s.db.ExecContext(ctx, `
			INSERT INTO maps_commute_cache (cache_key, origin_key, dest_key, duration_sec, distance_meters, summary, expires_at, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
			ON CONFLICT(cache_key) DO UPDATE SET
				duration_sec = excluded.duration_sec,
				distance_meters = excluded.distance_meters,
				summary = excluded.summary,
				expires_at = excluded.expires_at`,
			cacheKey, origKey, destKey, est.DurationSec, est.DistanceMeters, est.Summary, expiresAt,
		)
		return err
	})
}

func (s *CommuteService) consumeDailyQuota(ctx context.Context, quotaDate string) (bool, error) {
	if s.db == nil {
		return true, nil
	}
	allowed := false
	err := database.ExecuteQueuedWrite(ctx, func() error {
		var count int
		err := s.db.QueryRowContext(ctx, `SELECT request_count FROM maps_daily_quota WHERE quota_date = ?`, quotaDate).Scan(&count)
		if errors.Is(err, sql.ErrNoRows) {
			count = 0
		} else if err != nil {
			return err
		}
		if count >= s.dailyLimit {
			allowed = false
			return nil
		}
		_, err = s.db.ExecContext(ctx, `
			INSERT INTO maps_daily_quota (quota_date, request_count, updated_at)
			VALUES (?, 1, CURRENT_TIMESTAMP)
			ON CONFLICT(quota_date) DO UPDATE SET
				request_count = request_count + 1,
				updated_at = CURRENT_TIMESTAMP`, quotaDate)
		if err == nil {
			allowed = true
		}
		return err
	})
	return allowed, err
}

func (s *CommuteService) fetchRoutesV2(ctx context.Context, apiKey, origin, destination string) (int, int, error) {
	body, _ := json.Marshal(map[string]any{
		"origin":            map[string]any{"address": origin},
		"destination":       map[string]any{"address": destination},
		"travelMode":        "DRIVE",
		"routingPreference": "TRAFFIC_AWARE",
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.routesURL, bytes.NewReader(body))
	if err != nil {
		return 0, 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Goog-Api-Key", apiKey)
	req.Header.Set("X-Goog-FieldMask", "routes.duration,routes.distanceMeters")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return 0, 0, err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return 0, 0, fmt.Errorf("google maps routes v2 retornou HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	var parsed struct {
		Routes []struct {
			Duration       string `json:"duration"`
			DistanceMeters int    `json:"distanceMeters"`
		} `json:"routes"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil || len(parsed.Routes) == 0 {
		return 0, 0, fmt.Errorf("nenhuma rota encontrada")
	}
	durStr := strings.TrimSuffix(strings.TrimSpace(parsed.Routes[0].Duration), "s")
	durSec, _ := strconv.Atoi(durStr)
	return durSec, parsed.Routes[0].DistanceMeters, nil
}
