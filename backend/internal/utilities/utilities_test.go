package utilities

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestCalculator_DeterministicAST(t *testing.T) {
	cases := []struct {
		expr string
		want string
	}{
		{"(1250 * 0.15) + 80", "267.5"},
		{"2 ^ 10", "1024"},
		{"20% * 500", "100"},
		{"round(juros_compostos(1000, 0.01, 12))", "1127"},
		{"round(parcela(1200, 0, 12))", "100"},
		{"dias_entre(2026-12-13, 2026-12-31)", "18"},
	}
	for _, tc := range cases {
		_, got, err := EvaluateExpression(tc.expr)
		if err != nil {
			t.Fatalf("EvaluateExpression(%q) falhou: %v", tc.expr, err)
		}
		if got != tc.want {
			t.Fatalf("EvaluateExpression(%q) = %q, want %q", tc.expr, got, tc.want)
		}
	}

	if _, _, err := EvaluateExpression("10 / 0"); err == nil {
		t.Fatalf("divisão por zero deveria retornar erro")
	}
}

func TestConvertUnits_And_Timezones(t *testing.T) {
	temp, err := ConvertUnits(100, "C", "F", "")
	if err != nil || !strings.Contains(temp, "212") {
		t.Fatalf("conversão C->F inesperada: %q err=%v", temp, err)
	}
	dist, err := ConvertUnits(5, "km", "m", "")
	if err != nil || !strings.Contains(dist, "5000") {
		t.Fatalf("conversão km->m inesperada: %q err=%v", dist, err)
	}
	tz, err := ConvertUnits(0, "America/Sao_Paulo", "UTC", "2026-12-13 12:00")
	if err != nil || !strings.Contains(tz, "15:00") {
		t.Fatalf("conversão de fuso inesperada: %q err=%v", tz, err)
	}
}

func TestWeatherAndExchange_Cache(t *testing.T) {
	var geoHits, fcHits, fxHits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/geo":
			geoHits.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"results": []map[string]any{{"name": "Curitiba", "country": "Brasil", "latitude": -25.43, "longitude": -49.27}},
			})
		case "/forecast":
			fcHits.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"current": map[string]any{"temperature_2m": 21.5, "weather_code": 1, "wind_speed_10m": 12.0},
				"daily": map[string]any{
					"time":                          []string{"2026-12-13"},
					"weather_code":                  []int{1},
					"temperature_2m_max":            []float64{25},
					"temperature_2m_min":            []float64{15},
					"precipitation_probability_max": []int{10},
				},
			})
		case "/fx":
			fxHits.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"date":  "2026-12-13",
				"rates": map[string]float64{"BRL": 5.5},
			})
		}
	}))
	defer srv.Close()

	wSvc := NewWeatherService(srv.Client())
	wSvc.geocodingURL = srv.URL + "/geo"
	wSvc.forecastURL = srv.URL + "/forecast"

	if _, err := wSvc.GetForecast(context.Background(), "Curitiba", 1); err != nil {
		t.Fatal(err)
	}
	if _, err := wSvc.GetForecast(context.Background(), "Curitiba", 1); err != nil {
		t.Fatal(err)
	}
	if geoHits.Load() != 1 || fcHits.Load() != 1 {
		t.Fatalf("esperava cache de clima de 30m ativo (geo=%d fc=%d)", geoHits.Load(), fcHits.Load())
	}

	exSvc := NewExchangeService(srv.Client())
	exSvc.frankfurterURL = srv.URL + "/fx"
	val1, _, _, err := exSvc.ConvertCurrency(context.Background(), 10, "USD", "BRL")
	if err != nil || val1 != 55 {
		t.Fatalf("câmbio inesperado: val=%.2f err=%v", val1, err)
	}
	val2, _, _, err := exSvc.ConvertCurrency(context.Background(), 20, "USD", "BRL")
	if err != nil || val2 != 110 || fxHits.Load() != 1 {
		t.Fatalf("esperava cache de câmbio 1h ativo: val2=%.2f hits=%d err=%v", val2, fxHits.Load(), err)
	}
}

type stubReminderRepo struct{ last *domain.Todo }

func (s *stubReminderRepo) CreateTodo(userID, title, priority string, dueDate *time.Time) (*domain.Todo, error) {
	s.last = &domain.Todo{ID: "todo_1", UserID: userID, Title: title, Priority: priority, DueDate: dueDate}
	return s.last, nil
}

type stubImageResolver struct{ ok bool }

func (s stubImageResolver) ResolveImageBYOKKey(ctx context.Context, userID string) (string, string, bool) {
	if !s.ok {
		return "", "", false
	}
	return "openai", "sk-test", true
}

func TestQuickReminder_And_ImageBYOKRateLimit(t *testing.T) {
	imgSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"data": []map[string]string{{"url": "https://cdn.example.com/img.png"}},
		})
	}))
	defer imgSrv.Close()

	rem := &stubReminderRepo{}
	genNoKey := NewImageGenerator(stubImageResolver{ok: false}, imgSrv.Client())
	tsNoKey := NewDailyUtilitiesToolset(nil, nil, rem, genNoKey)

	// 1. Lembrete rápido
	resRem, err := tsNoKey.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "quick_reminder", json.RawMessage(`{"message":"Desligar forno","trigger_in_minutes":15}`))
	if err != nil || rem.last == nil || !strings.Contains(resRem.SummaryForLLM, "Desligar forno") {
		t.Fatalf("quick_reminder falhou: err=%v res=%+v", err, resRem)
	}

	// 2. Imagem sem chave BYOK falha graciosamente
	resNoKey, err := tsNoKey.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "generate_image", json.RawMessage(`{"prompt":"gato espacial"}`))
	if err != nil || !strings.Contains(resNoKey.SummaryForLLM, "BYOK") {
		t.Fatalf("esperava mensagem limpa sem erro fatal quando sem chave BYOK: err=%v res=%+v", err, resNoKey)
	}

	// 3. Imagem com BYOK respeita limite de 5/hora
	genWithKey := NewImageGenerator(stubImageResolver{ok: true}, imgSrv.Client())
	genWithKey.openAIURL = imgSrv.URL
	tsKey := NewDailyUtilitiesToolset(nil, nil, rem, genWithKey)
	for i := 0; i < 5; i++ {
		res, err := tsKey.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "generate_image", json.RawMessage(`{"prompt":"paisagem"}`))
		if err != nil || len(res.Cards) != 1 || res.Cards[0].Type != "image" {
			t.Fatalf("geração %d falhou: err=%v res=%+v", i, err, res)
		}
	}
	resLimit, err := tsKey.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "generate_image", json.RawMessage(`{"prompt":"paisagem"}`))
	if err != nil || !strings.Contains(resLimit.SummaryForLLM, "Limite") {
		t.Fatalf("esperava bloqueio de rate limit na 6a imagem: err=%v res=%+v", err, resLimit)
	}
}
