package brparse

import (
	"regexp"
	"strings"
)

// TrackingCode representa um código de rastreamento postal/transportadora detectado no texto.
type TrackingCode struct {
	Code    string `json:"code"`
	Carrier string `json:"carrier"`
}

// FlightRef representa um localizador aéreo (PNR) encontrado em contexto de viagem.
type FlightRef struct {
	Locator string `json:"locator"`
	Airline string `json:"airline,omitempty"`
}

var (
	reCorreiosS10 = regexp.MustCompile(`\b[A-Z]{2}\d{9}[A-Z]{2}\b`)
	reShopeeBR    = regexp.MustCompile(`\bBR\d{12,13}[A-Z0-9]?\b`)
	reFlightPNR   = regexp.MustCompile(`\b[A-Z0-9]{6}\b`)
	flightCues    = []string{"voo", "localizador", "check-in", "checkin", "reserva", "bilhete", "embarque", "latam", "gol", "azul"}
)

// ParseTrackingCodes detecta códigos de rastreio Correios S10 e transportadoras brasileiras.
func ParseTrackingCodes(text string) []TrackingCode {
	if strings.TrimSpace(text) == "" {
		return nil
	}
	upper := strings.ToUpper(text)
	seen := make(map[string]bool)
	var out []TrackingCode

	for _, code := range reCorreiosS10.FindAllString(upper, -1) {
		if !seen[code] {
			seen[code] = true
			out = append(out, TrackingCode{Code: code, Carrier: "Correios"})
		}
	}
	for _, code := range reShopeeBR.FindAllString(upper, -1) {
		if !seen[code] {
			seen[code] = true
			out = append(out, TrackingCode{Code: code, Carrier: "Transportadora BR"})
		}
	}
	return out
}

// ParseFlightRefs detecta localizadores aéreos (PNR de 6 caracteres) quando há contexto de voo.
func ParseFlightRefs(text string) []FlightRef {
	if strings.TrimSpace(text) == "" {
		return nil
	}
	lower := strings.ToLower(text)
	hasFlightCue := false
	airline := ""
	for _, cue := range flightCues {
		if strings.Contains(lower, cue) {
			hasFlightCue = true
			if cue == "latam" || cue == "gol" || cue == "azul" {
				airline = strings.ToUpper(cue)
			}
		}
	}
	if !hasFlightCue {
		return nil
	}

	upper := strings.ToUpper(text)
	seen := make(map[string]bool)
	var out []FlightRef
	for _, tok := range reFlightPNR.FindAllString(upper, -1) {
		if !hasLetterAndDigit(tok) || seen[tok] {
			continue
		}
		seen[tok] = true
		out = append(out, FlightRef{Locator: tok, Airline: airline})
	}
	return out
}

func hasLetterAndDigit(s string) bool {
	hasL, hasD := false, false
	for _, r := range s {
		if r >= 'A' && r <= 'Z' {
			hasL = true
		} else if r >= '0' && r <= '9' {
			hasD = true
		}
	}
	return hasL && hasD
}
