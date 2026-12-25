package utilities

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	defaultFrankfurterURL = "https://api.frankfurter.app/latest"
	exchangeCacheTTL      = 1 * time.Hour
)

type cachedRate struct {
	rate      float64
	date      string
	expiresAt time.Time
}

// ExchangeService converte unidades físicas/digitais, fusos horários e moedas (cache 1h).
type ExchangeService struct {
	httpClient     *http.Client
	frankfurterURL string
	cache          sync.Map
}

// NewExchangeService cria o conversor determinístico.
func NewExchangeService(httpClient *http.Client) *ExchangeService {
	if httpClient == nil {
		httpClient = httpx.ClientWithTimeout(10 * time.Second)
	}
	return &ExchangeService{
		httpClient:     httpClient,
		frankfurterURL: defaultFrankfurterURL,
	}
}

// ConvertUnits converte unidades físicas/digitais ou fusos horários.
func ConvertUnits(value float64, fromUnit, toUnit, datetimeStr string) (string, error) {
	from := strings.TrimSpace(fromUnit)
	to := strings.TrimSpace(toUnit)
	if from == "" || to == "" {
		return "", fmt.Errorf("from_unit e to_unit são obrigatórios")
	}

	if res, ok := tryConvertTimezone(from, to, datetimeStr); ok {
		return res, nil
	}

	fLow := strings.ToLower(from)
	tLow := strings.ToLower(to)
	if res, ok := convertTemperature(value, fLow, tLow); ok {
		return res, nil
	}

	if catF, factorF, okF := lookupLinearUnit(fLow); okF {
		if catT, factorT, okT := lookupLinearUnit(tLow); okT && catF == catT {
			converted := value * factorF / factorT
			return fmt.Sprintf("%s %s = %s %s", formatCalcResult(value), from, formatCalcResult(converted), to), nil
		}
	}

	return "", fmt.Errorf("conversão não suportada de %q para %q", from, to)
}

func convertTemperature(v float64, from, to string) (string, bool) {
	norm := func(u string) string {
		switch u {
		case "c", "°c", "celsius":
			return "C"
		case "f", "°f", "fahrenheit":
			return "F"
		case "k", "kelvin":
			return "K"
		default:
			return ""
		}
	}
	nf, nt := norm(from), norm(to)
	if nf == "" || nt == "" {
		return "", false
	}
	var c float64
	switch nf {
	case "C":
		c = v
	case "F":
		c = (v - 32) * 5 / 9
	case "K":
		c = v - 273.15
	}
	var out float64
	switch nt {
	case "C":
		out = c
	case "F":
		out = (c * 9 / 5) + 32
	case "K":
		out = c + 273.15
	}
	return fmt.Sprintf("%s %s = %s %s", formatCalcResult(v), nf, formatCalcResult(out), nt), true
}

func lookupLinearUnit(u string) (category string, toBase float64, ok bool) {
	switch u {
	case "m", "metro", "metros":
		return "length", 1, true
	case "km":
		return "length", 1000, true
	case "cm":
		return "length", 0.01, true
	case "mm":
		return "length", 0.001, true
	case "mi", "milha", "milhas":
		return "length", 1609.344, true
	case "ft", "pé", "pes":
		return "length", 0.3048, true
	case "in", "pol", "polegada", "polegadas":
		return "length", 0.0254, true
	case "kg":
		return "mass", 1000, true
	case "g":
		return "mass", 1, true
	case "lb", "libra", "libras":
		return "mass", 453.59237, true
	case "oz":
		return "mass", 28.349523125, true
	case "l", "litro", "litros":
		return "volume", 1, true
	case "ml":
		return "volume", 0.001, true
	case "gal", "galao", "galão":
		return "volume", 3.785411784, true
	case "b", "byte", "bytes":
		return "data", 1, true
	case "kb":
		return "data", 1024, true
	case "mb":
		return "data", 1024 * 1024, true
	case "gb":
		return "data", 1024 * 1024 * 1024, true
	case "tb":
		return "data", 1024 * 1024 * 1024 * 1024, true
	default:
		return "", 0, false
	}
}

