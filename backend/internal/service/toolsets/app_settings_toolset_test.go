package toolsets

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type stubAISettingsRepo struct {
	saved *domain.AISettings
}

func (s *stubAISettingsRepo) GetSettings(userID string) (*domain.AISettings, error) {
	if s.saved != nil {
		return s.saved, nil
	}
	return domain.DefaultAISettings(userID), nil
}
func (s *stubAISettingsRepo) UpsertSettings(settings *domain.AISettings) error {
	s.saved = settings
	return nil
}
func (s *stubAISettingsRepo) GetPreferences(_ context.Context, _ string) (*domain.AIPreferences, error) {
	return &domain.AIPreferences{}, nil
}
func (s *stubAISettingsRepo) UpdatePreferences(_ context.Context, _, _, _ string) error {
	return nil
}
func (s *stubAISettingsRepo) ClearProviderPrefs(_ context.Context, _, _ string) error {
	return nil
}

func TestAppSettingsToolset_ThemeAndMascot(t *testing.T) {
	repo := &stubAISettingsRepo{}
	ts := NewAppSettingsToolset(repo, nil)
	execCtx := &domain.ToolExecutionContext{UserID: "u1"}

	resTheme, err := ts.Execute(context.Background(), execCtx, "set_theme", json.RawMessage(`{"theme":"escuro"}`))
	if err != nil || resTheme.Status != "COMPLETED" || len(resTheme.Cards) != 1 {
		t.Fatalf("set_theme falhou: %+v err=%v", resTheme, err)
	}
	if resTheme.Cards[0].Data["value"] != "dark" {
		t.Fatalf("esperava tema dark, obteve %v", resTheme.Cards[0].Data["value"])
	}

	resSkin, err := ts.Execute(context.Background(), execCtx, "set_mascot_skin", json.RawMessage(`{"preset":"noir"}`))
	if err != nil || resSkin.Status != "COMPLETED" {
		t.Fatalf("set_mascot_skin falhou: %+v err=%v", resSkin, err)
	}
	if repo.saved == nil || repo.saved.MascotSkinJSON == "" {
		t.Fatalf("esperava MascotSkinJSON salvo no repositório")
	}

	isWrite, alwaysAsk, _ := ts.IsWriteOperation("disconnect_integration", json.RawMessage(`{"app_id":"gmail"}`))
	if !isWrite || !alwaysAsk {
		t.Fatalf("disconnect_integration deve sempre exigir confirmação")
	}
}

func TestAppSettingsToolset_ExtraOperations(t *testing.T) {
	aiRepo := &stubAISettingsRepo{}
	ts := NewAppSettingsToolset(aiRepo, nil)
	execCtx := &domain.ToolExecutionContext{UserID: "u1"}

	// Cor individual do mascote em PT-BR
	resColor, err := ts.Execute(context.Background(), execCtx, "set_mascot_color", json.RawMessage(`{"part":"gravata","color":"azul"}`))
	if err != nil || resColor.Status != "COMPLETED" {
		t.Fatalf("set_mascot_color falhou: %+v err=%v", resColor, err)
	}
	if aiRepo.saved == nil || !contains(aiRepo.saved.MascotSkinJSON, `"bowtie":"#0369A1"`) {
		t.Fatalf("esperava gravata azul salva, obteve %+v", aiRepo.saved)
	}

	// Preferências de IA
	resAI, err := ts.Execute(context.Background(), execCtx, "set_ai_settings", json.RawMessage(`{"autonomy_mode":"proactive","emoji_policy":"none","response_length":"short"}`))
	if err != nil || resAI.Status != "COMPLETED" {
		t.Fatalf("set_ai_settings falhou: %+v err=%v", resAI, err)
	}
	if aiRepo.saved.AutonomyMode != domain.AutonomyModeProactive || aiRepo.saved.EmojiPolicy != "none" || aiRepo.saved.ResponseLength != "short" {
		t.Fatalf("preferências de IA não salvas: %+v", aiRepo.saved)
	}

	// Exportação LGPD via card
	resExp, err := ts.Execute(context.Background(), execCtx, "export_data", json.RawMessage(`{}`))
	if err != nil || resExp.Status != "COMPLETED" || len(resExp.Cards) != 1 || resExp.Cards[0].Data["action"] != "export_data" {
		t.Fatalf("export_data falhou: %+v err=%v", resExp, err)
	}
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || len(sub) == 0 || (len(s) > 0 && findSub(s, sub)))
}

func findSub(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}
