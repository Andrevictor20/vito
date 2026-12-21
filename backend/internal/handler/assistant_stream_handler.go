package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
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
	engine       service.AssistantEngine
	transcriber  aivoice.AudioTranscriber
	ttsService   aivoice.TTSService
	bgTasks      BackgroundTaskLister
	pushNotifier AssistantPushNotifier
	turnTracker  *activeTurnTracker
}

// NewAssistantStreamHandler cria o handler.
func NewAssistantStreamHandler(engine service.AssistantEngine) *AssistantStreamHandler {
	return &AssistantStreamHandler{
		engine:      engine,
		turnTracker: newActiveTurnTracker(),
	}
}

// SetPushNotifier conecta o serviço de push notifications para avisar o usuário quando um turno concluir em background.
func (h *AssistantStreamHandler) SetPushNotifier(n AssistantPushNotifier) {
	h.pushNotifier = n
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
	var clientClosed bool
	doneHB := make(chan struct{})
	defer func() {
		writeMu.Lock()
		clientClosed = true
		writeMu.Unlock()
		close(doneHB)
	}()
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
				if !clientClosed {
					_, _ = fmt.Fprint(w, ": keepalive\n\n")
					flusher.Flush()
				}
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
		if clientClosed {
			return fmt.Errorf("client disconnected")
		}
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

	// Executa o turno em contexto desacoplado do socket HTTP: se o usuário sair do app
	// ("Software caused connection abort"), o Vito conclui em segundo plano, salva no banco
	// e envia push notification avisando que a resposta está pronta.
	var disconnected atomic.Bool
	threadID := strings.TrimSpace(req.ThreadID)
	if h.turnTracker != nil {
		h.turnTracker.markRunning(userID, threadID)
	}

	safeOnDelta := func(delta ai.StreamDelta) error {
		if disconnected.Load() {
			return nil
		}
		if err := onDelta(delta); err != nil {
			disconnected.Store(true)
			return nil
		}
		return nil
	}

	bgCtx, bgCancel := context.WithTimeout(context.WithoutCancel(r.Context()), 3*time.Minute)
	type runOutcome struct {
		resp *domain.UnifiedAssistantResponse
		err  error
	}
	outcomeCh := make(chan runOutcome, 1)

	go func() {
		defer bgCancel()
		resp, err := h.engine.RunStream(bgCtx, req, safeOnDelta)
		if err != nil {
			friendly := ai.FriendlyAIMessage(ai.ClassifyAIError(err))
			if h.turnTracker != nil {
				h.turnTracker.markError(userID, threadID, friendly)
			}
			if disconnected.Load() && h.pushNotifier != nil {
				_, _ = h.pushNotifier.SendPushToUser(
					userID,
					"Vito encontrou uma instabilidade",
					truncatePushPreview(friendly, 110),
					"normal",
					map[string]interface{}{"type": "chat_turn_done", "thread_id": threadID, "status": "error"},
				)
			}
			outcomeCh <- runOutcome{err: err}
			return
		}
		if h.turnTracker != nil {
			h.turnTracker.markDone(userID, threadID, resp)
		}
		if disconnected.Load() && h.pushNotifier != nil {
			preview := resp.Text
			if preview == "" {
				preview = resp.Reply
			}
			if preview == "" {
				preview = resp.Message
			}
			_, _ = h.pushNotifier.SendPushToUser(
				userID,
				"Vito terminou sua resposta",
				truncatePushPreview(preview, 110),
				"high",
				map[string]interface{}{"type": "chat_turn_done", "thread_id": threadID, "status": "done"},
			)
		}
		outcomeCh <- runOutcome{resp: resp}
	}()

	select {
	case <-r.Context().Done():
		disconnected.Store(true)
		log.Printf("📱 [AssistantStreamHandler] Cliente desconectou (thread=%s); continuando turno em segundo plano.", threadID)
		return
	case res := <-outcomeCh:
		if res.err != nil {
			log.Printf("❌ [AssistantStreamHandler] Erro no stream: %v", res.err)
			friendly := ai.FriendlyAIMessage(ai.ClassifyAIError(res.err))
			writeMu.Lock()
			_, _ = fmt.Fprintf(w, "event: error\ndata: %s\n\n", friendly)
			flusher.Flush()
			writeMu.Unlock()
			return
		}
		finalBytes, _ := json.Marshal(res.resp)
		writeMu.Lock()
		_, _ = fmt.Fprintf(w, "event: done\ndata: %s\n\n", finalBytes)
		flusher.Flush()
		writeMu.Unlock()
	}
}

// TurnStatus retorna o estado do último turno de uma thread para retomada automática após voltar do background.
func (h *AssistantStreamHandler) TurnStatus(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	threadID := strings.TrimSpace(r.URL.Query().Get("thread_id"))
	if h.turnTracker == nil || threadID == "" {
		httpx.WriteJSON(w, http.StatusOK, ActiveChatTurnStatus{Status: "idle", ThreadID: threadID})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, h.turnTracker.get(userID, threadID))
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
