package adkengine

import "testing"

func TestBrowserStepBudget_And_CircuitBreaker(t *testing.T) {
	if got := ResolveMaxADKSteps("qual meu saldo?"); got != DefaultMaxADKSteps {
		t.Fatalf("esperava %d passos para turno comum, obteve %d", DefaultMaxADKSteps, got)
	}
	if got := ResolveMaxADKSteps("abra a página https://example.com e filtre por preço"); got != MaxBrowserSteps {
		t.Fatalf("esperava %d passos para navegação interativa, obteve %d", MaxBrowserSteps, got)
	}

	cb := NewBrowserPageCircuitBreaker()
	if !cb.Allow("t1", "https://example.com") {
		t.Fatalf("deveria permitir na 1a tentativa")
	}
	if tripped := cb.RecordFailure("t1", "https://example.com"); tripped {
		t.Fatalf("não deveria abrir na 1a falha")
	}
	if tripped := cb.RecordFailure("t1", "https://example.com"); !tripped {
		t.Fatalf("deveria abrir na 2a falha consecutiva")
	}
	if cb.Allow("t1", "https://example.com") {
		t.Fatalf("deveria bloquear após 2 falhas consecutivas")
	}
	cb.RecordSuccess("t1", "https://example.com")
	if !cb.Allow("t1", "https://example.com") {
		t.Fatalf("deveria liberar após sucesso")
	}
}
