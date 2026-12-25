package httpx

import (
	"errors"
	"testing"
	"time"
)

func TestCircuitBreaker_Transitions(t *testing.T) {
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)
	cb := NewCircuitBreaker(2, 30*time.Second)
	cb.now = func() time.Time { return now }

	if cb.State() != StateClosed {
		t.Fatalf("expected closed initially")
	}
	_ = cb.Execute(func() error { return errors.New("boom 1") })
	if cb.State() != StateClosed {
		t.Fatalf("expected closed after 1 failure")
	}
	_ = cb.Execute(func() error { return errors.New("boom 2") })
	if cb.State() != StateOpen {
		t.Fatalf("expected open after 2 failures")
	}
	if err := cb.Allow(); !errors.Is(err, ErrCircuitOpen) {
		t.Fatalf("expected ErrCircuitOpen, got %v", err)
	}

	now = now.Add(31 * time.Second)
	if cb.State() != StateHalfOpen {
		t.Fatalf("expected half-open after cooldown")
	}
	if err := cb.Execute(func() error { return nil }); err != nil {
		t.Fatalf("expected probe success, got %v", err)
	}
	if cb.State() != StateClosed {
		t.Fatalf("expected closed after probe success")
	}
}
