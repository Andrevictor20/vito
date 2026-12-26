package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/ai/uiblocks"
)

// UIBlocksHandler expõe GET /api/v1/home/attention e POST /api/v1/blocks/{block_id}/action.
type UIBlocksHandler struct {
	store *uiblocks.Store
}

// NewUIBlocksHandler instancia o handler HTTP de UIBlocks.
func NewUIBlocksHandler(store *uiblocks.Store) *UIBlocksHandler {
	return &UIBlocksHandler{store: store}
}

// HomeAttention retorna { pulse, cards[] } (máx. 3 blocos pendentes).
func (h *UIBlocksHandler) HomeAttention(w http.ResponseWriter, r *http.Request) {
	if h == nil || h.store == nil {
		writeJSONError(w, http.StatusServiceUnavailable, "uiblocks store indisponível")
		return
	}
	userID := strings.TrimSpace(r.Header.Get("X-User-ID"))
	if uid, ok := r.Context().Value("user_id").(string); ok && strings.TrimSpace(uid) != "" {
		userID = strings.TrimSpace(uid)
	}
	if userID == "" {
		writeJSONError(w, http.StatusUnauthorized, "usuário não autenticado")
		return
	}
	resp, err := h.store.HomeAttention(r.Context(), userID, 0)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

type blockActionRequest struct {
	Action      string `json:"action"`       // "approve" | "dismiss" | "select"
	ResolvedVia string `json:"resolved_via"` // "app" | "voice" | "whatsapp" | "telegram"
}

// Action executa uma ação em um UIBlock de forma estritamente idempotente.
func (h *UIBlocksHandler) Action(w http.ResponseWriter, r *http.Request) {
	if h == nil || h.store == nil {
		writeJSONError(w, http.StatusServiceUnavailable, "uiblocks store indisponível")
		return
	}
	userID := strings.TrimSpace(r.Header.Get("X-User-ID"))
	if uid, ok := r.Context().Value("user_id").(string); ok && strings.TrimSpace(uid) != "" {
		userID = strings.TrimSpace(uid)
	}
	if userID == "" {
		writeJSONError(w, http.StatusUnauthorized, "usuário não autenticado")
		return
	}
	blockID := strings.TrimSpace(chi.URLParam(r, "block_id"))
	if blockID == "" {
		writeJSONError(w, http.StatusBadRequest, "block_id obrigatório")
		return
	}
	var req blockActionRequest
	_ = json.NewDecoder(r.Body).Decode(&req)
	via := strings.ToLower(strings.TrimSpace(req.ResolvedVia))
	if via == "" {
		via = "app"
	}
	finalStatus := uiblocks.StatusCompleted
	if strings.EqualFold(req.Action, "dismiss") || strings.EqualFold(req.Action, "cancel") {
		finalStatus = uiblocks.StatusDismissed
	}
	updated, err := h.store.ExecuteAction(r.Context(), userID, blockID, via, finalStatus, nil)
	if errors.Is(err, uiblocks.ErrAlreadyResolved) {
		writeJSONError(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(updated)
}

func writeJSONError(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
