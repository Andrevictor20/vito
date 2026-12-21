package maps

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestCommuteService_CacheL1L2AndCircuitBreaker(t *testing.T) {
	if got := RoundLocationKey("-23.55052, -46.633308"); got != "-23.551,-46.633" {
		t.Fatalf("arredondamento inesperado: %q", got)
	}

	var apiCalls int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&apiCalls, 1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"routes":[{"duration":"1500s","distanceMeters":12400}]}`))
	}))
	defer srv.Close()

	db, err := database.Open(filepath.Join(t.TempDir(), "maps.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u-m', 'M', 'm@test.com', 'h', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)

	vaultSvc := vault.NewVaultService(vault.NewVaultRepository(db), vault.NewProviderRegistry(), "test-secret-key-at-least-32-bytes-long")
	_, err = vaultSvc.SaveSecretAccount(context.Background(), "u-m", vault.SaveSecretAccountInput{
		ProviderKey: "google_maps",
		Secrets:     map[string]string{"api_key": "AIzaTestKey"},
	})
	if err != nil {
		t.Fatal(err)
	}

	svc := NewCommuteService(db, vaultSvc, srv.Client())
	svc.SetRoutesURL(srv.URL)
	ctx := context.Background()

	// 1. Primeira chamada vai na Routes API
	est1, err := svc.CheckRoute(ctx, "u-m", "-23.55052,-46.633308", "-23.56141,-46.65588")
	if err != nil {
		t.Fatalf("CheckRoute falhou: %v", err)
	}
	if est1.CacheSource != "routes_api" || est1.DurationSec != 1500 {
		t.Fatalf("estimativa inesperada: %#v", est1)
	}

	// 2. Segunda chamada com coordenada dentro da mesma célula (~110m) usa L1 sem chamar API
	est2, err := svc.CheckRoute(ctx, "u-m", "-23.55051,-46.63331", "-23.56142,-46.65589")
	if err != nil || est2.CacheSource != "l1_memory" || atomic.LoadInt32(&apiCalls) != 1 {
		t.Fatalf("esperava hit L1 sem nova chamada HTTP: est=%#v calls=%d err=%v", est2, apiCalls, err)
	}

	// 3. Nova instância do serviço (L1 vazio) lê do cache L2 SQLite sem chamar API
	svc2 := NewCommuteService(db, vaultSvc, srv.Client())
	svc2.SetRoutesURL(srv.URL)
	est3, err := svc2.CheckRoute(ctx, "u-m", "-23.55051,-46.63331", "-23.56142,-46.65589")
	if err != nil || est3.CacheSource != "l2_sqlite" || atomic.LoadInt32(&apiCalls) != 1 {
		t.Fatalf("esperava hit L2 SQLite sem nova chamada HTTP: est=%#v calls=%d err=%v", est3, apiCalls, err)
	}

	// 4. Circuit breaker bloqueia ao atingir 300 req/dia
	today := time.Now().UTC().Format("2006-01-02")
	if _, err := db.Exec(`UPDATE maps_daily_quota SET request_count = 300 WHERE quota_date = ?`, today); err != nil {
		t.Fatal(err)
	}
	_, err = svc2.CheckRoute(ctx, "u-m", "Av Paulista, 1000", "Aeroporto de Guarulhos")
	if !errors.Is(err, ErrDailyQuotaExceeded) {
		t.Fatalf("esperava ErrDailyQuotaExceeded no 301º request, veio %v", err)
	}

	// 5. Toolset leave_alert e check_route calculam saída e emitem ChatCard route_map
	ts := NewMapsCommuteToolset(svc2)
	checkParams, _ := json.Marshal(map[string]any{
		"origin":      "-23.55051,-46.63331",
		"destination": "-23.56142,-46.65589",
	})
	checkRes, err := ts.Execute(ctx, &domain.ToolExecutionContext{UserID: "u-m"}, "compute_route", checkParams)
	if err != nil || checkRes.Status != "COMPLETED" {
		t.Fatalf("compute_route falhou: res=%#v err=%v", checkRes, err)
	}
	if len(checkRes.Cards) != 1 || checkRes.Cards[0].Type != "route_map" || checkRes.Cards[0].Data["origin"] == "" {
		t.Fatalf("esperava ChatCard route_map em compute_route, veio %#v", checkRes.Cards)
	}

	eventAt := time.Date(2026, 12, 14, 15, 0, 0, 0, time.UTC).Format(time.RFC3339)
	params, _ := json.Marshal(map[string]any{
		"origin":      "-23.55051,-46.63331",
		"destination": "-23.56142,-46.65589",
		"event_start": eventAt,
	})
	res, err := ts.Execute(ctx, &domain.ToolExecutionContext{UserID: "u-m"}, "leave_alert", params)
	if err != nil || res.Status != "COMPLETED" {
		t.Fatalf("leave_alert falhou: res=%#v err=%v", res, err)
	}
	if len(res.Cards) != 1 || res.Cards[0].Type != "route_map" || res.Cards[0].Data["leave_at"] == "" {
		t.Fatalf("esperava ChatCard route_map com leave_at, veio %#v", res.Cards)
	}
}

func TestCommuteService_GooglePrimaryAndTomTomFallback(t *testing.T) {
	googleStatus := int32(http.StatusOK)
	var googleCalls, geocodeCalls, routeCalls int32
	var lastSearchQuery string
	tomTomSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.HasPrefix(r.URL.Path, "/search/2/search/") {
			atomic.AddInt32(&geocodeCalls, 1)
			lastSearchQuery = r.URL.RawQuery
			_, _ = w.Write([]byte(`{"results":[{"position":{"lat":-23.55,"lon":-46.63}}]}`))
			return
		}
		if strings.HasPrefix(r.URL.Path, "/routing/1/calculateRoute/") {
			atomic.AddInt32(&routeCalls, 1)
			_, _ = w.Write([]byte(`{"routes":[{"summary":{"travelTimeInSeconds":1800,"lengthInMeters":15200}}]}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer tomTomSrv.Close()

	googleSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&googleCalls, 1)
		if atomic.LoadInt32(&googleStatus) >= 400 {
			http.Error(w, "google down", int(atomic.LoadInt32(&googleStatus)))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"routes":[{"duration":"1650s","distanceMeters":14900}]}`))
	}))
	defer googleSrv.Close()

	db, err := database.Open(filepath.Join(t.TempDir(), "maps_prio.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	svc := NewCommuteService(db, nil, tomTomSrv.Client())
	svc.SetTomTomBaseURL(tomTomSrv.URL)
	svc.SetRoutesURL(googleSrv.URL)
	svc.SetServerKeys("google-server-key", "tomtom-server-key")
	svc.SetGoogleDailyLimit(2)

	// 1. Google Routes API é primário dentro do teto gratuito
	est1, err := svc.CheckRoute(context.Background(), "u-any", "Av Paulista, 1000", "Aeroporto de Congonhas")
	if err != nil {
		t.Fatalf("esperava sucesso no Google Routes, veio %v", err)
	}
	if est1.CacheSource != "routes_api" || est1.DurationSec != 1650 || est1.DistanceMeters != 14900 {
		t.Fatalf("estimativa Google inesperada: %#v", est1)
	}
	if atomic.LoadInt32(&googleCalls) != 1 || atomic.LoadInt32(&routeCalls) != 0 {
		t.Fatalf("esperava chamada só no Google, veio google=%d tomtom=%d", googleCalls, routeCalls)
	}

	// 2. Quando Google Routes retorna 500, cai no fallback TomTom automaticamente
	atomic.StoreInt32(&googleStatus, http.StatusInternalServerError)
	est2, err := svc.CheckRoute(context.Background(), "u-any", "Pinheiros", "-23.56,-46.65")
	if err != nil {
		t.Fatalf("esperava fallback TomTom funcionar, veio %v", err)
	}
	if est2.CacheSource != "tomtom_api" || est2.DurationSec != 1800 || est2.DistanceMeters != 15200 {
		t.Fatalf("estimativa fallback TomTom inesperada: %#v", est2)
	}
	if atomic.LoadInt32(&geocodeCalls) != 1 || atomic.LoadInt32(&routeCalls) != 1 {
		t.Fatalf("esperava 1 geocode e 1 route call no TomTom, veio geocode=%d route=%d", geocodeCalls, routeCalls)
	}

	// 3. Após atingir googleDailyLimit (2), 3º request vai direto para TomTom sem chamar Google
	atomic.StoreInt32(&googleStatus, http.StatusOK)
	googleBefore := atomic.LoadInt32(&googleCalls)
	est3, err := svc.CheckRoute(context.Background(), "u-any", "-23.51,-46.61", "-23.59,-46.68")
	if err != nil {
		t.Fatalf("esperava desvio de cota para TomTom funcionar, veio %v", err)
	}
	if est3.CacheSource != "tomtom_api" {
		t.Fatalf("esperava tomtom_api ao passar do limite grátis do Google, veio %s", est3.CacheSource)
	}
	if atomic.LoadInt32(&googleCalls) != googleBefore {
		t.Fatalf("não deveria chamar Google após ultrapassar googleDailyLimit")
	}

	// 4. Toolset resolve alias "daqui" via UserLocation e inclui coordenadas no card route_map
	ts := NewMapsCommuteToolset(svc)
	execCtx := &domain.ToolExecutionContext{
		UserID:       "u-any",
		UserLocation: &domain.GeoPoint{Lat: -2.5391, Lng: -44.2829},
	}
	params, _ := json.Marshal(map[string]any{
		"origin":      "daqui",
		"destination": "-2.5297,-44.3028",
	})
	res, err := ts.Execute(context.Background(), execCtx, "check_route", params)
	if err != nil || len(res.Cards) != 1 {
		t.Fatalf("check_route com alias 'daqui' falhou: res=%#v err=%v", res, err)
	}
	cardData := res.Cards[0].Data
	if cardData["origin_lat"] == nil || cardData["dest_lat"] == nil {
		t.Fatalf("esperava origin_lat/dest_lat no card route_map, veio %#v", cardData)
	}

	// 5. TomTom Search com origem GPS envia bias lat/lon e countrySet=BR ao buscar POI de destino
	_, err = svc.CheckRoute(context.Background(), "u-any", "-2.539100,-44.282900", "Shopping da Ilha")
	if err != nil {
		t.Fatalf("esperava sucesso na busca fuzzy TomTom com bias GPS, veio %v", err)
	}
	if !strings.Contains(lastSearchQuery, "countrySet=BR") || !strings.Contains(lastSearchQuery, "lat=-2.539100") || !strings.Contains(lastSearchQuery, "lon=-44.282900") {
		t.Fatalf("esperava countrySet=BR e bias lat/lon no search TomTom, veio %q", lastSearchQuery)
	}

	// 6. Cache L2 preserva origin/destination originais e coordenadas GPS
	l2Svc := NewCommuteService(db, nil, http.DefaultClient)
	l2Est, err := l2Svc.CheckRoute(context.Background(), "u-any", "-2.539100,-44.282900", "Shopping da Ilha")
	if err == nil && l2Est.CacheSource == "l2_sqlite" {
		if l2Est.Origin != "-2.539100,-44.282900" || l2Est.Destination != "Shopping da Ilha" || l2Est.OriginLat == 0 {
			t.Fatalf("L2 deveria preservar origem/destino e origin_lat, veio %#v", l2Est)
		}
	}
	lat, lng, ok := parseLatLngPair("-2.5391, -44.2829")
	if !ok || lat != -2.5391 || lng != -44.2829 {
		t.Fatalf("parseLatLngPair falhou: %v %v %v", lat, lng, ok)
	}
	gpsCard := buildRouteMapCard(&RouteEstimate{Origin: "-2.541446,-44.234892", Destination: "Shopping da Ilha", Summary: "22 min"}, "")
	if gpsCard.Title != "Sua localização → Shopping da Ilha" {
		t.Fatalf("esperava título amigável para origem GPS, veio %q", gpsCard.Title)
	}
}
