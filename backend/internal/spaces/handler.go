package spaces

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

const guestCookiePrefix = "vito_space_guest_"

// SpaceMailer envia e-mails transacionais de convite/lembrete para convidados sem app.
type SpaceMailer func(toEmail, subject, htmlBody, textBody string) error

// Handler expõe as rotas públicas (/s/{slug}) e de API (/api/v1/spaces/*).
type Handler struct {
	store               *Store
	resolveUserID       func(r *http.Request) string
	resolveMemberHandle func(r *http.Request, ownerID, handle string) (string, error)
	turnstileValidate   func(r *http.Request, token string) (bool, error)
	turnstileSiteKey    string
	sendEmail           SpaceMailer
}

// SetSpaceMailer conecta o EmailService para convites e lembretes por e-mail.
func (h *Handler) SetSpaceMailer(fn SpaceMailer) {
	h.sendEmail = fn
}

// SetMemberHandleResolver conecta a resolução @handle -> user_id (ex.: via network.Store).
func (h *Handler) SetMemberHandleResolver(fn func(r *http.Request, ownerID, handle string) (string, error)) {
	h.resolveMemberHandle = fn
}

// SetTurnstileSiteKey define a sitekey pública do widget Cloudflare Turnstile no host /s/{slug}.
func (h *Handler) SetTurnstileSiteKey(siteKey string) {
	h.turnstileSiteKey = strings.TrimSpace(siteKey)
}

// SetTurnstileValidator conecta verificação anti-bot Cloudflare Turnstile em guest-join.
func (h *Handler) SetTurnstileValidator(fn func(r *http.Request, token string) (bool, error)) {
	h.turnstileValidate = fn
}

// NewHandler instancia o handler HTTP de Spaces.
func NewHandler(store *Store) *Handler {
	return &Handler{store: store}
}

// SetOptionalUserResolver permite extrair userID de Bearer JWT em rotas híbridas (owner + convidado cookie).
func (h *Handler) SetOptionalUserResolver(fn func(r *http.Request) string) {
	h.resolveUserID = fn
}

func (h *Handler) optionalUserID(r *http.Request) string {
	if uid, ok := middleware.UserIDFromContext(r.Context()); ok && strings.TrimSpace(uid) != "" {
		return uid
	}
	if h.resolveUserID != nil {
		return strings.TrimSpace(h.resolveUserID(r))
	}
	return ""
}

// RegisterPublicRoutes registra Host web, .ics, guest-join, ops, events (SSE) e ask (suporta cookie convidado).
func (h *Handler) RegisterPublicRoutes(r chi.Router) {
	r.Get("/s/{slug}", h.HandleHostPage)
	r.Get("/s/{slug}/ics", h.HandleICS)
	r.Post("/api/v1/spaces/{slug}/guest-join", h.HandleGuestJoin)
	r.Post("/api/v1/spaces/{slug}/ops", h.HandleApplyOp)
	r.Get("/api/v1/spaces/{slug}/events", h.HandleSSE)
	r.Post("/api/v1/spaces/{slug}/ask", h.HandleAskVito)
}

// RegisterProtectedRoutes registra criação e listagem de colaborações do usuário autenticado.
func (h *Handler) RegisterProtectedRoutes(r chi.Router) {
	r.Route("/spaces", func(sr chi.Router) {
		sr.Get("/", h.HandleList)
		sr.Post("/", h.HandleCreate)
		sr.Get("/{slug}", h.HandleGet)
		sr.Delete("/{slug}", h.HandleDeleteSpace)
		sr.Put("/{slug}/code", h.HandleUpdateCode)
		sr.Post("/{slug}/members", h.HandleAddMember)
		sr.Delete("/{slug}/members/{memberID}", h.HandleRemoveMember)
		sr.Post("/{slug}/invite-email", h.HandleInviteByEmail)
		sr.Post("/{slug}/remind", h.HandleRemindParticipants)
	})
}

func (h *Handler) guestCookieName(slug string) string {
	return guestCookiePrefix + slug
}

func (h *Handler) guestTokenFromRequest(r *http.Request, slug string) string {
	if c, err := r.Cookie(h.guestCookieName(slug)); err == nil && c.Value != "" {
		return c.Value
	}
	return strings.TrimSpace(r.Header.Get("X-Vito-Guest-Token"))
}

func (h *Handler) HandleHostPage(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	sp, err := h.store.GetBySlug(r.Context(), slug)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	hasGuest := h.guestTokenFromRequest(r, slug) != ""
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	csp := "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'self'"
	if h.turnstileSiteKey != "" {
		csp = "default-src 'self'; script-src 'unsafe-inline' https://challenges.cloudflare.com; style-src 'unsafe-inline'; frame-src https://challenges.cloudflare.com; connect-src 'self'; frame-ancestors 'self'"
	}
	w.Header().Set("Content-Security-Policy", csp)
	_, _ = w.Write([]byte(RenderHostHTML(sp, hasGuest, h.turnstileSiteKey)))
}

func (h *Handler) HandleICS(w http.ResponseWriter, r *http.Request) {
	sp, err := h.store.GetBySlug(r.Context(), chi.URLParam(r, "slug"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/calendar; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+sp.Slug+`.ics"`)
	_, _ = w.Write([]byte(RenderICS(sp)))
}

func (h *Handler) HandleList(w http.ResponseWriter, r *http.Request) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	items, err := h.store.ListForUser(r.Context(), uid)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"spaces": items})
}

