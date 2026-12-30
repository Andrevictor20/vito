package routines

import (
	"context"
	"database/sql"
	"encoding/json"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

// BotAppSpec descreve um app integrável no catálogo de bots (§3 e Fase 5).
type BotAppSpec struct {
	AppKey      string `json:"app_key"`
	Name        string `json:"name"`
	Category    string `json:"category"`
	Description string `json:"description"`
	AlwaysLocal bool   `json:"always_local,omitempty"`
}

// BotAppActionDTO descreve uma ação disponível em um app integrável.
type BotAppActionDTO struct {
	ActionKey     string              `json:"action_key"`
	Label         string              `json:"label"`
	IsWrite       bool                `json:"is_write"`
	AlwaysAsk     bool                `json:"always_ask"`
	DefaultPolicy domain.ActionPolicy `json:"default_policy,omitempty"`
}

// BotAppStatusDTO representa o status de conexão de um app para o usuário atual.
type BotAppStatusDTO struct {
	AppKey      string            `json:"app_key"`
	Name        string            `json:"name"`
	Category    string            `json:"category,omitempty"`
	Description string            `json:"description,omitempty"`
	Connected   bool              `json:"connected"`
	Actions     []BotAppActionDTO `json:"actions,omitempty"`
}

// AppConnectionChecker verifica quais apps externos estão conectados para o usuário.
type AppConnectionChecker interface {
	ConnectedApps(ctx context.Context, userID string) map[string]bool
}

var defaultAppSpecs = []BotAppSpec{
	{AppKey: "vito", Name: "Vito", Category: "interno", Description: "Tarefas e notificações", AlwaysLocal: true},
	{AppKey: "web", Name: "Pesquisa Web", Category: "pesquisa", Description: "Busca e leitura de páginas", AlwaysLocal: true},
	{AppKey: "fin", Name: "Finanças", Category: "finanças", Description: "Gastos, contas e orçamentos", AlwaysLocal: true},
	{AppKey: "gcal", Name: "Google Agenda", Category: "agenda", Description: "Eventos e horários livres"},
	{AppKey: "gmail", Name: "Gmail", Category: "e-mail", Description: "Leitura e rascunhos de e-mail"},
	{AppKey: "wa", Name: "WhatsApp", Category: "mensagens", Description: "Leitura e envio com aprovação"},
	{AppKey: "outlook", Name: "Outlook", Category: "e-mail", Description: "E-mails e agenda Microsoft"},
	{AppKey: "maps", Name: "Google Maps", Category: "rotas", Description: "Rotas e hora de sair"},
	{AppKey: "trello", Name: "Trello", Category: "projetos", Description: "Cartões e quadros"},
	{AppKey: "google_workspace", Name: "Google Docs & Sheets", Category: "arquivos", Description: "Busca, leitura, criação e atualização no Drive, Docs e Sheets"},
	{AppKey: "utilities", Name: "Utilitários", Category: "utilitários", Description: "Clima, câmbio, calculadora determinística e conversor", AlwaysLocal: true},
	{AppKey: "browser", Name: "Navegador Web", Category: "pesquisa", Description: "Navegação interativa em páginas dinâmicas via CDP"},
}

type dbAppConnectionChecker struct {
	db *sql.DB
}

// NewDBAppConnectionChecker cria um verificador local de apps conectados via SQLite.
func NewDBAppConnectionChecker(db *sql.DB) AppConnectionChecker {
	return &dbAppConnectionChecker{db: db}
}

func (c *dbAppConnectionChecker) ConnectedApps(ctx context.Context, userID string) map[string]bool {
	res := map[string]bool{
		"vito":      true,
		"web":       true,
		"fin":       true,
		"utilities": true,
	}
	if strings.TrimSpace(os.Getenv("GOOGLE_MAPS_API_KEY")) != "" {
		res["maps"] = true
	}
	if strings.TrimSpace(os.Getenv("BROWSER_CDP_URL")) != "" {
		res["browser"] = true
	}
	if c.db == nil || userID == "" {
		return res
	}
	var count int
	if err := c.db.QueryRowContext(ctx, `SELECT COUNT(1) FROM calendar_integrations WHERE user_id = ? AND status IN ('active', 'connected') AND provider = 'google'`, userID).Scan(&count); err == nil && count > 0 {
		res["gcal"] = true
	}
	count = 0
	if err := c.db.QueryRowContext(ctx, `SELECT COUNT(1) FROM calendar_integrations WHERE user_id = ? AND status IN ('active', 'connected') AND provider = 'google_workspace'`, userID).Scan(&count); err == nil && count > 0 {
		res["google_workspace"] = true
		res["gmail"] = true
		res["gcal"] = true
	}
	count = 0
	if err := c.db.QueryRowContext(ctx, `SELECT COUNT(1) FROM gmail_integrations WHERE user_id = ? AND status IN ('active', 'connected')`, userID).Scan(&count); err == nil && count > 0 {
		res["gmail"] = true
	}
	count = 0
	if err := c.db.QueryRowContext(ctx, `SELECT COUNT(1) FROM whatsapp_integrations WHERE user_id = ? AND status = 'connected'`, userID).Scan(&count); err == nil && count > 0 {
		res["wa"] = true
	}
	count = 0
	if err := c.db.QueryRowContext(ctx, `SELECT COUNT(1) FROM calendar_integrations WHERE user_id = ? AND status = 'active' AND provider = 'outlook'`, userID).Scan(&count); err == nil && count > 0 {
		res["outlook"] = true
	}
	return res
}

// ListCatalogTemplates lista os bots prontos do catálogo (GET /api/v1/bots/catalog/templates).
func (h *RoutineHandler) ListCatalogTemplates(w http.ResponseWriter, r *http.Request) {
	if h.catalog == nil {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"templates": []any{}})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"templates": h.catalog.Templates})
}

