package calendar

import (
	"testing"
	"time"
)

func TestComputeAvailabilityHint_RespectsBRTTimezone(t *testing.T) {
	brt := time.FixedZone("BRT", -3*3600)
	dayStart := time.Date(2026, 12, 26, 0, 0, 0, 0, brt)
	// Aula de inglês: 08:00–11:15 BRT (armazenado em UTC: 11:00–14:15 UTC)
	timed := []struct{ start, end time.Time }{
		{
			start: time.Date(2026, 12, 26, 11, 0, 0, 0, time.UTC),
			end:   time.Date(2026, 12, 26, 14, 15, 0, 0, time.UTC),
		},
	}
	got := computeAvailabilityHint(false, timed, dayStart)
	if got == "Livre das 09h às 11h" {
		t.Fatalf("bug de fuso horário não corrigido: retornou %q", got)
	}
	if got != "Livre a partir das 11h" {
		t.Fatalf("esperado 'Livre a partir das 11h', obteve %q", got)
	}
}
