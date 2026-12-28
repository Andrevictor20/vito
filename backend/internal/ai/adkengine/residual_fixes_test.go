package adkengine

import (
	"testing"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"
)

func TestResidualFixes_PruneKeepsFinanceDetectSubscriptions(t *testing.T) {
	decls := []*genai.FunctionDeclaration{
		{Name: "calendar_list_events"},
		{Name: "todo_list_todos"},
		{Name: "memory_search"},
		{Name: "app_set_theme"},
		{Name: "finance_detect_subscriptions"},
	}
	req := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{{FunctionDeclarations: decls}},
		},
	}

	PruneLLMRequestTools(req, "Quais são minhas assinaturas e contas fixas?", 2)

	found := false
	for _, fd := range req.Config.Tools[0].FunctionDeclarations {
		if fd != nil && fd.Name == "finance_detect_subscriptions" {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("esperava finance_detect_subscriptions preservada após prune, obteve %+v", req.Config.Tools[0].FunctionDeclarations)
	}
}

func TestStripDisconnectedVaultTools_RemovesDisconnectedKeepsHub(t *testing.T) {
	decls := []*genai.FunctionDeclaration{
		{Name: "trello_list_boards"},
		{Name: "slack_send_message"},
		{Name: "hub_discover_actions"},
		{Name: "hub_invoke_actions"},
	}
	req := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{{FunctionDeclarations: decls}},
		},
	}

	StripDisconnectedVaultTools(req, map[string]bool{"slack": true})

	got := make(map[string]bool)
	for _, fd := range req.Config.Tools[0].FunctionDeclarations {
		if fd != nil {
			got[fd.Name] = true
		}
	}
	if got["trello_list_boards"] {
		t.Fatalf("esperava trello_list_boards removida quando trello não está conectado")
	}
	if !got["slack_send_message"] {
		t.Fatalf("esperava slack_send_message preservada quando slack está conectado")
	}
	if !got["hub_discover_actions"] || !got["hub_invoke_actions"] {
		t.Fatalf("esperava tools hub_* preservadas, obteve %v", got)
	}
}
