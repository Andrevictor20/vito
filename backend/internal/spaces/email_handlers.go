package spaces

import (
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// HandleInviteByEmail envia um convite por e-mail para um participante externo sem app.
func (h *Handler) HandleInviteByEmail(w http.ResponseWriter, r *http.Request) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	slug := chi.URLParam(r, "slug")
	sp, err := h.store.GetBySlug(r.Context(), slug)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	if sp.OwnerID != uid {
		httpx.WriteJSONError(w, http.StatusForbidden, ErrForbidden.Error())
		return
	}
	var req struct {
		Email string `json:"email"`
		Name  string `json:"name"`
		Role  string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	email := strings.TrimSpace(req.Email)
	if !strings.Contains(email, "@") || !strings.Contains(email, ".") {
		httpx.WriteJSONError(w, http.StatusBadRequest, "e-mail inválido")
		return
	}
	link := PublicWebBaseURL() + "/s/" + sp.Slug
	subject := fmt.Sprintf("Convite: %s · Vito", sp.Title)
	textBody := fmt.Sprintf("Você foi convidado para participar de \"%s\".\nAcesse direto no navegador (sem baixar app): %s", sp.Title, link)
	htmlBody := fmt.Sprintf(
		`<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#efefef;color:#0a0a0a"><div style="background:#ffffff;border:1px solid #e6e6e6;border-radius:20px;padding:24px"><div style="font-weight:700;color:#595959;font-size:13px;margin-bottom:12px">vito</div><h2 style="margin:0 0 8px;font-size:20px">%s</h2><p style="margin:0 0 20px;color:#595959;font-size:14px">Participe em tempo real direto pelo navegador — sem precisar criar conta.</p><a href="%s" style="display:inline-block;background:#0a0a0a;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600;font-size:14px">Abrir colaboração</a></div></div>`,
		html.EscapeString(sp.Title),
		html.EscapeString(link),
	)
	sent := false
	if h.sendEmail != nil {
		if err := h.sendEmail(email, subject, htmlBody, textBody); err == nil {
			sent = true
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"sent": sent, "email": email, "url": link})
}

// HandleRemindParticipants envia lembretes para convidados com e-mail registrado na colaboração.
func (h *Handler) HandleRemindParticipants(w http.ResponseWriter, r *http.Request) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	slug := chi.URLParam(r, "slug")
	sp, err := h.store.GetBySlug(r.Context(), slug)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	if sp.OwnerID != uid {
		httpx.WriteJSONError(w, http.StatusForbidden, ErrForbidden.Error())
		return
	}
	link := PublicWebBaseURL() + "/s/" + sp.Slug
	subject := fmt.Sprintf("Lembrete: %s · Vito", sp.Title)
	textBody := fmt.Sprintf("Sua resposta ainda faz diferença em \"%s\". Acesse: %s", sp.Title, link)
	htmlBody := fmt.Sprintf(
		`<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#efefef;color:#0a0a0a"><div style="background:#ffffff;border:1px solid #e6e6e6;border-radius:20px;padding:24px"><div style="font-weight:700;color:#595959;font-size:13px;margin-bottom:12px">vito</div><h2 style="margin:0 0 8px;font-size:20px">Lembrete: %s</h2><p style="margin:0 0 20px;color:#595959;font-size:14px">Ainda dá tempo de responder.</p><a href="%s" style="display:inline-block;background:#0a0a0a;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600;font-size:14px">Responder agora</a></div></div>`,
		html.EscapeString(sp.Title),
		html.EscapeString(link),
	)
	reminded := 0
	if h.sendEmail != nil {
		for _, m := range sp.Members {
			if strings.TrimSpace(m.GuestEmail) != "" {
				if err := h.sendEmail(m.GuestEmail, subject, htmlBody, textBody); err == nil {
					reminded++
				}
			}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"reminded": reminded})
}
