package utilities

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	defaultGeocodingURL = "https://geocoding-api.open-meteo.com/v1/search"
	defaultForecastURL  = "https://api.open-meteo.com/v1/forecast"
	weatherCacheTTL     = 30 * time.Minute
)

// WeatherForecast representa a previsão estruturada para uma localidade.
type WeatherForecast struct {
	Location  string         `json:"location"`
	Country   string         `json:"country,omitempty"`
	TempC     float64        `json:"temp_c"`
	WindKmh   float64        `json:"wind_kmh"`
	Condition string         `json:"condition"`
	Daily     []DailyWeather `json:"daily"`
	FetchedAt time.Time      `json:"fetched_at"`
}

// DailyWeather resume a previsão de um dia.
type DailyWeather struct {
	Date      string  `json:"date"`
	MinC      float64 `json:"min_c"`
	MaxC      float64 `json:"max_c"`
	RainProb  int     `json:"rain_prob_pct"`
	Condition string  `json:"condition"`
}

type cachedWeather struct {
	data      *WeatherForecast
	expiresAt time.Time
}

// WeatherService consulta Open-Meteo (sem API key) com cache em memória de 30 minutos.
type WeatherService struct {
	httpClient   *http.Client
	geocodingURL string
	forecastURL  string
	cache        sync.Map
}

// NewWeatherService cria o cliente de clima Open-Meteo.
func NewWeatherService(httpClient *http.Client) *WeatherService {
	if httpClient == nil {
		httpClient = httpx.ClientWithTimeout(10 * time.Second)
	}
	return &WeatherService{
		httpClient:   httpClient,
		geocodingURL: defaultGeocodingURL,
		forecastURL:  defaultForecastURL,
	}
}

// GetForecast obtém clima atual e previsão para 1..7 dias.
func (s *WeatherService) GetForecast(ctx context.Context, location string, days int) (*WeatherForecast, error) {
	loc := strings.TrimSpace(location)
	if loc == "" {
		return nil, fmt.Errorf("localidade é obrigatória")
	}
	if days <= 0 {
		days = 3
	}
	if days > 7 {
		days = 7
	}

	cacheKey := strings.ToLower(loc) + ":" + strconv.Itoa(days)
	if raw, ok := s.cache.Load(cacheKey); ok {
		cw := raw.(*cachedWeather)
		if time.Now().Before(cw.expiresAt) {
			return cw.data, nil
		}
		s.cache.Delete(cacheKey)
	}

	geoParams := url.Values{}
	geoParams.Set("name", loc)
	geoParams.Set("count", "1")
	geoParams.Set("language", "pt")
	geoParams.Set("format", "json")

	reqGeo, err := http.NewRequestWithContext(ctx, http.MethodGet, s.geocodingURL+"?"+geoParams.Encode(), nil)
	if err != nil {
		return nil, err
	}
	respGeo, err := s.httpClient.Do(reqGeo)
	if err != nil {
		return nil, fmt.Errorf("falha ao localizar cidade %q: %w", loc, err)
	}
	defer respGeo.Body.Close()

	var geoRes struct {
		Results []struct {
			Name      string  `json:"name"`
			Country   string  `json:"country"`
			Latitude  float64 `json:"latitude"`
			Longitude float64 `json:"longitude"`
		} `json:"results"`
	}
	if err := json.NewDecoder(respGeo.Body).Decode(&geoRes); err != nil {
		return nil, err
	}
	if len(geoRes.Results) == 0 {
		return nil, fmt.Errorf("localidade %q não encontrada", loc)
	}
	place := geoRes.Results[0]

	fcParams := url.Values{}
	fcParams.Set("latitude", fmt.Sprintf("%.4f", place.Latitude))
	fcParams.Set("longitude", fmt.Sprintf("%.4f", place.Longitude))
	fcParams.Set("current", "temperature_2m,weather_code,wind_speed_10m")
	fcParams.Set("daily", "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max")
	fcParams.Set("forecast_days", strconv.Itoa(days))
	fcParams.Set("timezone", "auto")

	reqFc, err := http.NewRequestWithContext(ctx, http.MethodGet, s.forecastURL+"?"+fcParams.Encode(), nil)
	if err != nil {
		return nil, err
	}
	respFc, err := s.httpClient.Do(reqFc)
	if err != nil {
		return nil, fmt.Errorf("falha ao consultar previsão Open-Meteo: %w", err)
	}
	defer respFc.Body.Close()

	var fcRes struct {
		Current struct {
			TempC     float64 `json:"temperature_2m"`
			Code      int     `json:"weather_code"`
			WindSpeed float64 `json:"wind_speed_10m"`
		} `json:"current"`
		Daily struct {
			Time     []string  `json:"time"`
			Code     []int     `json:"weather_code"`
			Max      []float64 `json:"temperature_2m_max"`
			Min      []float64 `json:"temperature_2m_min"`
			RainProb []int     `json:"precipitation_probability_max"`
		} `json:"daily"`
	}
	if err := json.NewDecoder(respFc.Body).Decode(&fcRes); err != nil {
		return nil, err
	}

	out := &WeatherForecast{
		Location:  place.Name,
		Country:   place.Country,
		TempC:     fcRes.Current.TempC,
		WindKmh:   fcRes.Current.WindSpeed,
		Condition: wmoCodeDescription(fcRes.Current.Code),
		FetchedAt: time.Now(),
	}
	for i := range fcRes.Daily.Time {
		d := DailyWeather{Date: fcRes.Daily.Time[i]}
		if i < len(fcRes.Daily.Min) {
			d.MinC = fcRes.Daily.Min[i]
		}
		if i < len(fcRes.Daily.Max) {
			d.MaxC = fcRes.Daily.Max[i]
		}
		if i < len(fcRes.Daily.RainProb) {
			d.RainProb = fcRes.Daily.RainProb[i]
		}
		if i < len(fcRes.Daily.Code) {
			d.Condition = wmoCodeDescription(fcRes.Daily.Code[i])
		}
		out.Daily = append(out.Daily, d)
	}

	s.cache.Store(cacheKey, &cachedWeather{data: out, expiresAt: time.Now().Add(weatherCacheTTL)})
	return out, nil
}

func wmoCodeDescription(code int) string {
	switch {
	case code == 0:
		return "Céu limpo"
	case code <= 3:
		return "Parcialmente nublado"
	case code == 45 || code == 48:
		return "Neblina"
	case code >= 51 && code <= 67:
		return "Chuva"
	case code >= 71 && code <= 77:
		return "Neve"
	case code >= 80 && code <= 82:
		return "Pancadas de chuva"
	case code >= 95:
		return "Tempestade"
	default:
		return "Tempo variável"
	}
}
