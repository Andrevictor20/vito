package adkengine_test

import (
	"context"
	"encoding/json"
	"iter"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai/adkengine"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/service"
)

func TestMLY12_EffortRouterImplicitAndVoiceActions(t *testing.T) {
	cases := []struct {
		name           string
		text           string
		channel        string
		effortOverride string
		wantIntent     adkengine.TurnIntent
		wantBudget     int32
		wantReasoning  bool
	}{
		{
			name:          "saudação simples texto",
			text:          "Bom dia, tudo bem?",
			channel:       "app_mobile",
			wantIntent:    adkengine.IntentSimple,
			wantBudget:    0,
			wantReasoning: false,
		},
		{
			name:          "pergunta implícita o que fazer hoje",
			text:          "o que eu deveria fazer hoje?",
			channel:       "app_mobile",
			wantIntent:    adkengine.IntentAnalysis,
			wantBudget:    1024,
			wantReasoning: true,
		},
		{
			name:          "ação simples texto",
			text:          "Marca dentista amanhã às 14h",
			channel:       "app_mobile",
			wantIntent:    adkengine.IntentAction,
			wantBudget:    512,
			wantReasoning: false,
		},
		{
			name:          "multi-domínio texto",
			text:          "Posso viajar amanhã considerando minha agenda de compromissos, meu orçamento e as mensagens no whatsapp?",
			channel:       "app_mobile",
			wantIntent:    adkengine.IntentMultiStep,
			wantBudget:    2048,
			wantReasoning: true,
		},
		{
			name:          "voz saudação simples mantém zero",
			text:          "oi vito tudo certo",
			channel:       "voice",
			wantIntent:    adkengine.IntentSimple,
			wantBudget:    0,
			wantReasoning: false,
		},
		{
			name:          "voz ação recebe ThinkingBudget 256",
			text:          "anota comprar café em grãos",
			channel:       "voice",
			wantIntent:    adkengine.IntentAction,
			wantBudget:    256,
			wantReasoning: false,
		},
		{
			name:          "voz análise recebe ThinkingBudget 512",
			text:          "Analise minha agenda, meus gastos no cartão e minhas mensagens do whatsapp",
			channel:       "voice",
			wantIntent:    adkengine.IntentMultiStep,
			wantBudget:    512,
			wantReasoning: true,
		},
		{
			name:           "botão pensar mais força high e reasoning",
			text:           "oi",
			channel:        "app_mobile",
			effortOverride: "high",
			wantBudget:     8192,
			wantReasoning:  true,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := adkengine.ClassifyTurnEffort(tc.text, tc.channel, tc.effortOverride)
			if tc.wantIntent != "" && got.Intent != tc.wantIntent {
				t.Errorf("Intent = %q, esperava %q", got.Intent, tc.wantIntent)
			}
			if got.ThinkingBudget != tc.wantBudget {
				t.Errorf("ThinkingBudget = %d, esperava %d", got.ThinkingBudget, tc.wantBudget)
			}
			if got.PreferReasoningModel != tc.wantReasoning {
				t.Errorf("PreferReasoningModel = %v, esperava %v", got.PreferReasoningModel, tc.wantReasoning)
			}
		})
	}
}

type stubM1LLM struct {
	name      string
	replyText string
	empty     bool
	calls     *[]string
}

func (s *stubM1LLM) Name() string { return s.name }

func (s *stubM1LLM) Capabilities() model.Capabilities { return model.Capabilities{} }

func (s *stubM1LLM) GenerateContent(_ context.Context, _ *model.LLMRequest, _ bool) iter.Seq2[*model.LLMResponse, error] {
	return func(yield func(*model.LLMResponse, error) bool) {
		if s.calls != nil {
			*s.calls = append(*s.calls, s.name)
		}
		if s.empty {
			yield(&model.LLMResponse{
				ModelVersion: s.name,
				TurnComplete: true,
				Content:      &genai.Content{Role: genai.RoleModel, Parts: []*genai.Part{{Text: "   "}}},
			}, nil)
			return
		}
		yield(&model.LLMResponse{
			ModelVersion: s.name,
			TurnComplete: true,
			Content:      &genai.Content{Role: genai.RoleModel, Parts: []*genai.Part{{Text: s.replyText}}},
		}, nil)
	}
}

