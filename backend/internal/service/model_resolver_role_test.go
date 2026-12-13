package service_test

import (
	"context"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
)

func TestModelResolver_RoleAndEffortOverride(t *testing.T) {
	if got := service.ResolveServerModelForRole(service.ModelRoleFast, "gemini-3.5-flash-lite", "gemini-2.5-flash"); got != "gemini-3.5-flash-lite" {
		t.Errorf("esperava modelo fast, obteve %q", got)
	}
	if got := service.ResolveServerModelForRole(service.ModelRoleReasoning, "gemini-3.5-flash-lite", "gemini-2.5-flash"); got != "gemini-2.5-flash" {
		t.Errorf("esperava modelo reasoning, obteve %q", got)
	}
	if got := service.ResolveServerModelForRole("", "gemini-3.5-flash-lite", "gemini-2.5-flash"); got != "gemini-2.5-flash" {
		t.Errorf("papel padrão deveria ser reasoning, obteve %q", got)
	}
	if got := service.ResolveServerModelForRole(service.ModelRoleReasoning, "gemini-3.5-flash-lite", ""); got != "gemini-3.5-flash-lite" {
		t.Errorf("esperava fallback para fastModel quando reasoningModel vazio, obteve %q", got)
	}

	resolver := service.NewModelResolver(nil, nil, nil, nil, nil)
	res, err := resolver.Resolve(context.Background(), service.ModelResolveRequest{
		UserID:         "u-1",
		Channel:        "app_mobile",
		Role:           service.ModelRoleFast,
		EffortOverride: domain.EffortHigh,
	})
	if err != nil {
		t.Fatalf("erro ao resolver modelo: %v", err)
	}
	if res.Role != service.ModelRoleFast {
		t.Errorf("esperava Role='fast', obteve %q", res.Role)
	}
	if res.Effort != domain.EffortHigh {
		t.Errorf("esperava Effort='high' via EffortOverride, obteve %q", res.Effort)
	}
}