func (h *Handler) HandleGet(w http.ResponseWriter, r *http.Request) {
	sp, err := h.store.GetBySlug(r.Context(), chi.URLParam(r, "slug"))
	if err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, sp)
}

func (h *Handler) HandleCreate(w http.ResponseWriter, r *http.Request) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req struct {
		Kind         string         `json:"kind"`
		Title        string         `json:"title"`
		Visibility   string         `json:"visibility"`
		ArtifactCode string         `json:"artifact_code"`
		InitialState map[string]any `json:"initial_state"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	sp, err := h.store.CreateSpace(r.Context(), uid, req.Kind, req.Title, req.Visibility, req.ArtifactCode, req.InitialState)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, sp)
}

func (h *Handler) HandleGuestJoin(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	var req struct {
		Name           string `json:"name"`
		TurnstileToken string `json:"turnstile_token"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	if h.turnstileValidate != nil {
		ok, err := h.turnstileValidate(r, req.TurnstileToken)
		if err != nil || !ok {
			httpx.WriteJSONError(w, http.StatusForbidden, "verificação anti-bot falhou")
			return
		}
	}
	member, rawToken, err := h.store.GuestJoin(r.Context(), slug, req.Name)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrNotFound) {
			code = http.StatusNotFound
		} else if errors.Is(err, ErrForbidden) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     h.guestCookieName(slug),
		Value:    rawToken,
		Path:     "/s/" + slug,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   30 * 24 * 3600,
	})
	writeJSON(w, http.StatusCreated, map[string]any{
		"member":      member,
		"guest_token": rawToken,
	})
}

func (h *Handler) HandleApplyOp(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	sp, err := h.store.GetBySlug(r.Context(), slug)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	uid := h.optionalUserID(r)
	actor, err := h.store.ResolveActor(r.Context(), sp, uid, h.guestTokenFromRequest(r, slug))
	if err != nil {
		httpx.WriteJSONError(w, http.StatusForbidden, err.Error())
		return
	}
	var op SpaceOp
	if err := json.NewDecoder(r.Body).Decode(&op); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "operação inválida")
		return
	}
	updated, err := h.store.ApplyOp(r.Context(), slug, actor, op)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrForbidden) {
			code = http.StatusForbidden
		} else if errors.Is(err, ErrConflict) {
			code = http.StatusConflict
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (h *Handler) HandleSSE(w http.ResponseWriter, r *http.Request) {
	sp, err := h.store.GetBySlug(r.Context(), chi.URLParam(r, "slug"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	h.store.Broker().ServeSSE(w, r, sp)
}

func (h *Handler) HandleAskVito(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	sp, err := h.store.GetBySlug(r.Context(), slug)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	uid := h.optionalUserID(r)
	actor, err := h.store.ResolveActor(r.Context(), sp, uid, h.guestTokenFromRequest(r, slug))
	if err != nil {
		httpx.WriteJSONError(w, http.StatusForbidden, err.Error())
		return
	}
	var req struct {
		Prompt string `json:"prompt"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	resp, err := h.store.AskVito(r.Context(), slug, actor, req.Prompt)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrRateLimited) {
			code = http.StatusTooManyRequests
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *Handler) HandleUpdateCode(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	sp, err := h.store.GetBySlug(r.Context(), slug)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusNotFound, err.Error())
		return
	}
	uid, _ := middleware.UserIDFromContext(r.Context())
	actor, err := h.store.ResolveActor(r.Context(), sp, uid, "")
	if err != nil {
		httpx.WriteJSONError(w, http.StatusForbidden, err.Error())
		return
	}
	var req struct {
		Code string `json:"code"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	updated, err := h.store.UpdateArtifactCode(r.Context(), slug, actor, req.Code)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusForbidden, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (h *Handler) HandleAddMember(w http.ResponseWriter, r *http.Request) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	slug := chi.URLParam(r, "slug")
	var req struct {
		UserID string `json:"user_id"`
		Handle string `json:"handle"`
		Role   string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	targetID := strings.TrimSpace(req.UserID)
	if targetID == "" && strings.TrimSpace(req.Handle) != "" {
		if h.resolveMemberHandle == nil {
			httpx.WriteJSONError(w, http.StatusBadRequest, "resolução por @handle indisponível")
			return
		}
		resolved, err := h.resolveMemberHandle(r, uid, strings.TrimSpace(req.Handle))
		if err != nil || strings.TrimSpace(resolved) == "" {
			httpx.WriteJSONError(w, http.StatusNotFound, "usuário não encontrado ou indisponível")
			return
		}
		targetID = resolved
	}
	member, err := h.store.AddMember(r.Context(), slug, uid, targetID, req.Role)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrForbidden) {
			code = http.StatusForbidden
		} else if errors.Is(err, ErrNotFound) {
			code = http.StatusNotFound
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, member)
}

func (h *Handler) HandleRemoveMember(w http.ResponseWriter, r *http.Request) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	slug := chi.URLParam(r, "slug")
	memberID := chi.URLParam(r, "memberID")
	if err := h.store.RemoveMember(r.Context(), slug, uid, memberID); err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrForbidden) {
			code = http.StatusForbidden
		} else if errors.Is(err, ErrNotFound) {
			code = http.StatusNotFound
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandleDeleteSpace(w http.ResponseWriter, r *http.Request) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	slug := chi.URLParam(r, "slug")
	if err := h.store.DeleteSpace(r.Context(), slug, uid); err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrForbidden) {
			code = http.StatusForbidden
		} else if errors.Is(err, ErrNotFound) {
			code = http.StatusNotFound
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
