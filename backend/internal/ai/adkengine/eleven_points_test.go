package adkengine

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

func TestElevenPointsEmptyReplyAndTTFTFailover(t *testing.T) {
	if !ShouldRetryEmptyOrTransient("", nil) {
		t.Fatal("esperava retry para resposta vazia sem erro")
	}
	if !ShouldRetryEmptyOrTransient("   \n\t ", nil) {
		t.Fatal("esperava retry para resposta apenas com espaços")
	}
	if ShouldRetryEmptyOrTransient("Resposta válida", nil) {
		t.Fatal("não esperava retry para resposta válida")
	}
	if !ShouldRetryEmptyOrTransient("parcial", context.DeadlineExceeded) {
		t.Fatal("esperava retry para DeadlineExceeded")
	}
	if ShouldRetryEmptyOrTransient("", context.Canceled) {
		t.Fatal("não esperava retry para context.Canceled")
	}
	if !ShouldRetryEmptyOrTransient("", errors.New("HTTP 503 service unavailable")) {
		t.Fatal("esperava retry para erro 503")
	}
	if ShouldRetryEmptyOrTransient("", errors.New("invalid_api_key")) {
		t.Fatal("não esperava retry para erro permanente")
	}

	provider, failedOver := PickHealthyProvider("gemini", []string{"anthropic", "openai"}, DefaultTTFTFailoverTimeout-time.Millisecond)
	if failedOver || provider != "gemini" {
		t.Fatalf("esperava manter primário abaixo do timeout, obtive (%q, %v)", provider, failedOver)
	}

	provider, failedOver = PickHealthyProvider("gemini", []string{"", "gemini", "anthropic"}, DefaultTTFTFailoverTimeout)
	if !failedOver || provider != "anthropic" {
		t.Fatalf("esperava failover para anthropic, obtive (%q, %v)", provider, failedOver)
	}
}

func TestElevenPointsCrossChannelContinuity(t *testing.T) {
	store := NewCrossChannelShortMemory(30*time.Minute, 8)
	base := time.Date(2026, 12, 27, 20, 0, 0, 0, time.UTC)
	store.now = func() time.Time { return base }

	store.Record("u1", "whatsapp", "Paguei o boleto de luz", "Anotado! R$ 210 em Finanças.", "finance")

	// Mesmo canal não aparece no contexto cruzado.
	if got := store.FormatContext("u1", "whatsapp"); got != "" {
		t.Fatalf("esperava contexto vazio no mesmo canal, obtive: %q", got)
	}

	// Continuidade WhatsApp -> Voz dentro de 30 min.
	store.now = func() time.Time { return base.Add(10 * time.Minute) }
	got := store.FormatContext("u1", "voice")
	if !strings.Contains(got, "WhatsApp") || !strings.Contains(got, "boleto de luz") {
		t.Fatalf("esperava turno do WhatsApp no contexto da Voz, obtive: %q", got)
	}

	// Após 30 min expira.
	store.now = func() time.Time { return base.Add(31 * time.Minute) }
	if got := store.FormatContext("u1", "voice"); got != "" {
		t.Fatalf("esperava expiração após 30 min, obtive: %q", got)
	}

	// Limite de 8 entradas por usuário.
	for i := 0; i < 12; i++ {
		store.Record("u2", "telegram", "msg", "resp", "general")
	}
	store.mu.RLock()
	count := len(store.entries["u2"])
	store.mu.RUnlock()
	if count != 8 {
		t.Fatalf("esperava máximo de 8 entradas, obtive %d", count)
	}

	// Singleton helpers.
	RecordCrossChannelTurn("u-global", "whatsapp", "Lembra do voo amanhã?", "Voo às 08h30.", "calendar")
	globalCtx := FormatCrossChannelContext("u-global", "voice")
	if !strings.Contains(globalCtx, "voo amanhã") {
		t.Fatalf("esperava contexto global cruzado, obtive: %q", globalCtx)
	}
}

func TestElevenPointsMemoryContradiction(t *testing.T) {
	cases := []struct {
		input string
		want  bool
	}{
		{"Agora uso mais o cartão Nubank para mercado", true},
		{"Mudei meu horário de treino para 7h", true},
		{"Troquei para o plano anual", true},
		{"Não uso mais café depois das 15h", true},
		{"Qual é a previsão do tempo hoje?", false},
	}

	for _, tc := range cases {
		topic, hint, ok := DetectMemoryContradiction(tc.input)
		if ok != tc.want {
			t.Fatalf("input=%q: esperava ok=%v, obtive ok=%v", tc.input, tc.want, ok)
		}
		if ok && (topic == "" || !strings.Contains(hint, "SUBSTITUA")) {
			t.Fatalf("input=%q: esperava tópico e diretiva de substituição, obtive topic=%q hint=%q", tc.input, topic, hint)
		}
	}
}

func TestElevenPointsSurfaceAdaptation(t *testing.T) {
	for _, ch := range []string{"app_mobile", "whatsapp", "telegram"} {
		hint := BuildSurfaceAdaptationHint(ch)
		if !strings.Contains(hint, "curto") || !strings.Contains(hint, "uma mão") {
			t.Fatalf("canal %q com hint inesperado: %q", ch, hint)
		}
	}

	voice := BuildSurfaceAdaptationHint("voice")
	if !strings.Contains(voice, "zero listas longas") || !strings.Contains(voice, "frases curtas") {
		t.Fatalf("hint de voz inesperado: %q", voice)
	}

	desktop := BuildSurfaceAdaptationHint("app_desktop")
	if !strings.Contains(desktop, "comparativa") || !strings.Contains(desktop, "lado a lado") {
		t.Fatalf("hint de desktop inesperado: %q", desktop)
	}
}

func TestElevenPointsAsyncDelegation(t *testing.T) {
	reason, ack, ok := ShouldDelegateAsync("Faça uma pesquisa profunda sobre fundos imobiliários")
	if !ok || reason == "" || ack != AsyncDelegationAckText {
		t.Fatalf("esperava delegação assíncrona, obtive (%q, %q, %v)", reason, ack, ok)
	}

	reason, ack, ok = ShouldDelegateAsync("Cruze todos os meus gastos e contratos deste trimestre")
	if !ok || reason == "" || ack != AsyncDelegationAckText {
		t.Fatalf("esperava delegação assíncrona para lote cross-domain, obtive (%q, %q, %v)", reason, ack, ok)
	}

	if _, _, ok := ShouldDelegateAsync("Bom dia, que horas são?"); ok {
		t.Fatal("não esperava delegação assíncrona para pergunta simples")
	}
}
