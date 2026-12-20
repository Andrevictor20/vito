package domain

import "testing"

func TestSanitizeUserFacingText(t *testing.T) {
	raw := "Contas conectadas:\n- BANCO INTER (BANCO INTER, BANK, id=04272488-6990-4ddc-9fc4-04805d43921b): R$ 1148.30\n- Reunião [ID: evt-123-abc]"
	got := SanitizeUserFacingText(raw)
	want := "Contas conectadas:\n- BANCO INTER (BANCO INTER): R$ 1148.30\n- Reunião"
	if got != want {
		t.Fatalf("SanitizeUserFacingText() =\n%q\nwant:\n%q", got, want)
	}
}

func TestSanitizeUserFacingTextPreservesMarkdown(t *testing.T) {
	raw := "**Guia de Smartphones** — veja [aqui](https://example.com) (id=1234abcd)."
	got := SanitizeUserFacingText(raw)
	want := "**Guia de Smartphones** — veja [aqui](https://example.com)."
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestSanitizeUserFacingTextStripsInternalBulletTags(t *testing.T) {
	raw := "Resumo:\n• [price_tracking] Alerta do Poco X8 Pro\n- [app_features] Google Workspace conectado\n- [E-MAIL] Fatura aberta"
	got := SanitizeUserFacingText(raw)
	want := "Resumo:\n• Alerta do Poco X8 Pro\n- Google Workspace conectado\n- Fatura aberta"
	if got != want {
		t.Fatalf("got:\n%q\nwant:\n%q", got, want)
	}
}
