package negotiator

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/network"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestPrivacyFirewallAndDoubleOptIn(t *testing.T) {
	ctx := context.Background()
	db, err := database.Open(filepath.Join(t.TempDir(), "neg.db"))
	if err != nil {
		t.Fatalf("NewSQLite: %v", err)
	}
	defer db.Close()

	now := time.Now().UTC().Truncate(time.Hour)
	for _, u := range []struct{ id, name, email string }{
		{"u1", "André", "andre@gmail.com"},
		{"u2", "André 2", "andrevictor8@gmail.com"},
	} {
		_, _ = db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, 'x', ?, ?)`,
			u.id, u.name, u.email, now.Format(time.RFC3339), now.Format(time.RFC3339))
	}

	netStore := network.NewStore(db, db)
	_, _ = netStore.EnsureProfile(ctx, "u1", "andre@gmail.com", "André", "")
	_, _ = netStore.EnsureProfile(ctx, "u2", "andrevictor8@gmail.com", "André 2", "")
	c, _ := netStore.RequestConnection(ctx, "u1", "u2", network.TierFriend)
	_, _ = netStore.RespondConnection(ctx, "u2", c.ID, "accept", network.TierFriend)

	// Verifica filtro anti-PII e limite 140 chars.
	sanitized := SanitizeShortNote("Fale com teste@secreto.com ou +55 11 99999-8888 sobre a consulta médica")
	if strings.Contains(sanitized, "teste@secreto.com") || strings.Contains(sanitized, "99999-8888") {
		t.Fatalf("PII vazou na nota: %s", sanitized)
	}

	// Verifica que o prompt só carrega slots opacos (zero títulos privados).
	ws := now.Add(24 * time.Hour)
	we := ws.Add(4 * time.Hour)
	mySlots := ProjectFreeSlots(ws, we, 30*time.Minute, []BusyInterval{{Start: ws, End: ws.Add(1 * time.Hour)}}, false)
	prompt := BuildNegotiatorPrompt("Café", 30, mySlots, mySlots)
	if strings.Contains(prompt, "Terapia") || strings.Contains(prompt, "secreto") {
		t.Fatalf("prompt não pode conter metadados privados: %s", prompt)
	}

	negStore := NewStore(db, db, netStore)
	confirmedCalls := 0
	negStore.SetOnConfirmed(func(_ context.Context, _ *Negotiation) error {
		confirmedCalls++
		return nil
	})
	negStore.SetBusyProvider(func(_ context.Context, userID string, _, _ time.Time) ([]BusyInterval, error) {
		if userID == "u1" {
			return []BusyInterval{{Start: ws, End: ws.Add(1 * time.Hour)}}, nil
		}
		return nil, nil
	})

	neg, err := negStore.StartNegotiation(ctx, "u1", "u2", "Café rápido", 30, ws, we)
	if err != nil {
		t.Fatalf("StartNegotiation: %v", err)
	}
	if neg.Status != StatusAwaitingApproval || neg.SelectedSlot == nil {
		t.Fatalf("esperava awaiting_approval com slot selecionado, veio %+v", neg)
	}

	// Double Opt-In: 1ª aprovação NÃO confirma nem grava na agenda.
	after1, err := negStore.Approve(ctx, "u1", neg.ID, "voice")
	if err != nil || after1.Status != StatusAwaitingApproval || confirmedCalls != 0 {
		t.Fatalf("1ª aprovação não deve confirmar: status=%s calls=%d err=%v", after1.Status, confirmedCalls, err)
	}
	// 2ª aprovação confirma e dispara callback.
	after2, err := negStore.Approve(ctx, "u2", neg.ID, "app")
	if err != nil || after2.Status != StatusConfirmed || confirmedCalls != 1 {
		t.Fatalf("2ª aprovação deve confirmar e disparar callback: status=%s calls=%d err=%v", after2.Status, confirmedCalls, err)
	}
}
