package maps

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

func buildGoogleWaypoint(raw string) map[string]any {
	trimmed := strings.TrimSpace(raw)
	if lat, lng, ok := parseLatLngPair(trimmed); ok {
		return map[string]any{
			"location": map[string]any{
				"latLng": map[string]any{
					"latitude":  lat,
					"longitude": lng,
				},
			},
		}
	}
	return map[string]any{"address": trimmed}
}

func (s *CommuteService) fetchRoutesV2(ctx context.Context, apiKey, origin, destination string) (int, int, float64, float64, float64, float64, error) {
	body, _ := json.Marshal(map[string]any{
		"origin":            buildGoogleWaypoint(origin),
		"destination":       buildGoogleWaypoint(destination),
		"travelMode":        "DRIVE",
		"routingPreference": "TRAFFIC_AWARE",
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.routesURL, bytes.NewReader(body))
	if err != nil {
		return 0, 0, 0, 0, 0, 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Goog-Api-Key", apiKey)
	req.Header.Set("X-Goog-FieldMask", "routes.duration,routes.distanceMeters,routes.legs.startLocation,routes.legs.endLocation")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return 0, 0, 0, 0, 0, 0, err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return 0, 0, 0, 0, 0, 0, fmt.Errorf("google maps routes v2 retornou HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	var parsed struct {
		Routes []struct {
			Duration       string `json:"duration"`
			DistanceMeters int    `json:"distanceMeters"`
			Legs           []struct {
				StartLocation struct {
					LatLng struct {
						Latitude  float64 `json:"latitude"`
						Longitude float64 `json:"longitude"`
					} `json:"latLng"`
				} `json:"startLocation"`
				EndLocation struct {
					LatLng struct {
						Latitude  float64 `json:"latitude"`
						Longitude float64 `json:"longitude"`
					} `json:"latLng"`
				} `json:"endLocation"`
			} `json:"legs"`
		} `json:"routes"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil || len(parsed.Routes) == 0 {
		return 0, 0, 0, 0, 0, 0, fmt.Errorf("nenhuma rota encontrada")
	}
	durStr := strings.TrimSuffix(strings.TrimSpace(parsed.Routes[0].Duration), "s")
	durSec, _ := strconv.Atoi(durStr)
	var oLat, oLng, dLat, dLng float64
	if len(parsed.Routes[0].Legs) > 0 {
		leg := parsed.Routes[0].Legs[0]
		oLat = leg.StartLocation.LatLng.Latitude
		oLng = leg.StartLocation.LatLng.Longitude
		dLat = leg.EndLocation.LatLng.Latitude
		dLng = leg.EndLocation.LatLng.Longitude
	}
	return durSec, parsed.Routes[0].DistanceMeters, oLat, oLng, dLat, dLng, nil
}

func (s *CommuteService) resolveTomTomCoords(ctx context.Context, apiKey, raw string, biasLat, biasLng float64) (float64, float64, error) {
	trimmed := strings.TrimSpace(raw)
	if lat, lng, ok := parseLatLngPair(trimmed); ok {
		return lat, lng, nil
	}
	endpoint := fmt.Sprintf("%s/search/2/search/%s.json?key=%s&limit=1&countrySet=BR&language=pt-BR",
		s.tomTomBaseURL, url.PathEscape(trimmed), url.QueryEscape(apiKey))
	if biasLat != 0 || biasLng != 0 {
		endpoint += fmt.Sprintf("&lat=%.6f&lon=%.6f", biasLat, biasLng)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return 0, 0, err
	}
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return 0, 0, err
	}
	defer resp.Body.Close()
	rawBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return 0, 0, fmt.Errorf("tomtom search retornou HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(rawBody)))
	}
	var parsed struct {
		Results []struct {
			Position struct {
				Lat float64 `json:"lat"`
				Lon float64 `json:"lon"`
			} `json:"position"`
		} `json:"results"`
	}
	if err := json.Unmarshal(rawBody, &parsed); err != nil || len(parsed.Results) == 0 {
		return 0, 0, fmt.Errorf("endereço não localizado no TomTom: %s", trimmed)
	}
	pos := parsed.Results[0].Position
	return pos.Lat, pos.Lon, nil
}

func (s *CommuteService) fetchTomTomRoute(ctx context.Context, apiKey, origin, destination string) (int, int, float64, float64, float64, float64, error) {
	oLat, oLng, err := s.resolveTomTomCoords(ctx, apiKey, origin, 0, 0)
	if err != nil {
		return 0, 0, 0, 0, 0, 0, err
	}
	dLat, dLng, err := s.resolveTomTomCoords(ctx, apiKey, destination, oLat, oLng)
	if err != nil {
		return 0, 0, 0, 0, 0, 0, err
	}
	origCoords := fmt.Sprintf("%f,%f", oLat, oLng)
	destCoords := fmt.Sprintf("%f,%f", dLat, dLng)
	endpoint := fmt.Sprintf("%s/routing/1/calculateRoute/%s:%s/json?key=%s&traffic=true",
		s.tomTomBaseURL, origCoords, destCoords, url.QueryEscape(apiKey))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return 0, 0, 0, 0, 0, 0, err
	}
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return 0, 0, 0, 0, 0, 0, err
	}
	defer resp.Body.Close()
	rawBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return 0, 0, 0, 0, 0, 0, fmt.Errorf("tomtom routing retornou HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(rawBody)))
	}
	var parsed struct {
		Routes []struct {
			Summary struct {
				TravelTimeInSeconds int `json:"travelTimeInSeconds"`
				LengthInMeters      int `json:"lengthInMeters"`
			} `json:"summary"`
		} `json:"routes"`
	}
	if err := json.Unmarshal(rawBody, &parsed); err != nil || len(parsed.Routes) == 0 {
		return 0, 0, 0, 0, 0, 0, fmt.Errorf("nenhuma rota encontrada no TomTom")
	}
	sum := parsed.Routes[0].Summary
	return sum.TravelTimeInSeconds, sum.LengthInMeters, oLat, oLng, dLat, dLng, nil
}
