package adkengine

import (
	"testing"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

func TestInferToolsetAndPrunePreservesAppSettingsTools(t *testing.T) {
	prompts := []string{
		"muda para o modo escuro",
		"clareia a interface do app",
		"abre a tela de configurações",
		"desativa notificações de promo",
		"muda meu alias no whatsapp para @v",
		"quero exportar meus dados LGPD",
	}

	for _, p := range prompts {
		ts := inferRelevantToolsets(p)
		found := false
		for _, item := range ts {
			if item == domain.ToolsetAppSettings {
				found = true
				break
			}
		}
		if !found {
			t.Errorf("inferRelevantToolsets(%q) não incluiu ToolsetAppSettings: %v", p, ts)
		}
		if got := inferToolsetFromDeclName("app_set_theme"); got != domain.ToolsetAppSettings {
			t.Fatalf("inferToolsetFromDeclName(app_set_theme) = %q, want %q", got, domain.ToolsetAppSettings)
		}
	}

	// Simula excesso de tools para garantir que PruneLLMRequestTools preserve app_* com prioridade 2.
	decls := make([]*genai.FunctionDeclaration, 0, 20)
	for i := 0; i < 15; i++ {
		decls = append(decls, &genai.FunctionDeclaration{Name: "calendar_dummy"})
	}
	decls = append(decls,
		&genai.FunctionDeclaration{Name: "transfer_to_agent"},
		&genai.FunctionDeclaration{Name: "app_set_theme"},
		&genai.FunctionDeclaration{Name: "app_open_screen"},
	)

	req := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{{FunctionDeclarations: decls}},
		},
	}

	PruneLLMRequestTools(req, "muda o tema para modo escuro", 5)

	kept := map[string]bool{}
	for _, fd := range req.Config.Tools[0].FunctionDeclarations {
		kept[fd.Name] = true
	}
	if !kept["app_set_theme"] || !kept["app_open_screen"] {
		t.Fatalf("PruneLLMRequestTools removeu tools app_* em pedido de tema: kept=%v", kept)
	}
}

func TestBuildAppSettingsTypedToolsSucceeds(t *testing.T) {
	reg := toolsets.NewToolsetsRegistry()
	reg.Register(&stubToolset{name: domain.ToolsetAppSettings})
	reg.Register(&stubToolset{name: domain.ToolsetMemoryProfile})
	bridge := NewToolsetBridge(reg)
	tools := bridge.BuildDomainTools(domain.ToolsetMemoryProfile, domain.ToolsetAppSettings)
	names := map[string]bool{}
	for _, tl := range tools {
		names[tl.Name()] = true
	}
	for _, want := range []string{"app_set_theme", "app_open_screen", "app_set_whatsapp_alias", "app_set_ai_settings", "app_set_notification_pref", "app_set_privacy_setting", "app_connect_integration", "app_disconnect_integration", "app_export_data"} {
		if !names[want] {
			t.Errorf("tool %q ausente em BuildDomainTools: got=%v", want, names)
		}
	}
}
