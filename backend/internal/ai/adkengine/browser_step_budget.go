package adkengine

import (
	"strings"
	"sync"
)

const (
	// MaxBrowserSteps estende o teto padrão (12 -> 18) apenas para turnos de navegação interativa.
	MaxBrowserSteps = 18
	// MaxConsecutiveBrowserPageFailures abre o disjuntor após 2 falhas seguidas na mesma página.
	MaxConsecutiveBrowserPageFailures = 2
)

// ResolveMaxADKSteps mantém DefaultMaxADKSteps (12) para turnos comuns e libera MaxBrowserSteps (18)
// quando a solicitação requer navegação interativa em páginas web.
func ResolveMaxADKSteps(userText string) int {
	lower := strings.ToLower(strings.TrimSpace(userText))
	if lower == "" {
		return DefaultMaxADKSteps
	}
	if containsAnyCue(lower, "http://", "https://", "abrir site", "navegar", "clicar", "preencher", "formulário", "formulario", "página", "pagina", "browser") {
		return MaxBrowserSteps
	}
	return DefaultMaxADKSteps
}

// BrowserPageCircuitBreaker interrompe retentativas após 2 falhas consecutivas na mesma página.
type BrowserPageCircuitBreaker struct {
	mu       sync.Mutex
	failures map[string]int
}

// NewBrowserPageCircuitBreaker cria um circuit breaker para sessões de browser por turno/URL.
func NewBrowserPageCircuitBreaker() *BrowserPageCircuitBreaker {
	return &BrowserPageCircuitBreaker{failures: make(map[string]int)}
}

// Allow informa se a página ainda pode ser tentada neste turno.
func (cb *BrowserPageCircuitBreaker) Allow(turnID, pageURL string) bool {
	if cb == nil {
		return true
	}
	key := cbKey(turnID, pageURL)
	cb.mu.Lock()
	defer cb.mu.Unlock()
	return cb.failures[key] < MaxConsecutiveBrowserPageFailures
}

// RecordSuccess zera a contagem consecutiva de falhas na página.
func (cb *BrowserPageCircuitBreaker) RecordSuccess(turnID, pageURL string) {
	if cb == nil {
		return
	}
	key := cbKey(turnID, pageURL)
	cb.mu.Lock()
	delete(cb.failures, key)
	cb.mu.Unlock()
}

// RecordFailure incrementa as falhas consecutivas e informa se o circuit breaker abriu.
func (cb *BrowserPageCircuitBreaker) RecordFailure(turnID, pageURL string) (tripped bool) {
	if cb == nil {
		return false
	}
	key := cbKey(turnID, pageURL)
	cb.mu.Lock()
	defer cb.mu.Unlock()
	cb.failures[key]++
	return cb.failures[key] >= MaxConsecutiveBrowserPageFailures
}

func cbKey(turnID, pageURL string) string {
	return strings.TrimSpace(turnID) + "::" + strings.ToLower(strings.TrimSpace(pageURL))
}
