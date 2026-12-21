package whatsapp

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestNormalizeWhatsAppTriggerAlias(t *testing.T) {
	cases := []struct {
		raw     string
		want    string
		wantErr bool
	}{
		{"", "vito", false},
		{"@assistente", "assistente", false},
		{"/V", "v", false},
		{"!meu_bot-1", "meu_bot-1", false},
		{"  @OQueEuQuiser  ", "oqueeuquiser", false},
		{"com espaço", "", true},
		{"muito_grande_demais_mesmo_acima_de_24_chars", "", true},
		{"@@@", "vito", false},
	}
	for _, tc := range cases {
		got, err := domain.NormalizeWhatsAppTriggerAlias(tc.raw)
		if (err != nil) != tc.wantErr {
			t.Errorf("Normalize(%q) err=%v wantErr=%v", tc.raw, err, tc.wantErr)
			continue
		}
		if got != tc.want {
			t.Errorf("Normalize(%q) = %q, want %q", tc.raw, got, tc.want)
		}
	}
}

func TestHasVitoCallWithAlias(t *testing.T) {
	cases := []struct {
		text      string
		alias     string
		wantCall  bool
		wantClean string
	}{
		{"@assistente qual minha agenda?", "assistente", true, "qual minha agenda?"},
		{"/v resume isso", "v", true, "resume isso"},
		{"!bob: cria uma tarefa", "bob", true, "cria uma tarefa"},
		// @vito continua funcionando como fallback quando há alias customizado
		{"@vito qual minha agenda?", "assistente", true, "qual minha agenda?"},
		{"oi tudo bem", "assistente", false, "oi tudo bem"},
		{"@outro qual minha agenda?", "assistente", false, "@outro qual minha agenda?"},
		{"@vito oi", "", true, "oi"},
	}
	for _, tc := range cases {
		gotCall, gotClean := hasVitoCallWithAlias(tc.text, tc.alias)
		if gotCall != tc.wantCall || gotClean != tc.wantClean {
			t.Errorf("hasVitoCallWithAlias(%q, %q) = (%v, %q), want (%v, %q)",
				tc.text, tc.alias, gotCall, gotClean, tc.wantCall, tc.wantClean)
		}
	}
}