// ListCatalogSkills lista os pacotes de habilidades do catálogo (GET /api/v1/bots/catalog/skills).
func (h *RoutineHandler) ListCatalogSkills(w http.ResponseWriter, r *http.Request) {
	if h.catalog == nil {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"skills": []any{}})
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"skills": h.catalog.Skills})
}

// ListApps retorna os apps disponíveis e seu status de conexão para o usuário (GET /api/v1/bots/apps).
func (h *RoutineHandler) ListApps(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var connMap map[string]bool
	if r.URL.Query().Get("refresh") == "1" {
		if ref, ok := h.appChecker.(AppConnectionRefresher); ok {
			connMap = ref.RefreshApps(r.Context(), userID)
		} else {
			connMap = h.userAppConnections(r.Context(), userID)
		}
	} else {
		connMap = h.userAppConnections(r.Context(), userID)
	}
	specs := append([]BotAppSpec{}, defaultAppSpecs...)
	specs = append(specs, h.extraSpecs...)

	apps := make([]BotAppStatusDTO, 0, len(specs))
	for _, s := range specs {
		apps = append(apps, BotAppStatusDTO{
			AppKey:      s.AppKey,
			Name:        s.Name,
			Category:    s.Category,
			Description: s.Description,
			Connected:   s.AlwaysLocal || connMap[s.AppKey],
			Actions:     actionsForAppKey(s.AppKey),
		})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"apps": apps})
}

func actionsForAppKey(appKey string) []BotAppActionDTO {
	out := make([]BotAppActionDTO, 0)
	for _, spec := range domain.ActionCatalog {
		if spec.AppKey != appKey {
			continue
		}
		out = append(out, BotAppActionDTO{
			ActionKey:     spec.ActionKey,
			Label:         spec.Label,
			IsWrite:       spec.IsWrite,
			AlwaysAsk:     spec.AlwaysAsk || domain.IsAlwaysAskAction(spec.ActionKey),
			DefaultPolicy: spec.DefaultPolicy,
		})
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].ActionKey < out[j].ActionKey
	})
	return out
}

// SuggestApp registra uma sugestão de novo app integrável (POST /api/v1/bots/apps/suggest).
func (h *RoutineHandler) SuggestApp(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req struct {
		Name   string `json:"name"`
		Reason string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Name) == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "nome do app é obrigatório")
		return
	}
	id := uuid.NewString()
	if h.db != nil {
		_ = database.ExecuteQueuedWrite(r.Context(), func() error {
			_, err := h.db.ExecContext(r.Context(), `
				INSERT OR IGNORE INTO proactive_events (id, user_id, event_type, payload_json, created_at)
				VALUES (?, ?, 'bot_app_suggestion', ?, ?)
			`, id, userID, mustJSONString(map[string]string{
				"name":   strings.TrimSpace(req.Name),
				"reason": strings.TrimSpace(req.Reason),
			}), time.Now().UTC())
			return err
		})
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"ok":     true,
		"id":     id,
		"name":   strings.TrimSpace(req.Name),
		"reason": strings.TrimSpace(req.Reason),
	})
}

func mustJSONString(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return "{}"
	}
	return string(b)
}

// SetAppConnectionChecker é usado para combinar fontes (banco legado + vault).
func (h *RoutineHandler) MergeAppConnectionChecker(extra AppConnectionChecker) {
	base := h.appChecker
	h.appChecker = mergedAppConnectionChecker{base: base, extra: extra}
}

type mergedAppConnectionChecker struct {
	base  AppConnectionChecker
	extra AppConnectionChecker
}

func (m mergedAppConnectionChecker) ConnectedApps(ctx context.Context, userID string) map[string]bool {
	out := make(map[string]bool)
	if m.base != nil {
		for k, v := range m.base.ConnectedApps(ctx, userID) {
			if v {
				out[k] = true
			}
		}
	}
	if m.extra != nil {
		for k, v := range m.extra.ConnectedApps(ctx, userID) {
			if v {
				out[k] = true
			}
		}
	}
	return out
}

func (h *RoutineHandler) userAppConnections(ctx context.Context, userID string) map[string]bool {
	if h.appChecker == nil {
		return map[string]bool{"vito": true, "web": true, "fin": true}
	}
	return h.appChecker.ConnectedApps(ctx, userID)
}