func TestMLY12_RoutedLLMReasoningPreferenceAndEscalation(t *testing.T) {
	// 1. PreferReasoning=true / effort=high deve priorizar o modelo Role="reasoning" (Tier 4)
	var callsOrder []string
	fast := &stubM1LLM{name: "gemini-3.5-flash-lite", replyText: "fast", calls: &callsOrder}
	reasoning := &stubM1LLM{name: "gemini-2.5-flash", replyText: "reasoning", calls: &callsOrder}

	routed := adkengine.NewRoutedLLM(
		adkengine.ServerPoolEntry{ProviderKey: "gemini", DisplayName: "Fast", ModelID: "gemini-3.5-flash-lite", Role: service.ModelRoleFast, Tier: 2, LLM: fast},
		adkengine.ServerPoolEntry{ProviderKey: "gemini_reasoning", DisplayName: "Reasoning", ModelID: "gemini-2.5-flash", Role: service.ModelRoleReasoning, Tier: 4, LLM: reasoning},
	)

	metaHigh := &adkengine.TurnExecutionMeta{UserID: "u1", ThreadID: "th-high", Effort: "high", PreferReasoning: true}
	ctxHigh := adkengine.WithTurnExecutionMeta(context.Background(), metaHigh)
	req := &model.LLMRequest{Contents: []*genai.Content{genai.NewContentFromText("oi", genai.RoleUser)}}

	for _, err := range routed.GenerateContent(ctxHigh, req, false) {
		if err != nil {
			t.Fatalf("erro inesperado: %v", err)
		}
	}
	if len(callsOrder) != 1 || callsOrder[0] != "gemini-2.5-flash" {
		t.Fatalf("esperava chamada direta ao modelo reasoning, obteve %v", callsOrder)
	}

	// 2. Resposta vazia do modelo econômico deve escalonar automaticamente para o modelo forte
	var escCalls []string
	emptyFast := &stubM1LLM{name: "gemini-3.5-flash-lite", empty: true, calls: &escCalls}
	strong := &stubM1LLM{name: "gemini-2.5-flash", replyText: "Resposta forte validada.", calls: &escCalls}

	routedEsc := adkengine.NewRoutedLLM(
		adkengine.ServerPoolEntry{ProviderKey: "gemini", DisplayName: "Fast", ModelID: "gemini-3.5-flash-lite", Role: service.ModelRoleFast, Tier: 2, LLM: emptyFast},
		adkengine.ServerPoolEntry{ProviderKey: "gemini_reasoning", DisplayName: "Reasoning", ModelID: "gemini-2.5-flash", Role: service.ModelRoleReasoning, Tier: 4, LLM: strong},
	)

	metaEsc := &adkengine.TurnExecutionMeta{UserID: "u1", ThreadID: "th-esc", Effort: "auto"}
	ctxEsc := adkengine.WithTurnExecutionMeta(context.Background(), metaEsc)

	var gotText string
	for resp, err := range routedEsc.GenerateContent(ctxEsc, req, false) {
		if err != nil {
			t.Fatalf("erro inesperado no escalonamento: %v", err)
		}
		if resp != nil && resp.Content != nil {
			for _, p := range resp.Content.Parts {
				gotText += p.Text
			}
		}
	}
	if len(escCalls) != 2 || escCalls[0] != "gemini-3.5-flash-lite" || escCalls[1] != "gemini-2.5-flash" {
		t.Fatalf("esperava escalonamento fast -> reasoning, obteve %v", escCalls)
	}
	if gotText != "Resposta forte validada." {
		t.Errorf("texto final inesperado: %q", gotText)
	}
	if !metaEsc.FallbackUsed || metaEsc.FallbackReason != "low_confidence_escalation" {
		t.Errorf("esperava FallbackUsed=true e FallbackReason='low_confidence_escalation', obteve used=%v reason=%q", metaEsc.FallbackUsed, metaEsc.FallbackReason)
	}
}

func TestMLY13_AuditedPromptsContainAntiGuessRules(t *testing.T) {
	topo, err := adkengine.BuildAgentTopology(&stubM1LLM{name: "gemini-2.5-flash"}, nil)
	if err != nil || topo == nil {
		t.Fatalf("falha ao construir topologia: %v", err)
	}
	for _, a := range []struct {
		name string
		desc string
	}{
		{topo.RootAgent.Name(), topo.RootAgent.Description()},
		{topo.RoutineAgent.Name(), topo.RoutineAgent.Description()},
		{topo.CommsAgent.Name(), topo.CommsAgent.Description()},
		{topo.FinanceAgent.Name(), topo.FinanceAgent.Description()},
	} {
		if strings.TrimSpace(a.name) == "" || strings.TrimSpace(a.desc) == "" {
			t.Errorf("agente sem nome ou descrição: %+v", a)
		}
	}
	instructions := adkengine.CollectTopologyInstructions(topo)
	for _, agentName := range []string{"vito_executive", "vito_routine_agent", "vito_comms_agent"} {
		inst := instructions[agentName]
		if !strings.Contains(strings.ToLower(inst), "nunca chute") {
			t.Errorf("instrução de %s deve conter regra explícita anti-chute", agentName)
		}
	}
	if !strings.Contains(instructions["vito_routine_agent"], "Ex.:") {
		t.Errorf("vito_routine_agent deve conter exemplos few-shot PT-BR")
	}
}

