package network

import (
	"encoding/json"
	"errors"
	"html"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// Handler expõe as rotas REST da Rede Vito (/api/v1/network/*) e a página pública /@{handle}.
type Handler struct {
	store *Store
}

// NewHandler cria o handler HTTP da Rede Vito.
func NewHandler(store *Store) *Handler {
	return &Handler{store: store}
}

// RegisterPublicRoutes registra vito.app/@{handle} e o JSON público.
func (h *Handler) RegisterPublicRoutes(r chi.Router) {
	r.Get("/@{handle}", h.HandlePublicPage)
	r.Get("/api/v1/network/public/{handle}", h.HandlePublicJSON)
}

// RegisterProtectedRoutes registra os endpoints autenticados da Rede Vito.
func (h *Handler) RegisterProtectedRoutes(r chi.Router) {
	searchLimiter := middleware.NewRateLimiter(20, 1*time.Minute)
	r.Route("/network", func(nr chi.Router) {
		nr.Get("/profile", h.HandleGetProfile)
		nr.Put("/profile", h.HandleUpdateProfile)
		nr.With(searchLimiter).Get("/search", h.HandleSearch)
		nr.Get("/connections", h.HandleListConnections)
		nr.Post("/connections/request", h.HandleRequestConnection)
		nr.Post("/connections/{id}/respond", h.HandleRespondConnection)
		nr.Patch("/connections/{id}/tier", h.HandleUpdateTier)
		nr.Delete("/connections/{id}", h.HandleRemoveConnection)
		nr.Post("/invites", h.HandleCreateInvite)
		nr.Post("/invites/accept", h.HandleAcceptInvite)
		nr.Post("/contacts/match", h.HandleMatchContacts)
	})
}

func (h *Handler) requireUser(w http.ResponseWriter, r *http.Request) (string, bool) {
	uid, ok := middleware.UserIDFromContext(r.Context())
	if !ok || strings.TrimSpace(uid) == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return "", false
	}
	return uid, true
}

func (h *Handler) HandleGetProfile(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	p, err := h.store.EnsureProfile(r.Context(), uid, "", "", "")
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, p)
}

type updateProfileReq struct {
	Handle               string `json:"handle"`
	DisplayName          string `json:"display_name"`
	DiscoverableBy       string `json:"discoverable_by"`
	PublicBookingEnabled *bool  `json:"public_booking_enabled"`
}

func (h *Handler) HandleUpdateProfile(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req updateProfileReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	p, err := h.store.UpdateProfile(r.Context(), uid, req.Handle, req.DisplayName, req.DiscoverableBy, req.PublicBookingEnabled)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrHandleTaken) {
			code = http.StatusConflict
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (h *Handler) HandleSearch(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	q := NormalizeHandle(r.URL.Query().Get("handle"))
	if q == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "parâmetro handle obrigatório")
		return
	}
	p, err := h.store.GetProfileByHandle(r.Context(), q)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if p == nil || p.UserID == uid || p.DiscoverableBy == DiscoverLinkOnly {
		writeJSON(w, http.StatusOK, map[string]any{"found": false})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"found": true,
		"profile": PublicProfileView{
			Handle:               p.HandleNormalized,
			DisplayName:          p.DisplayName,
			AvatarURL:            p.AvatarURL,
			PublicBookingEnabled: p.PublicBookingEnabled,
		},
	})
}

func (h *Handler) HandleListConnections(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	items, err := h.store.ListConnections(r.Context(), uid)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"connections": items})
}

type connRequestPayload struct {
	Handle string `json:"handle"`
	UserID string `json:"user_id"`
	Tier   string `json:"tier"`
}

func (h *Handler) HandleRequestConnection(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req connRequestPayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	targetID := strings.TrimSpace(req.UserID)
	if targetID == "" && strings.TrimSpace(req.Handle) != "" {
		p, err := h.store.GetProfileByHandle(r.Context(), req.Handle)
		if err != nil || p == nil || p.DiscoverableBy == DiscoverLinkOnly {
			httpx.WriteJSONError(w, http.StatusNotFound, "usuário @handle não encontrado")
			return
		}
		targetID = p.UserID
	}
	if targetID == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "handle ou user_id obrigatório")
		return
	}
	view, err := h.store.RequestConnection(r.Context(), uid, targetID, req.Tier)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrDeclineCooldown) {
			code = http.StatusTooManyRequests
		} else if errors.Is(err, ErrBlocked) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, view)
}

type respondPayload struct {
	Action string `json:"action"` // accept | decline | block
	Tier   string `json:"tier"`
}

func (h *Handler) HandleRespondConnection(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	connID := strings.TrimSpace(chi.URLParam(r, "id"))
	var req respondPayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	view, err := h.store.RespondConnection(r.Context(), uid, connID, req.Action, req.Tier)
	if err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrNotFound) {
			code = http.StatusNotFound
		} else if errors.Is(err, ErrForbidden) || errors.Is(err, ErrBlocked) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, view)
}

