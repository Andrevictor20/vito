package adkengine

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai/sandbox"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

type stubToolset struct {
	name    domain.ToolsetName
	isWrite bool
}

func (s stubToolset) Name() domain.ToolsetName { return s.name }
func (s stubToolset) Description() string      { return string(s.name) }
func (s stubToolset) IsWriteOperation(_ string, _ json.RawMessage) (bool, bool, map[string]any) {
	return s.isWrite, false, map[string]any{"title": "stub"}
}
func (s stubToolset) Execute(_ context.Context, _ *domain.ToolExecutionContext, op string, _ json.RawMessage) (*domain.ToolExecutionResult, error) {
	return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: op}, nil
}

func TestM7_MultimodalAttachmentsAndBoletoExtraction(t *testing.T) {
	pdfB64 := base64.StdEncoding.EncodeToString([]byte("%PDF-1.4 sample"))
	oggB64 := base64.StdEncoding.EncodeToString([]byte("OggS-audio-data"))
	badB64 := base64.StdEncoding.EncodeToString([]byte("#!/bin/sh\nrm -rf /"))

	req := domain.UnifiedAssistantRequest{
		Message: "Analisa essa fatura e esse áudio",
		Attachments: []domain.AssistantAttachment{
			{
				Filename:    "fatura.pdf",
				MimeType:    "application/pdf",
				DataB64:     pdfB64,
				TextExtract: "Pagamento boleto 23793.81284 60000.000004 30000.000403 3 13000000078000",
			},
			{
				Filename: "recado.ogg",
				MimeType: "audio/ogg",
				DataB64:  oggB64,
			},
			{
				Filename: "malware.sh",
				MimeType: "application/x-sh",
				DataB64:  badB64,
			},
		},
	}

	content, insights := buildUserGenaiContent(req)
	if content == nil || len(content.Parts) < 4 {
		t.Fatalf("esperava texto + texto extraído + PDF + áudio, obteve %d partes", len(content.Parts))
	}
	if !strings.Contains(insights, "R$ 780.00") {
		t.Fatalf("esperava extração determinística do boleto na fatura, obteve: %q", insights)
	}
	for _, p := range content.Parts {
		if p.InlineData != nil && p.InlineData.MIMEType == "application/x-sh" {
			t.Fatalf("MIME não permitido não deveria ser anexado")
		}
	}
}

func TestM7_TopologySandboxResearchAndMCPHITL(t *testing.T) {
	reg := toolsets.NewToolsetsRegistry()
	reg.Register(sandbox.NewSandboxToolset(sandbox.DefaultConfig()))
	reg.Register(stubToolset{name: domain.ToolsetWebSearch})
	reg.Register(stubToolset{name: domain.ToolsetBrowserAutomation})
	reg.Register(stubToolset{name: domain.ToolsetConnectedAppsHub, isWrite: true})

	bridge := NewToolsetBridge(reg)
	llm := &mockServerLLM{}
	topo, err := BuildAgentTopology(llm, bridge)
	if err != nil || topo == nil {
		t.Fatalf("falha ao montar topologia: %v", err)
	}

	// Garante que SelectToolsForTurn inclui sandbox_* em consultas tabulares/cálculos
	tools := SelectToolsForTurn(bridge, "analise esse csv e calcule os juros", 10)
	foundSandbox := false
	for _, tl := range tools {
		if strings.Contains(tl.Name(), "sandbox") {
			foundSandbox = true
		}
	}
	if !foundSandbox {
		t.Fatalf("esperava code_sandbox selecionado para consulta de CSV/cálculo")
	}

	// Garante que MCP (connected_apps_hub) em escrita passa pelo ScopeGuard (HITL obrigatório)
	guard := service.NewMemoryScopeGuard()
	ts, ok := reg.Get(domain.ToolsetConnectedAppsHub)
	if !ok {
		t.Fatalf("ToolsetConnectedAppsHub não registrado")
	}
	isWrite, _, _ := ts.IsWriteOperation("mcp_write", nil)
	allowed, _ := guard.CanExecute(context.Background(), &domain.ToolExecutionContext{
		UserID:        "u1",
		AutonomyLevel: "assisted",
	}, "mcp_write", isWrite)
	if allowed {
		t.Fatalf("ação de escrita MCP não pode ignorar confirmação HITL")
	}
}
