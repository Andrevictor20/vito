package mcpserver

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
)

type mockAssistantEngine struct {
	lastReq domain.UnifiedAssistantRequest
	resp    *domain.UnifiedAssistantResponse
	err     error
}

func (m *mockAssistantEngine) Run(_ context.Context, req domain.UnifiedAssistantRequest) (*domain.UnifiedAssistantResponse, error) {
	m.lastReq = req
	if m.err != nil {
		return nil, m.err
	}
	return m.resp, nil
}

func (m *mockAssistantEngine) RunStream(ctx context.Context, req domain.UnifiedAssistantRequest, _ func(ai.StreamDelta) error) (*domain.UnifiedAssistantResponse, error) {
	return m.Run(ctx, req)
}

func TestRespondBlock_ConfirmsAndCancelsViaEngine(t *testing.T) {
	eng := &mockAssistantEngine{
		resp: &domain.UnifiedAssistantResponse{
			Reply: "Ação executada com sucesso.",
			Cards: []domain.ChatCard{{ID: "c-1", Title: "Ok"}},
		},
	}
	srv := &Server{cfg: Config{Engine: eng}}
	tok := &AuthTokenInfo{UserID: "u-1", Scopes: []string{"confirm:explicit"}}

	rawConfirm, _ := json.Marshal(map[string]any{
		"block_id":  "blk-123",
		"option_id": "opt-1",
		"decision":  "confirm",
	})
	res, isErr := srv.callTool(context.Background(), tok, "vito_respond_block", rawConfirm)
	if isErr {
		t.Fatalf("esperava sucesso na confirmação, obteve erro: %v", res)
	}
	if eng.lastReq.ConfirmPendingID != "blk-123" || eng.lastReq.RejectPendingID != "" {
		t.Fatalf("esperava ConfirmPendingID=blk-123, obteve %+v", eng.lastReq)
	}
	if res["status"] != "executed" || res["reply"] != "Ação executada com sucesso." {
		t.Fatalf("resposta inesperada na confirmação: %+v", res)
	}

	eng.resp = &domain.UnifiedAssistantResponse{Reply: "Ação cancelada."}
	rawReject, _ := json.Marshal(map[string]any{
		"block_id": "blk-456",
		"decision": "cancelar",
	})
	resCancel, isErr := srv.callTool(context.Background(), tok, "vito_respond_block", rawReject)
	if isErr {
		t.Fatalf("esperava sucesso no cancelamento, obteve erro: %v", resCancel)
	}
	if eng.lastReq.RejectPendingID != "blk-456" || eng.lastReq.ConfirmPendingID != "" {
		t.Fatalf("esperava RejectPendingID=blk-456, obteve %+v", eng.lastReq)
	}
	if resCancel["status"] != "cancelled" || resCancel["reply"] != "Ação cancelada." {
		t.Fatalf("resposta inesperada no cancelamento: %+v", resCancel)
	}
}