func (h *Handler) HandleUpdateTier(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	connID := strings.TrimSpace(chi.URLParam(r, "id"))
	var req struct {
		Tier string `json:"tier"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	view, err := h.store.UpdateConnectionTier(r.Context(), uid, connID, req.Tier)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, view)
}

func (h *Handler) HandleRemoveConnection(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	connID := strings.TrimSpace(chi.URLParam(r, "id"))
	if err := h.store.RemoveConnection(r.Context(), uid, connID); err != nil {
		code := http.StatusBadRequest
		if errors.Is(err, ErrNotFound) {
			code = http.StatusNotFound
		} else if errors.Is(err, ErrForbidden) {
			code = http.StatusForbidden
		}
		httpx.WriteJSONError(w, code, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) HandleCreateInvite(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		DefaultTier string `json:"default_tier"`
		MaxUses     int    `json:"max_uses"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	inv, err := h.store.CreateInvite(r.Context(), uid, req.DefaultTier, req.MaxUses, 7*24*time.Hour)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, inv)
}

func (h *Handler) HandleAcceptInvite(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		Token string `json:"token"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Token) == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "token obrigatório")
		return
	}
	view, err := h.store.AcceptInvite(r.Context(), uid, req.Token)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, view)
}

func (h *Handler) HandleMatchContacts(w http.ResponseWriter, r *http.Request) {
	uid, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var req struct {
		Hashes []string `json:"hashes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	matches, err := h.store.MatchContactHashes(r.Context(), uid, req.Hashes)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"matches": matches})
}

func (h *Handler) HandlePublicJSON(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.GetProfileByHandle(r.Context(), chi.URLParam(r, "handle"))
	if err != nil || p == nil {
		httpx.WriteJSONError(w, http.StatusNotFound, "perfil não encontrado")
		return
	}
	writeJSON(w, http.StatusOK, PublicProfileView{
		Handle:               p.HandleNormalized,
		DisplayName:          p.DisplayName,
		AvatarURL:            p.AvatarURL,
		PublicBookingEnabled: p.PublicBookingEnabled,
	})
}

func (h *Handler) HandlePublicPage(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.GetProfileByHandle(r.Context(), chi.URLParam(r, "handle"))
	if err != nil || p == nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; frame-ancestors 'none'")
	bookingText := "Conexão direta via Vito"
	bookingAction := ""
	if p.PublicBookingEnabled {
		bookingText = "Agendamento público disponível"
		bookingAction = `<a class="btn sec" href="/book/` + html.EscapeString(p.HandleNormalized) + `">Agendar horário pela web</a>`
	}
	escName := html.EscapeString(p.DisplayName)
	escHandle := html.EscapeString(p.HandleNormalized)
	initial := "V"
	if r := []rune(strings.TrimSpace(p.DisplayName)); len(r) > 0 {
		initial = html.EscapeString(strings.ToUpper(string(r[0])))
	}
	_, _ = w.Write([]byte(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
		`<title>@` + escHandle + ` · Vito</title>` +
		`<meta property="og:title" content="` + escName + ` (@` + escHandle + `) · Vito">` +
		`<meta property="og:description" content="` + bookingText + `">` +
		`<meta property="og:type" content="profile">` +
		`<style>:root{--page:#efefef;--card:#ffffff;--surf:#f4f4f4;--ink:#0a0a0a;--muted:#595959;--line:#e6e6e6}@media(prefers-color-scheme:dark){:root{--page:#000000;--card:#0a0a0a;--surf:#171717;--ink:#f5f5f5;--muted:#8c8c8c;--line:#262626}}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;font-family:"Geist",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:var(--page);color:var(--ink)}.card{max-width:400px;width:100%;padding:32px 26px;border-radius:26px;background:var(--card);border:1px solid var(--line);text-align:center}.brand{font-size:14px;font-weight:700;letter-spacing:-0.04em;color:var(--muted);margin-bottom:20px}.av{width:64px;height:64px;border-radius:999px;background:var(--ink);color:var(--card);font-size:24px;font-weight:700;display:flex;align-items:center;justify-content:center;margin:0 auto 14px}.h{font-size:22px;font-weight:700;letter-spacing:-0.03em;margin:0 0 4px}.u{color:var(--muted);font-size:14px;margin:0 0 16px}.p{display:inline-flex;align-items:center;padding:6px 13px;border-radius:999px;background:var(--surf);color:var(--ink);border:1px solid var(--line);font-size:12px;font-weight:500;margin-bottom:22px}.actions{display:flex;flex-direction:column;gap:10px}.btn{display:block;width:100%;padding:13px 18px;border-radius:999px;border:1px solid var(--ink);background:var(--ink);color:var(--card);text-decoration:none;font-size:14px;font-weight:600;cursor:pointer;font-family:inherit}.btn.sec{background:var(--surf);color:var(--ink);border-color:var(--line)}.foot{margin-top:16px;font-size:12px;color:var(--muted)}</style></head><body>` +
		`<main class="card"><div class="brand">vito</div><div class="av">` + initial + `</div><h1 class="h">` + escName + `</h1><p class="u">@` + escHandle + `</p><div class="p">` + bookingText + `</div><div class="actions">` +
		bookingAction +
		`<a class="btn" href="vito://network/connect/` + escHandle + `">Abrir no app Vito</a>` +
		`<button class="btn sec" type="button" id="copyBtn">Copiar @` + escHandle + `</button>` +
		`</div></main><div class="foot">Organizado com Vito</div>` +
		`<script>document.getElementById('copyBtn').onclick=function(){if(navigator.clipboard){navigator.clipboard.writeText('@` + escHandle + `').then(()=>{this.textContent='Handle copiado!';});}};</script></body></html>`))
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
