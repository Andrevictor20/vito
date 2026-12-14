package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

type captureMultimodalEngine struct {
	lastReq domain.UnifiedAssistantRequest
}

func (e *captureMultimodalEngine) Run(_ context.Context, req domain.UnifiedAssistantRequest) (*domain.UnifiedAssistantResponse, error) {
	e.lastReq = req
	return &domain.UnifiedAssistantResponse{
		ThreadID: "th-mm",
		TurnID:   "turn-mm",
		Text:     "Arquivo analisado.",
	}, nil
}

func (e *captureMultimodalEngine) RunStream(ctx context.Context, req domain.UnifiedAssistantRequest, _ func(ai.StreamDelta) error) (*domain.UnifiedAssistantResponse, error) {
	return e.Run(ctx, req)
}

type mockBgTaskLister struct {
	tasks []map[string]any
}

func (m *mockBgTaskLister) ListUserTasks(_ string) any {
	return m.tasks
}

func TestEtapa2_VisionChatRoutesPDFMultipartToAttachments(t *testing.T) {
	eng := &captureMultimodalEngine{}
	h := NewAssistantStreamHandler(eng)

	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, err := mw.CreateFormFile("file", "fatura.pdf")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	_, _ = fw.Write([]byte("%PDF-1.4 fatura"))
	_ = mw.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/v1/assistant/vision", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, "u-mm-1"))
	rec := httptest.NewRecorder()

	h.VisionChat(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200, obteve %d (%s)", rec.Code, rec.Body.String())
	}
	if eng.lastReq.ImageB64 != "" {
		t.Fatalf("PDF não deveria ir em ImageB64")
	}
	if len(eng.lastReq.Attachments) != 1 || eng.lastReq.Attachments[0].MimeType != "application/pdf" {
		t.Fatalf("esperava Attachment application/pdf, obteve %+v", eng.lastReq.Attachments)
	}
}

func TestEtapa2_ListBackgroundTasksEndpoint(t *testing.T) {
	h := NewAssistantStreamHandler(&captureMultimodalEngine{})
	h.SetBackgroundTasks(&mockBgTaskLister{
		tasks: []map[string]any{{"id": "bg-1", "title": "Deep Research", "status": "running"}},
	})

	req := httptest.NewRequest(http.MethodGet, "/api/v1/assistant/tasks", nil)
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserIDKey, "u-mm-1"))
	rec := httptest.NewRecorder()

	h.ListBackgroundTasks(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("esperava 200, obteve %d", rec.Code)
	}
	var payload struct {
		Tasks []map[string]any `json:"tasks"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("JSON inválido: %v", err)
	}
	if len(payload.Tasks) != 1 || payload.Tasks[0]["id"] != "bg-1" {
		t.Fatalf("lista inesperada: %+v", payload.Tasks)
	}
}
