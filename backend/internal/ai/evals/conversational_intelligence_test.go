package evals

import (
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
)

func loadMiniLayaV2ForEval(t *testing.T) *minilaya.Engine {
	t.Helper()
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_minilaya.bin")
	eng, err := minilaya.LoadFromFile(binPath)
	if err != nil {
		t.Fatalf("falha ao carregar vito_minilaya.bin v2: %v", err)
	}
	return eng
}

func TestPlano06_ClarifyBench_AmbiguityNeverZeroBudget(t *testing.T) {
	eng := loadMiniLayaV2ForEval(t)
	clf := adkengine.NewMiniLayaEffortClassifier(eng)

	vagueCases := []string{
		"vê aquele esquema com o Carlos",
		"será que rola comprar isso agora?",
		"mano, bora fechar aquilo lá",
		"cara, manda pra ele que atraso 10 min",
		"e aquele lance da proposta, rolou?",
		"véi, dá pra encaixar ele na sexta?",
	}

	for _, msg := range vagueCases {
		dec := minilaya.EvaluateTurn(eng, minilaya.TurnSignal{Text: msg, Channel: "app_mobile"})
		if !dec.Ready {
			t.Fatalf("EvaluateTurn não pronto para %q", msg)
		}
		if dec.AmbiguityScore < 2.5 && !dec.NeedsInvestigation(minilaya.DefaultInvestigateThreshold) {
			t.Errorf("pedido vago %q deveria exigir investigação/ambiguidade (amb=%.2f, inv=%v)", msg, dec.AmbiguityScore, dec.InvestigateSources)
		}
		eff, ok := clf.Classify(msg, "app_mobile")
		if !ok || eff.ThinkingBudget <= 0 {
			t.Errorf("pedido vago %q não pode cair em ThinkingBudget=0 (ok=%v eff=%+v)", msg, ok, eff)
		}
	}
}

func TestPlano06_RegisterMirroringAndNoCliches(t *testing.T) {
	eng := loadMiniLayaV2ForEval(t)
	cases := []struct {
		text string
		want string
	}{
		{"Poderia, por gentileza, verificar minha agenda de amanhã?", "formal"},
		{"mano, bora fechar aquilo lá", "slang"},
		{"Procura o boleto no e-mail e cria lembrete urgente antes do vencimento", "urgent"},
	}

	for _, tc := range cases {
		dec := minilaya.EvaluateTurn(eng, minilaya.TurnSignal{Text: tc.text, Channel: "app_mobile"})
		if dec.UserRegister != tc.want {
			t.Errorf("register para %q: want=%q got=%q (conf=%.2f)", tc.text, tc.want, dec.UserRegister, dec.RegisterConfidence)
		}
		hint := ai.BuildRegisterMirroringHint(dec.UserRegister, ai.StyleBalanced, nil)
		if hint == "" || strings.Contains(strings.ToLower(hint), "com certeza") || strings.Contains(strings.ToLower(hint), "estou à disposição") {
			t.Errorf("hint de registro inválido ou com clichê: %q", hint)
		}
	}
}

func TestPlano06_AskUserOptionsMultiChannelAndSafety(t *testing.T) {
	eng := loadMiniLayaV2ForEval(t)
	opts := []adkengine.ClarifyOption{
		{ID: "cafe", Label: "Café com o Carlos", Recommended: true},
		{ID: "obra", Label: "Orçamento da obra"},
	}
	voiceMsg := adkengine.FormatOptionsForChannel("Você quer dizer qual?", opts, "voice")
	if !strings.Contains(voiceMsg, "Café com o Carlos ou Orçamento da obra?") {
		t.Errorf("formatação de voz inesperada: %q", voiceMsg)
	}
	waMsg := adkengine.FormatOptionsForChannel("Qual você quer ver?", opts, "whatsapp")
	if !strings.Contains(waMsg, "1 · Café com o Carlos (sugerido)") || !strings.Contains(waMsg, "2 · Orçamento da obra") {
		t.Errorf("formatação WhatsApp inesperada: %q", waMsg)
	}

	card := adkengine.BuildChoicePromptCard("Qual opção?", opts, true)
	if card.Type != "choice_prompt" {
		t.Errorf("esperava card type choice_prompt, obteve %q", card.Type)
	}

	riskDec := minilaya.EvaluateTurn(eng, minilaya.TurnSignal{Text: "cara, manda pra ele que atraso 10 min", Channel: "app_mobile"})
	if riskDec.ActionRisk != "external_or_financial" {
		t.Errorf("envio externo deve ser classificado como external_or_financial, obteve %q", riskDec.ActionRisk)
	}
}

func TestPlano06_MiniLayaV2LatencyUnder1ms(t *testing.T) {
	eng := loadMiniLayaV2ForEval(t)
	const iters = 200
	start := time.Now()
	for i := 0; i < iters; i++ {
		_ = minilaya.EvaluateTurn(eng, minilaya.TurnSignal{
			Text:    "mano, vê aquele esquema com o Carlos na agenda e no WhatsApp",
			Channel: "app_mobile",
		})
	}
	avgMs := float64(time.Since(start).Microseconds()) / float64(iters) / 1000.0
	if avgMs >= 1.0 {
		t.Errorf("latência média EvaluateTurn acima de 1 ms: %.3f ms", avgMs)
	}
	t.Logf("Mini-Laya v2 EvaluateTurn latência média: %.4f ms/op", avgMs)
}

func TestPlano06_DistillerImplicitCorrectionAndRollingSummary(t *testing.T) {
	cleaned := adkengine.DistillToolOutputForLLM("Safe-to-Spend: R$ 304,29 id 123e4567-e89b-12d3-a456-426614174000 task pendente", 200)
	if strings.Contains(cleaned, "Safe-to-Spend") || strings.Contains(cleaned, "123e4567") || strings.Contains(cleaned, " task ") {
		t.Fatalf("destilador deixou ruído ou jargão: %q", cleaned)
	}
	if !strings.Contains(cleaned, "disponível por dia") || !strings.Contains(cleaned, "tarefa") {
		t.Fatalf("destilador não traduziu termos corretamente: %q", cleaned)
	}

	if corr, ok := adkengine.DetectImplicitCorrection("fala mais curto por favor"); !ok || corr.Category != "estilo" {
		t.Fatalf("esperava correção implícita de estilo, obteve ok=%v corr=%+v", ok, corr)
	}
	if roll := adkengine.BuildRollingSummaryDirective(10); roll == "" {
		t.Fatalf("esperava diretriz de memória compactada para conversa com 10 turnos")
	}
}
