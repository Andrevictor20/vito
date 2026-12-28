package textformat

import (
	"strings"
	"testing"
)

func TestFormatWhatsApp(t *testing.T) {
	in := strings.Join([]string{
		"## Resumo do dia",
		"Seu saldo está **ótimo** e __confirmado__, ~~antigo~~.",
		"* Item um",
		"- Item dois",
		"Veja [no site](https://vito.rasppi.cloud/app) ou `**nao_alterar**`.",
		"```",
		"**codigo_cru** - item",
		"```",
	}, "\n")

	got := FormatWhatsApp(in)
	wantParts := []string{
		"*Resumo do dia*",
		"*ótimo*",
		"*confirmado*",
		"~antigo~",
		"• Item um",
		"• Item dois",
		"no site (https://vito.rasppi.cloud/app)",
		"`**nao_alterar**`",
		"**codigo_cru** - item",
	}
	for _, want := range wantParts {
		if !strings.Contains(got, want) {
			t.Errorf("FormatWhatsApp() faltou %q\nsaída:\n%s", want, got)
		}
	}
	if strings.Contains(got, "~~antigo~~") {
		t.Errorf("FormatWhatsApp() não deveria manter ~~antigo~~:\n%s", got)
	}
}

func TestFormatTelegram(t *testing.T) {
	in := strings.Join([]string{
		"# Agenda",
		"Reunião **confirmada** e ~~cancelada~~.",
		"* Trazer notebook",
		"Link: [Abrir](https://vito.rasppi.cloud)",
		"Inline: `**keep**`",
	}, "\n")

	got := FormatTelegram(in)
	wantParts := []string{
		"*Agenda*",
		"*confirmada*",
		"cancelada.",
		"• Trazer notebook",
		"[Abrir](https://vito.rasppi.cloud)",
		"`**keep**`",
	}
	for _, want := range wantParts {
		if !strings.Contains(got, want) {
			t.Errorf("FormatTelegram() faltou %q\nsaída:\n%s", want, got)
		}
	}
	if strings.Contains(got, "**confirmada**") || strings.Contains(got, "~~") {
		t.Errorf("FormatTelegram() deixou marcação incompatível:\n%s", got)
	}
}
