package handler

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

const maxAvatarBytes = 1 << 20 // 1 MB

// AvatarHandler gerencia upload, remoção e entrega pública de foto de perfil.
type AvatarHandler struct {
	db *sql.DB
}

// NewAvatarHandler cria o handler de avatar do usuário.
func NewAvatarHandler(db *sql.DB) *AvatarHandler {
	return &AvatarHandler{db: db}
}

// RegisterPublicRoutes registra a rota pública de leitura do avatar.
func (h *AvatarHandler) RegisterPublicRoutes(r chi.Router) {
	if h == nil {
		return
	}
	r.Get("/public/avatars/{userID}", h.GetPublicAvatar)
}

// RegisterProtectedRoutes registra as rotas autenticadas de upload e remoção de avatar.
func (h *AvatarHandler) RegisterProtectedRoutes(r chi.Router) {
	if h == nil {
		return
	}
	r.Post("/auth/avatar", h.UploadAvatar)
	r.Delete("/auth/avatar", h.DeleteAvatar)
}

// UploadAvatar recebe uma imagem (multipart "avatar" ou body binário <= 1MB) e persiste em user_avatars.
func (h *AvatarHandler) UploadAvatar(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if h.db == nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "banco indisponível")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxAvatarBytes+4096)

	var data []byte
	var err error
	ctHeader := strings.ToLower(r.Header.Get("Content-Type"))
	if strings.HasPrefix(ctHeader, "multipart/form-data") {
		if err := r.ParseMultipartForm(maxAvatarBytes + 4096); err != nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, "arquivo inválido ou maior que 1 MB")
			return
		}
		file, _, err := r.FormFile("avatar")
		if err != nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, "campo 'avatar' obrigatório")
			return
		}
		defer file.Close()
		data, err = io.ReadAll(io.LimitReader(file, maxAvatarBytes+1))
		if err != nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, "erro ao ler imagem")
			return
		}
	} else {
		data, err = io.ReadAll(io.LimitReader(r.Body, maxAvatarBytes+1))
		if err != nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, "erro ao ler imagem")
			return
		}
	}

	if len(data) == 0 {
		httpx.WriteJSONError(w, http.StatusBadRequest, "imagem vazia")
		return
	}
	if len(data) > maxAvatarBytes {
		httpx.WriteJSONError(w, http.StatusRequestEntityTooLarge, "imagem excede o limite de 1 MB")
		return
	}

	mimeType := http.DetectContentType(data)
	switch mimeType {
	case "image/jpeg", "image/png", "image/webp":
	default:
		httpx.WriteJSONError(w, http.StatusUnsupportedMediaType, "formato não suportado (use JPEG, PNG ou WebP)")
		return
	}

	now := time.Now().UTC()
	avatarURL := fmt.Sprintf("/api/v1/public/avatars/%s?v=%d", userID, now.Unix())

	if err := database.ExecuteQueuedWrite(r.Context(), func() error {
		_, err := h.db.ExecContext(r.Context(), `
			INSERT INTO user_avatars (user_id, content_type, data, updated_at)
			VALUES (?, ?, ?, ?)
			ON CONFLICT(user_id) DO UPDATE SET
				content_type = excluded.content_type,
				data = excluded.data,
				updated_at = excluded.updated_at
		`, userID, mimeType, data, now)
		if err != nil {
			return err
		}
		_, _ = h.db.ExecContext(r.Context(), `
			UPDATE user_profiles SET avatar_url = ?, updated_at = ? WHERE user_id = ?
		`, avatarURL, now.Format(time.RFC3339), userID)
		return nil
	}); err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao salvar avatar")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{
		"avatar_url": avatarURL,
	})
}

// DeleteAvatar remove a foto de perfil do usuário.
func (h *AvatarHandler) DeleteAvatar(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(userID) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	if h.db == nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "banco indisponível")
		return
	}

	now := time.Now().UTC()
	if err := database.ExecuteQueuedWrite(r.Context(), func() error {
		if _, err := h.db.ExecContext(r.Context(), `DELETE FROM user_avatars WHERE user_id = ?`, userID); err != nil {
			return err
		}
		_, _ = h.db.ExecContext(r.Context(), `
			UPDATE user_profiles SET avatar_url = '', updated_at = ? WHERE user_id = ?
		`, now.Format(time.RFC3339), userID)
		return nil
	}); err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "erro ao remover avatar")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// GetPublicAvatar serve a imagem de perfil do usuário com cache público.
func (h *AvatarHandler) GetPublicAvatar(w http.ResponseWriter, r *http.Request) {
	userID := strings.TrimSpace(chi.URLParam(r, "userID"))
	if userID == "" || h.db == nil {
		http.NotFound(w, r)
		return
	}

	var contentType string
	var data []byte
	err := h.db.QueryRowContext(r.Context(), `
		SELECT content_type, data FROM user_avatars WHERE user_id = ?
	`, userID).Scan(&contentType, &data)
	if err != nil || len(data) == 0 {
		http.NotFound(w, r)
		return
	}

	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}
