package finance

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestFormatBRL(t *testing.T) {
	cases := []struct {
		in   float64
		want string
	}{
		{52.59, "R$ 52,59"},
		{2696.90, "R$ 2.696,90"},
		{1750.23, "R$ 1.750,23"},
		{0, "R$ 0,00"},
		{-120.5, "-R$ 120,50"},
	}
	for _, tc := range cases {
		if got := formatBRL(tc.in); got != tc.want {
			t.Errorf("formatBRL(%v) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestFormatAccountDisplayDeduplicatesAndStripsSuffixes(t *testing.T) {
	inter := domain.FinanceAccount{
		ID:              "04272488-6990-4ddc-9fc4-04805d43921b",
		Name:            "BANCO INTER",
		InstitutionName: "BANCO INTER",
		AccountType:     domain.AccountTypeBank,
	}
	if got := formatAccountDisplay(inter); got != "**Banco Inter** (Conta)" {
		t.Fatalf("got %q", got)
	}

	nu := domain.FinanceAccount{
		ID:              "b6f7440b-86b0-4fad-a899-fdf866aef7cc",
		Name:            "Nu Pagamentos S.A. - Instituição de Pagamento (Conta Pré-paga)",
		InstitutionName: "Nu Pagamentos S.A. - Instituição de Pagamento",
		AccountType:     domain.AccountTypeBank,
	}
	if got := formatAccountDisplay(nu); got != "**Nu Pagamentos (Conta Pré-paga)**" {
		t.Fatalf("got %q", got)
	}

	gold := domain.FinanceAccount{
		ID:              "302d0385-fdd6-4a14-8874-faac99537cea",
		Name:            "GOLD",
		InstitutionName: "GOLD",
		AccountType:     domain.AccountTypeCredit,
	}
	if got := formatAccountDisplay(gold); got != "**Gold** (Cartão de crédito)" {
		t.Fatalf("got %q", got)
	}
}