func tryConvertTimezone(from, to, datetimeStr string) (string, bool) {
	locFrom := resolveLocation(from)
	locTo := resolveLocation(to)
	if locFrom == nil || locTo == nil {
		return "", false
	}
	baseTime := time.Now().In(locFrom)
	if dt := strings.TrimSpace(datetimeStr); dt != "" {
		for _, layout := range []string{time.RFC3339, "2006-01-02 15:04", "2006-01-02T15:04", "15:04"} {
			if parsed, err := time.ParseInLocation(layout, dt, locFrom); err == nil {
				if layout == "15:04" {
					now := time.Now().In(locFrom)
					parsed = time.Date(now.Year(), now.Month(), now.Day(), parsed.Hour(), parsed.Minute(), 0, 0, locFrom)
				}
				baseTime = parsed
				break
			}
		}
	}
	target := baseTime.In(locTo)
	return fmt.Sprintf("%s (%s) = %s (%s)", baseTime.Format("2006-01-02 15:04"), locFrom.String(), target.Format("2006-01-02 15:04"), locTo.String()), true
}

func resolveLocation(raw string) *time.Location {
	aliases := map[string]string{
		"brt":       "America/Sao_Paulo",
		"sp":        "America/Sao_Paulo",
		"sao_paulo": "America/Sao_Paulo",
		"lisboa":    "Europe/Lisbon",
		"londres":   "Europe/London",
		"ny":        "America/New_York",
		"est":       "America/New_York",
		"pst":       "America/Los_Angeles",
		"utc":       "UTC",
		"gmt":       "UTC",
		"tokyo":     "Asia/Tokyo",
	}
	key := strings.ToLower(strings.TrimSpace(raw))
	if mapped, ok := aliases[key]; ok {
		raw = mapped
	}
	if !strings.Contains(raw, "/") && !strings.EqualFold(raw, "UTC") {
		return nil
	}
	loc, err := time.LoadLocation(raw)
	if err != nil {
		return nil
	}
	return loc
}

// ConvertCurrency consulta cotação real com cache em memória de 1h.
func (s *ExchangeService) ConvertCurrency(ctx context.Context, amount float64, fromCurrency, toCurrency string) (converted float64, rate float64, date string, err error) {
	from := strings.ToUpper(strings.TrimSpace(fromCurrency))
	to := strings.ToUpper(strings.TrimSpace(toCurrency))
	if from == "" || to == "" {
		return 0, 0, "", fmt.Errorf("moedas de origem e destino são obrigatórias")
	}
	if amount == 0 {
		amount = 1
	}
	if from == to {
		return amount, 1, time.Now().Format("2006-01-02"), nil
	}

	cacheKey := from + "->" + to
	if raw, ok := s.cache.Load(cacheKey); ok {
		cr := raw.(*cachedRate)
		if time.Now().Before(cr.expiresAt) {
			return amount * cr.rate, cr.rate, cr.date, nil
		}
		s.cache.Delete(cacheKey)
	}

	params := url.Values{}
	params.Set("from", from)
	params.Set("to", to)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.frankfurterURL+"?"+params.Encode(), nil)
	if err != nil {
		return 0, 0, "", err
	}
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return 0, 0, "", fmt.Errorf("falha ao consultar câmbio: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return 0, 0, "", fmt.Errorf("serviço de câmbio retornou status %d", resp.StatusCode)
	}

	var payload struct {
		Date  string             `json:"date"`
		Rates map[string]float64 `json:"rates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return 0, 0, "", err
	}
	r, ok := payload.Rates[to]
	if !ok || r <= 0 {
		return 0, 0, "", fmt.Errorf("cotação indisponível para %s -> %s", from, to)
	}

	s.cache.Store(cacheKey, &cachedRate{rate: r, date: payload.Date, expiresAt: time.Now().Add(exchangeCacheTTL)})
	return amount * r, r, payload.Date, nil
}
