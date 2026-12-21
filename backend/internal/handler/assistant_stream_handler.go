package handler

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	aivoice "github.com/andrevmp/vito/backend/internal/ai/voice"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"github.com/andrevmp/vito/backend/internal/service"
)

// BackgroundTaskLister expõe tarefas assíncronas em background por usuário sem acoplar o pacote handler ao motor ADK.
type BackgroundTaskLister interface {
	ListUserTasks(userID string) any
}

// AssistantStreamHandler expõe os endpoints unificados REST, SSE e multimodais para o motor ADK.
type AssistantStreamHandler struct {
	engine      service.AssistantEngine
	transcriber aivoice.AudioTranscriber
	ttsService  aivoice.TTSService
	bgTasks     BackgroundTaskLister
}

// NewAssistantStreamHandler cria o handler.
func NewAssistantStreamHandler(engine service.AssistantEngine) *AssistantStreamHandler {
	return &AssistantStreamHandler{engine: engine}
}

// SetBackgroundTasks conecta o listador de tarefas em background para consulta via HTTP.
func (h *AssistantStreamHandler) SetBackgroundTasks(lister BackgroundTaskLister) {
	h.bgTasks = lister
}

// SetTranscriber configura o transcritor Whisper para áudio.
func (h *AssistantStreamHandler) SetTranscriber(t aivoice.AudioTranscriber) {
	h.transcriber = t
}

// SetTTSService configura o serviço de síntese de voz (Gemini TTS + fallback neural) para respostas de áudio inline.
func (h *AssistantStreamHandler) SetTTSService(tts aivoice.TTSService) {
	h.ttsService = tts
}

// Chat lida com requisições síncronas REST.
func (h *AssistantStreamHandler) Chat(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}

	var req domain.UnifiedAssistantRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload JSON inválido")
		return
	}
	req.UserID = userID

	if h.engine == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "motor ADK v2 não configurado")
		return
	}
	resp, err := h.engine.Run(r.Context(), req)
	if err != nil {
		log.Printf("❌ [AssistantStreamHandler] Erro no motor ADK: %v", err)
		friendly := ai.FriendlyAIMessage(ai.ClassifyAIError(err))
		httpx.WriteJSON(w, http.StatusOK, map[string]any{
			"reply":   friendly,
			"message": friendly,
			"text":    friendly,
			"error":   friendly,
		})
		return
	}

	httpx.WriteJSON(w, http.StatusOK, resp)
}

// Stream lida com Server-Sent Events (SSE) para streaming em tempo real no Mobile e Desktop.
func (h *AssistantStreamHandler) Stream(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "streaming não suportado pelo servidor")
		return
	}

	var req domain.UnifiedAssistantRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload JSON inválido")
		return
	}
	req.UserID = userID

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	flusher.Flush()

	var writeMu sync.Mutex
	doneHB := make(chan struct{})
	defer close(doneHB)
	go func() {
		ticker := time.NewTicker(10 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-doneHB:
				return
			case <-r.Context().Done():
				return
			case <-ticker.C:
				writeMu.Lock()
				_, _ = fmt.Fprint(w, ": keepalive\n\n")
				flusher.Flush()
				writeMu.Unlock()
			}
		}
	}()

	onDelta := func(delta ai.StreamDelta) error {
		deltaBytes, err := json.Marshal(delta)
		if err != nil {
			return err
		}
		writeMu.Lock()
		defer writeMu.Unlock()
		_, err = fmt.Fprintf(w, "data: %s\n\n", deltaBytes)
		if err != nil {
			return err
		}
		flusher.Flush()
		return nil
	}

	if h.engine == nil {
		writeMu.Lock()
		_, _ = fmt.Fprintf(w, "event: error\ndata: motor ADK v2 não configurado\n\n")
		flusher.Flush()
		writeMu.Unlock()
		return
	}
	resp, err := h.engine.RunStream(r.Context(), req, onDelta)
	if err != nil {
		log.Printf("❌ [AssistantStreamHandler] Erro no stream: %v", err)
		friendly := ai.FriendlyAIMessage(ai.ClassifyAIError(err))
		writeMu.Lock()
		_, _ = fmt.Fprintf(w, "event: error\ndata: %s\n\n", friendly)
		flusher.Flush()
		writeMu.Unlock()
		return
	}

	finalBytes, _ := json.Marshal(resp)
	writeMu.Lock()
	_, _ = fmt.Fprintf(w, "event: done\ndata: %s\n\n", finalBytes)
	flusher.Flush()
	writeMu.Unlock()
}

// Confirm executa a confirmação de uma ação pendente pelo ID.
func (h *AssistantStreamHandler) Confirm(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}

	var body struct {
		PendingID     string         `json:"pending_id"`
		Reject        bool           `json:"reject,omitempty"`
		Reason        string         `json:"reason,omitempty"`
		ThreadID      string         `json:"thread_id,omitempty"`
		ConfirmInputs map[string]any `json:"confirm_inputs,omitempty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.PendingID == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "pending_id obrigatório")
		return
	}

	req := domain.UnifiedAssistantRequest{
		UserID:        userID,
		ThreadID:      strings.TrimSpace(body.ThreadID),
		Message:       strings.TrimSpace(body.Reason),
		ConfirmInputs: body.ConfirmInputs,
	}
	if body.Reject {
		req.RejectPendingID = body.PendingID
		if req.Message == "" {
			req.Message = "cancelar"
		}
	} else {
		req.ConfirmPendingID = body.PendingID
	}

	if h.engine == nil {
		httpx.WriteJSONError(w, http.StatusServiceUnavailable, "motor ADK v2 não configurado")
		return
	}
	resp, err := h.engine.Run(r.Context(), req)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}

	httpx.WriteJSON(w, http.StatusOK, resp)
}

// ListBackgroundTasks retorna o estado e progresso das tarefas longas em segundo plano do usuário.
func (h *AssistantStreamHandler) ListBackgroundTasks(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if h.bgTasks == nil {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"tasks": []any{}})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"tasks": h.bgTasks.ListUserTasks(userID)})
}
