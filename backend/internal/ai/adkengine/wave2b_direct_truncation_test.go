package adkengine

import (
	"testing"

	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai/routing"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
)

func TestResolveDirectAgentName(t *testing.T) {
	tests := []struct {
		name  string
		route routing.RouteDecision
		senso senso.Decision
		msg   string
		want  string
	}{
		{
			name:  "express lane trello",
			route: routing.RouteDecision{ExpressLane: true, ForcedToolkit: "trello"},
			msg:   "@Trello liste meus quadros",
			want:  "vito_workspace_agent",
		},
		{
			name:  "express lane gmail",
			route: routing.RouteDecision{ExpressLane: true, ForcedToolkit: "gmail"},
			msg:   "@Gmail leia os e-mails de hoje",
			want:  "vito_comms_agent",
		},
		{
			name:  "express lane circleback",
			route: routing.RouteDecision{ExpressLane: true, ForcedToolkit: "circleback_mcp"},
			msg:   "@Circleback resuma a última reunião",
			want:  "vito_routine_agent",
		},
		{
			name: "financeira inequivoca",
			senso: senso.Decision{
				Ready:              true,
				EffortTier:         "standard",
				InvestigateSources: map[string]float32{"finance": 0.92, "calendar": 0.20},
			},
			msg:  "quanto gastei no cartão esse mês?",
			want: "vito_finance_agent",
		},
		{
			name: "duas fontes altas usa coordenador",
			senso: senso.Decision{
				Ready:              true,
				InvestigateSources: map[string]float32{"finance": 0.90, "tasks": 0.65},
			},
			msg:  "veja meu saldo e crie uma tarefa",
			want: "",
		},
		{
			name: "sem express lane e sem senso usa coordenador",
			msg:  "olá vito",
			want: "",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := ResolveDirectAgentName(tc.route, tc.senso, tc.msg)
			if got != tc.want {
				t.Fatalf("ResolveDirectAgentName() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestCollectFinalModelTextAndFunctionCallReset(t *testing.T) {
	// Caso 1: resposta dividida em múltiplos Parts no mesmo evento
	parts := []*genai.Part{
		{Text: "En"},
		{Text: "contrei seus quadros no Trello."},
	}
	if got := collectFinalModelText(parts); got != "Encontrei seus quadros no Trello." {
		t.Fatalf("collectFinalModelText() = %q, want %q", got, "Encontrei seus quadros no Trello.")
	}

	// Caso 2: texto antes de FunctionCall é descartado; múltiplos eventos finais sem FunctionCall são concatenados
	var finalAnswerParts []string
	events := [][]*genai.Part{
		{{Text: "Vou verificar..."}},
		{{FunctionCall: &genai.FunctionCall{Name: "hub_invoke_actions"}}},
		{{Text: "En"}},
		{{Text: "contrei seus quadros no Trello."}},
	}
	for _, evParts := range events {
		if eventContainsFunctionCall(evParts) {
			finalAnswerParts = nil
			continue
		}
		if txt := collectFinalModelText(evParts); txt != "" {
			finalAnswerParts = append(finalAnswerParts, txt)
		}
	}
	var joined string
	for _, p := range finalAnswerParts {
		joined += p
	}
	if joined != "Encontrei seus quadros no Trello." {
		t.Fatalf("joined = %q, want %q", joined, "Encontrei seus quadros no Trello.")
	}
}
