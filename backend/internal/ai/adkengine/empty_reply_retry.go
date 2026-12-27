package adkengine

import (
	"context"
	"errors"
	"strings"
	"time"
)

// DefaultTTFTFailoverTimeout define o limite máximo de espera pelo primeiro token
// antes de acionar failover para um provedor reserva saudável.
const DefaultTTFTFailoverTimeout = 4500 * time.Millisecond

// ShouldRetryEmptyOrTransient indica se a chamada ao modelo deve ser repetida
// por resposta vazia ou erro transitório de rede/provedor.
func ShouldRetryEmptyOrTransient(reply string, err error) bool {
	if err == nil {
		return strings.TrimSpace(reply) == ""
	}
	if errors.Is(err, context.Canceled) {
		return false
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return true
	}

	msg := strings.ToLower(err.Error())
	transientMarkers := []string{
		"timeout",
		"timed out",
		"deadline exceeded",
		"429",
		"rate limit",
		"overloaded",
		"502",
		"503",
		"504",
		"bad gateway",
		"service unavailable",
		"gateway timeout",
		"unavailable",
		"resource exhausted",
		"connection reset",
		"temporary",
		"eof",
	}
	for _, marker := range transientMarkers {
		if strings.Contains(msg, marker) {
			return true
		}
	}
	return false
}

// PickHealthyProvider seleciona um provedor reserva saudável quando o primário
// ultrapassa DefaultTTFTFailoverTimeout ou está vazio.
// Retorna (providerEscolhido, houveFailover).
func PickHealthyProvider(primary string, backups []string, primaryElapsed time.Duration) (string, bool) {
	primary = strings.TrimSpace(primary)
	if primary != "" && primaryElapsed < DefaultTTFTFailoverTimeout {
		return primary, false
	}
	for _, candidate := range backups {
		c := strings.TrimSpace(candidate)
		if c == "" || c == primary {
			continue
		}
		return c, true
	}
	return primary, false
}