func TestMLY09_SensoV5EffortClassifierIntegration(t *testing.T) {
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_senso_v5.bin")
	eng, err := senso.LoadFromFile(binPath)
	if err != nil {
		t.Fatalf("load senso v5: %v", err)
	}
	clf := adkengine.NewSensoEffortClassifier(eng)
	adkengine.SetEffortClassifier(clf)
	defer adkengine.SetEffortClassifier(nil)

	decSimple := adkengine.ClassifyTurnEffort("Bom dia Vito, tudo bem por aí?", "app_mobile", "auto")
	if decSimple.Source != "senso_v5" || decSimple.ThinkingBudget != 0 {
		t.Errorf("esperava senso_v5 off/0 para saudação, obteve %+v", decSimple)
	}

	decMulti := adkengine.ClassifyTurnEffort("Analise minha agenda, meus gastos no cartão e minhas mensagens do whatsapp", "app_mobile", "auto")
	if decMulti.Source != "senso_v5" || !decMulti.PreferReasoningModel || decMulti.ThinkingBudget < 1024 {
		t.Errorf("esperava senso_v5 reasoning >= 1024 para multi-etapa, obteve %+v", decMulti)
	}
}

func TestOpenAICompatLLM_AppliesSafeDefaultMaxTokens(t *testing.T) {
	var seenMaxTokens []float64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		if mt, ok := body["max_tokens"].(float64); ok {
			seenMaxTokens = append(seenMaxTokens, mt)
		} else {
			seenMaxTokens = append(seenMaxTokens, -1)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"ok"},"finish_reason":"stop"}]}`))
	}))
	defer srv.Close()

	llm := adkengine.NewOpenAICompatLLM("openrouter", "google/gemini-2.5-flash", srv.URL, "k")

	// 1. Sem MaxOutputTokens explícito deve enviar default seguro (1024) em vez de omitir (evita reserva de 65535 no OpenRouter)
	reqDefault := &model.LLMRequest{
		Contents: []*genai.Content{genai.NewContentFromText("oi", genai.RoleUser)},
		Config:   &genai.GenerateContentConfig{},
	}
	for _, err := range llm.GenerateContent(context.Background(), reqDefault, false) {
		if err != nil {
			t.Fatalf("erro inesperado: %v", err)
		}
	}

	// 2. Com MaxOutputTokens=320 (voz) deve preservar 320
	reqVoice := &model.LLMRequest{
		Contents: []*genai.Content{genai.NewContentFromText("oi", genai.RoleUser)},
		Config:   &genai.GenerateContentConfig{MaxOutputTokens: 320},
	}
	for _, err := range llm.GenerateContent(context.Background(), reqVoice, false) {
		if err != nil {
			t.Fatalf("erro inesperado: %v", err)
		}
	}

	if len(seenMaxTokens) != 2 || seenMaxTokens[0] != 2560 || seenMaxTokens[1] != 320 {
		t.Fatalf("esperava max_tokens=[2560, 320], obteve %v", seenMaxTokens)
	}
}

func TestOpenAICompatLLM_SkipsEmptyAssistantMessages(t *testing.T) {
	var sentMsgs []map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Messages []map[string]any `json:"messages"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		sentMsgs = body.Messages
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"ok"},"finish_reason":"stop"}]}`))
	}))
	defer srv.Close()

	llm := adkengine.NewOpenAICompatLLM("openrouter", "liquid/lfm-3-1.7b:free", srv.URL, "k")
	req := &model.LLMRequest{
		Contents: []*genai.Content{
			genai.NewContentFromText("oi", genai.RoleUser),
			{Role: genai.RoleModel, Parts: []*genai.Part{{Text: "pensamento interno apenas", Thought: true}}},
			genai.NewContentFromText("e agora?", genai.RoleUser),
		},
		Config: &genai.GenerateContentConfig{},
	}
	for _, err := range llm.GenerateContent(context.Background(), req, false) {
		if err != nil {
			t.Fatalf("erro inesperado: %v", err)
		}
	}

	for i, m := range sentMsgs {
		if m["role"] == "assistant" {
			t.Fatalf("mensagem assistant vazia no índice %d deveria ter sido filtrada: %+v", i, m)
		}
	}
	if len(sentMsgs) != 2 {
		t.Fatalf("esperava 2 mensagens (user, user), obteve %d: %+v", len(sentMsgs), sentMsgs)
	}
}
