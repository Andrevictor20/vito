package adkengine

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestBotActionCatalogAndValidationLote3A(t *testing.T) {
	if got := domain.ActionCatalog["route"].Operations; len(got) != 1 || got[0] != "check_route" {
		t.Fatalf("esperava route=[check_route], obtive %v", got)
	}
	if got := domain.ActionCatalog["leave"].Operations; len(got) != 1 || got[0] != "leave_alert" {
		t.Fatalf("esperava leave=[leave_alert], obtive %v", got)
	}
	if spec, ok := domain.ActionCatalog["tgnotify"]; !ok || spec.Toolset != string(domain.ToolsetTelegram) || spec.DefaultPolicy != domain.ActionPolicyAuto {
		t.Fatalf("tgnotify inválido: %+v (ok=%v)", spec, ok)
	}
	if spec, ok := domain.ActionCatalog["tgsend"]; !ok || !spec.AlwaysAsk || spec.DefaultPolicy != domain.ActionPolicyAsk {
		t.Fatalf("tgsend inválido: %+v (ok=%v)", spec, ok)
	}
	for _, key := range []string{"fin_analytics", "fin_write", "browser_read", "deep_research", "sandbox_eval", "hub_read", "hub_write"} {
		if _, ok := domain.ActionCatalog[key]; !ok {
			t.Fatalf("ação esperada ausente no ActionCatalog: %s", key)
		}
	}

	if err := domain.ValidateActionPolicy("hub:gmail", domain.ActionPolicyAuto); err != nil {
		t.Fatalf("hub:gmail deveria aceitar auto: %v", err)
	}
	if err := domain.ValidateActionPolicy("hub:github:write", domain.ActionPolicyAsk); err != nil {
		t.Fatalf("hub:github:write deveria aceitar ask: %v", err)
	}
	if err := domain.ValidateActionPolicy("hub:github:write", domain.ActionPolicyAuto); !errors.Is(err, domain.ErrAlwaysAskPolicyViolation) {
		t.Fatalf("hub:github:write deveria rejeitar auto, obtive: %v", err)
	}
	if err := domain.ValidateActionPolicy("inexistente", domain.ActionPolicyAuto); !errors.Is(err, domain.ErrUnknownAction) {
		t.Fatalf("chave desconhecida deveria retornar ErrUnknownAction, obtive: %v", err)
	}
}

func TestBuildBotToolExecutionContextEnablesHub(t *testing.T) {
	bot := &domain.Bot{ID: "bot-123"}
	policies := map[string]domain.ActionPolicy{
		"mailr":     domain.ActionPolicyAuto,
		"hub:slack": domain.ActionPolicyAsk,
		"gdrive":    domain.ActionPolicyAuto,
	}
	execCtx := buildBotToolExecutionContext("user-1", bot, policies)
	foundHub := false
	for _, ts := range execCtx.AllowedToolsets {
		if ts == domain.ToolsetConnectedAppsHub {
			foundHub = true
		}
	}
	if !foundHub {
		t.Fatalf("esperava ToolsetConnectedAppsHub em AllowedToolsets: %v", execCtx.AllowedToolsets)
	}
	gotToolkits := strings.Join(execCtx.AllowedHubToolkits, ",")
	for _, expected := range []string{"gmail", "slack", "googledrive"} {
		if !strings.Contains(gotToolkits, expected) {
			t.Fatalf("esperava toolkit %q em AllowedHubToolkits (%s)", expected, gotToolkits)
		}
	}
	if execCtx.HubActionPolicies["hub:slack"] != domain.ActionPolicyAsk {
		t.Fatalf("esperava hub:slack=ask em HubActionPolicies: %v", execCtx.HubActionPolicies)
	}
}

func TestEvaluateHubBotInvocation(t *testing.T) {
	writeParams, _ := json.Marshal(map[string]any{
		"calls": []map[string]any{
			{
				"action_id": "composio:COMPOSIO_MULTI_EXECUTE_TOOL",
				"params": map[string]any{
					"tools": []map[string]any{
						{"tool_slug": "GMAIL_SEND_EMAIL", "arguments": map[string]any{"to": "a@b.com"}},
					},
				},
			},
		},
	})

	// Política off bloqueia escrita
	offCtx := &domain.ToolExecutionContext{
		BotID:          "bot-1",
		ActionPolicies: map[string]domain.ActionPolicy{"hub_write": domain.ActionPolicyOff},
	}
	if dec := evaluateHubBotInvocation(offCtx, writeParams); !dec.PolicyOff {
		t.Fatalf("esperava PolicyOff=true quando hub_write=off, obtive %+v", dec)
	}

	// Política ask exige aprovação com preview legível
	askCtx := &domain.ToolExecutionContext{
		BotID:          "bot-1",
		ActionPolicies: map[string]domain.ActionPolicy{"hub_write": domain.ActionPolicyAsk},
	}
	dec := evaluateHubBotInvocation(askCtx, writeParams)
	if !dec.RequireApproval {
		t.Fatalf("esperava RequireApproval=true quando hub_write=ask, obtive %+v", dec)
	}
	if dec.Preview["tool_slug"] != "GMAIL_SEND_EMAIL" {
		t.Fatalf("esperava tool_slug=GMAIL_SEND_EMAIL no preview, obtive %v", dec.Preview)
	}

	// Tainted exige aprovação mesmo com auto
	taintedCtx := &domain.ToolExecutionContext{
		BotID:                   "bot-1",
		ActionPolicies:          map[string]domain.ActionPolicy{"hub_write": domain.ActionPolicyAuto},
		TaintedByUntrustedInput: true,
	}
	if dec := evaluateHubBotInvocation(taintedCtx, writeParams); !dec.RequireApproval {
		t.Fatalf("esperava RequireApproval=true em sessão tainted, obtive %+v", dec)
	}

	// Leitura não exige aprovação
	readParams, _ := json.Marshal(map[string]any{
		"calls": []map[string]any{
			{
				"action_id": "composio:COMPOSIO_SEARCH_TOOLS",
				"params":    map[string]any{"queries": []map[string]any{{"use_case": "listar emails"}}},
			},
		},
	})
	if dec := evaluateHubBotInvocation(askCtx, readParams); dec.RequireApproval || dec.PolicyOff {
		t.Fatalf("chamada de leitura não deveria exigir aprovação nem bloquear: %+v", dec)
	}
}
