package adkengine

import (
	"strings"
	"testing"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"
)

func TestAC01_BeforeModelPreservesSubAgentInstruction(t *testing.T) {
	req := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			SystemInstruction: &genai.Content{
				Role: "system",
				Parts: []*genai.Part{
					genai.NewPartFromText("Você é o especialista vito_routine_agent. Use transfer_to_agent quando necessário."),
				},
			},
		},
		Contents: []*genai.Content{
			genai.NewContentFromText("Listar minha agenda de hoje", genai.RoleUser),
		},
	}

	ApplyBeforeModelConfig(req, "app_mobile", "auto", "STATIC_VITO_PERSONA", "VOLATILE_CONTEXT_NOW")

	if req.Config == nil || req.Config.SystemInstruction == nil {
		t.Fatal("esperava SystemInstruction preenchida")
	}
	parts := req.Config.SystemInstruction.Parts
	if len(parts) != 2 {
		t.Fatalf("esperava 2 partes (static + subagent), obteve %d", len(parts))
	}
	if parts[0].Text != "STATIC_VITO_PERSONA" {
		t.Errorf("prefixo estático esperado na posição 0, obteve %q", parts[0].Text)
	}
	if !strings.Contains(parts[1].Text, "vito_routine_agent") || !strings.Contains(parts[1].Text, "transfer_to_agent") {
		t.Errorf("instrução do sub-agente e transfer_to_agent deveriam estar preservadas na posição 1, obteve %q", parts[1].Text)
	}
	if len(req.Contents) != 2 {
		t.Fatalf("esperava 2 conteúdos (user + contexto do turno), obteve %d", len(req.Contents))
	}
	last := req.Contents[len(req.Contents)-1]
	if last.Role != genai.RoleUser || len(last.Parts) != 1 || last.Parts[0].Text != "[CONTEXTO DO TURNO]\nVOLATILE_CONTEXT_NOW" {
		t.Errorf("contexto volátil inesperado no final de Contents: %+v", last)
	}
}
