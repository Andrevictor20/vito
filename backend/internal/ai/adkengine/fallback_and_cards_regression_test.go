package adkengine

import (
	"context"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
	"google.golang.org/adk/v2/session"
	"google.golang.org/genai"
)

func TestSynthesizeFallback_DoesNotLeakRawToolSummaryOrOldSessionEvents(t *testing.T) {
	// Sem routedLLM (ou se falhar), nunca deve vazar SummaryForLLM bruto.
	facade := &ADKLoopFacade{
		cfg: FacadeConfig{},
	}

	col := &TurnCollector{
		ToolSummaries: []string{"Memórias e fatos conhecidos sobre o usuário:\n• [price_tracking] Alerta secreto"},
	}
	ctx := context.WithValue(context.Background(), collectorContextKey{}, col)
	ans := facade.synthesizeFallbackAnswer(
		ctx,
		domain.UnifiedAssistantRequest{UserID: "u1", Message: "resuma meus emails"},
		"t1",
		"STATIC",
		"VOLATILE",
		[]domain.ExecutedTool{{Tool: "connected_apps_hub", Operation: "invoke_actions", Status: "COMPLETED"}},
	)
	if strings.Contains(ans, "price_tracking") || strings.Contains(ans, "Memórias e fatos conhecidos") {
		t.Fatalf("synthesizeFallbackAnswer vazou SummaryForLLM bruto: %q", ans)
	}
	if !strings.Contains(ans, "instabilidade") {
		t.Fatalf("esperava mensagem amigável em PT-BR no fallback sem síntese, obteve %q", ans)
	}

	// Quando há SummaryForUser limpo, deve preferir ele (sanitizado).
	col2 := &TurnCollector{
		ToolSummaries:     []string{"[FATURA] raw internal"},
		ToolUserSummaries: []string{"- [E-MAIL] Fatura fechou em R$ 100,00"},
	}
	ctx2 := context.WithValue(context.Background(), collectorContextKey{}, col2)
	ans2 := facade.synthesizeFallbackAnswer(
		ctx2,
		domain.UnifiedAssistantRequest{UserID: "u1", Message: "resuma meus emails"},
		"t1",
		"STATIC",
		"VOLATILE",
		[]domain.ExecutedTool{{Tool: "gmail", Operation: "search_emails", Status: "COMPLETED"}},
	)
	if strings.Contains(ans2, "[E-MAIL]") || strings.Contains(ans2, "raw internal") {
		t.Fatalf("esperava SummaryForUser sanitizado, obteve %q", ans2)
	}
	if !strings.Contains(ans2, "Fatura fechou em R$ 100,00") {
		t.Fatalf("esperava conteúdo útil do SummaryForUser, obteve %q", ans2)
	}

	// Quando o fallback lê da sessão, deve ignorar FunctionResponse de turnos anteriores ao último RoleUser.
	sessSvc := NewSQLiteSessionService(nil)
	created, err := sessSvc.Create(context.Background(), &session.CreateRequest{
		AppName:   adkAppName,
		UserID:    "u1",
		SessionID: "t-hist",
	})
	if err != nil {
		t.Fatalf("Create session falhou: %v", err)
	}
	oldEv := session.NewEvent(context.Background(), "inv-1")
	oldEv.Content = &genai.Content{
		Role: genai.RoleUser,
		Parts: []*genai.Part{
			genai.NewPartFromText("turno antigo"),
			{FunctionResponse: &genai.FunctionResponse{Name: "memory", Response: map[string]any{"summary_for_llm": "VAZAMENTO_ANTIGO"}}},
		},
	}
	_ = sessSvc.AppendEvent(context.Background(), created.Session, oldEv)
	newUserEv := session.NewEvent(context.Background(), "inv-2")
	newUserEv.Content = genai.NewContentFromText("resuma meus emails", genai.RoleUser)
	_ = sessSvc.AppendEvent(context.Background(), created.Session, newUserEv)

	spy := &spyModelLLM{name: "spy-fallback", reply: "Tudo certo sem vazamento."}
	facadeWithSess := &ADKLoopFacade{
		sessionService: sessSvc,
		routedLLM: NewRoutedLLM(ServerPoolEntry{
			ProviderKey: "google",
			ModelID:     "gemini-2.5-flash",
			DisplayName: "Spy",
			LLM:         spy,
		}),
	}
	out := facadeWithSess.synthesizeFallbackAnswer(
		context.Background(),
		domain.UnifiedAssistantRequest{UserID: "u1", Message: "resuma meus emails"},
		"t-hist",
		"STATIC",
		"VOLATILE",
		[]domain.ExecutedTool{{Tool: "gmail", Operation: "search_emails", Status: "COMPLETED"}},
	)
	if out != "Tudo certo sem vazamento." {
		t.Fatalf("resposta inesperada: %q", out)
	}
	if len(spy.captured) == 0 {
		t.Fatalf("esperava chamada ao LLM de síntese")
	}
	for _, c := range spy.captured[0].Contents {
		for _, p := range c.Parts {
			if p != nil && strings.Contains(p.Text, "VAZAMENTO_ANTIGO") {
				t.Fatalf("fallback incluiu tool response de turno anterior no prompt de síntese: %q", p.Text)
			}
		}
	}
}

func TestBuildAgentTopology_CommsHasHubAndRoutineHandlesMaps(t *testing.T) {
	spy := &spyModelLLM{name: "spy-topo", reply: "ok"}
	reg := toolsets.NewToolsetsRegistry()
	bridge := NewToolsetBridge(reg)
	topo, err := BuildAgentTopology(spy, bridge)
	if err != nil {
		t.Fatalf("BuildAgentTopology falhou: %v", err)
	}

	if topo.CommsAgent.Name() != "vito_comms_agent" {
		t.Fatalf("nome inesperado: %s", topo.CommsAgent.Name())
	}
	insts := CollectTopologyInstructions(topo)
	if !strings.Contains(insts["vito_comms_agent"], "hub_discover_actions") {
		t.Fatalf("vito_comms_agent deveria orientar uso de hub_discover_actions para Gmail")
	}
	if !strings.Contains(insts["vito_comms_agent"], "memórias antigas") {
		t.Fatalf("vito_comms_agent deveria proibir desistir por falha de autenticação em memórias antigas")
	}
	if !strings.Contains(insts["vito_routine_agent"], "maps_check_route") {
		t.Fatalf("vito_routine_agent deveria mencionar maps_check_route")
	}
	if !strings.Contains(insts["vito_executive"], "vito_routine_agent") || !strings.Contains(insts["vito_executive"], "Google Maps") {
		t.Fatalf("vito_executive deveria delegar rotas/trânsito para vito_routine_agent")
	}
}

func TestBuildIntegrationFallbackCard_SkipsRawJSONSubtitle(t *testing.T) {
	card, ok := buildIntegrationFallbackCard("composio", "execute_action", "COMPLETED", map[string]any{
		"summary_for_llm": `{"data":{"messages":[]}}`,
	})
	if !ok {
		t.Fatal("esperava card integration para composio.execute_action")
	}
	if strings.HasPrefix(strings.TrimSpace(card.Subtitle), "{") {
		t.Fatalf("subtitle não pode conter JSON bruto: %q", card.Subtitle)
	}
	if !strings.Contains(card.Subtitle, "Integração") {
		t.Fatalf("esperava fallback amigável no subtitle, obteve %q", card.Subtitle)
	}
}

