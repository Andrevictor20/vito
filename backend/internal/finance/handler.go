package finance

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

// FinanceHandler gerencia as rotas HTTP autenticadas do módulo financeiro.
type FinanceHandler struct {
	financeSvc *FinanceService
}

// NewFinanceHandler instancia o handler financeiro.
func NewFinanceHandler(financeSvc *FinanceService) *FinanceHandler {
	return &FinanceHandler{financeSvc: financeSvc}
}

// GetSummary retorna o resumo financeiro consolidado do usuário (Safe-to-Spend, faturas, categorias).
func (h *FinanceHandler) GetSummary(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	summary, err := h.financeSvc.GetFinancialSummary(r.Context(), userID)
	if err != nil {
		http.Error(w, "erro ao calcular resumo financeiro", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(summary)
}

// ListAccounts retorna as contas e cartões bancários do usuário.
func (h *FinanceHandler) ListAccounts(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	accounts, err := h.financeSvc.ListAccounts(r.Context(), userID)
	if err != nil {
		http.Error(w, "erro ao listar contas", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(accounts)
}

// ListConnections retorna as instituições financeiras conectadas.
func (h *FinanceHandler) ListConnections(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	connections, err := h.financeSvc.ListConnections(r.Context(), userID)
	if err != nil {
		http.Error(w, "erro ao listar conexões", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(connections)
}

// CreateConnection cadastra uma nova conexão bancária autorizada no Meu Pluggy.
func (h *FinanceHandler) CreateConnection(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	var req struct {
		PluggyItemID    string `json:"pluggy_item_id"`
		ConnectorID     int    `json:"connector_id"`
		InstitutionName string `json:"institution_name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.PluggyItemID == "" {
		http.Error(w, "parâmetros inválidos", http.StatusBadRequest)
		return
	}

	if req.ConnectorID <= 0 {
		req.ConnectorID = 200
	}
	if req.InstitutionName == "" {
		req.InstitutionName = "Meu Pluggy (Open Finance)"
	}

	conn := &domain.FinanceConnection{
		UserID:          userID,
		PluggyItemID:    req.PluggyItemID,
		ConnectorID:     req.ConnectorID,
		InstitutionName: req.InstitutionName,
		Status:          domain.ConnectionStatusUpdated,
	}

	if err := h.financeSvc.CreateConnection(r.Context(), conn); err != nil {
		http.Error(w, "erro ao salvar conexão", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(conn)
}

// DeleteConnection desconecta e exclui uma instituição financeira.
func (h *FinanceHandler) DeleteConnection(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	connectionID := chi.URLParam(r, "id")
	if connectionID == "" {
		http.Error(w, "id da conexão obrigatório", http.StatusBadRequest)
		return
	}

	if err := h.financeSvc.DeleteConnection(r.Context(), userID, connectionID); err != nil {
		if errors.Is(err, domain.ErrFinanceConnectionNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, "erro ao desconectar instituição", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// DeleteAllConnections desconecta todos os bancos Open Finance e expurga dados sincronizados.
func (h *FinanceHandler) DeleteAllConnections(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	if err := h.financeSvc.DeleteAllConnections(r.Context(), userID); err != nil {
		http.Error(w, "erro ao desconectar bancos", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// SyncPayload processa o Edge-Sync enviado pelo aplicativo mobile.
func (h *FinanceHandler) SyncPayload(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	var payload domain.FinanceSyncPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, "payload json inválido", http.StatusBadRequest)
		return
	}

	if err := h.financeSvc.IngestSyncPayload(r.Context(), userID, &payload); err != nil {
		http.Error(w, "falha na ingestão do sync", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"processed_accounts":     len(payload.Accounts),
		"processed_transactions": len(payload.Transactions),
	})
}

// PutByokBackup armazena ou atualiza o blob opaco cifrado no cliente (chaves BYOK).
// Segurança: nunca loga nem devolve ciphertext/nonce nesta resposta.
func (h *FinanceHandler) PutByokBackup(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 64*1024)
	var req struct {
		Ciphertext []byte `json:"ciphertext"`
		Nonce      []byte `json:"nonce"`
		KeyVersion int    `json:"key_version"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "payload json inválido"})
		return
	}

	backup, err := h.financeSvc.UpsertByokBackup(r.Context(), userID, req.Ciphertext, req.Nonce, req.KeyVersion)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		if errors.Is(err, domain.ErrByokBackupInvalid) {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "erro ao salvar backup BYOK"})
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"key_version": backup.KeyVersion,
		"updated_at":  backup.UpdatedAt,
	})
}

// GetByokBackup retorna o blob opaco cifrado do usuário autenticado ou 404 se inexistente.
func (h *FinanceHandler) GetByokBackup(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	backup, err := h.financeSvc.GetByokBackup(r.Context(), userID)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		if errors.Is(err, domain.ErrByokBackupNotFound) {
			w.WriteHeader(http.StatusNotFound)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "erro ao buscar backup BYOK"})
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(backup)
}

// DeleteByokBackup remove o blob opaco cifrado do usuário autenticado.
func (h *FinanceHandler) DeleteByokBackup(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	if err := h.financeSvc.DeleteByokBackup(r.Context(), userID); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "erro ao remover backup BYOK"})
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// UpdateConnectionStatus atualiza o status e telemetria de uma conexão bancária (SyncEngine v2).
func (h *FinanceHandler) UpdateConnectionStatus(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	connectionID := chi.URLParam(r, "id")
	if connectionID == "" {
		http.Error(w, "id da conexão obrigatório", http.StatusBadRequest)
		return
	}

	var req domain.FinanceConnectionStatusUpdate
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Status == "" {
		http.Error(w, "payload json inválido", http.StatusBadRequest)
		return
	}

	if err := h.financeSvc.UpdateConnectionStatus(r.Context(), userID, connectionID, req); err != nil {
		if errors.Is(err, domain.ErrFinanceConnectionNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrFinanceInvalidPayload) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, "erro ao atualizar status da conexão", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// ListTransactions lista transações com paginação.
func (h *FinanceHandler) ListTransactions(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		http.Error(w, "não autorizado", http.StatusUnauthorized)
		return
	}

	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))

	txs, err := h.financeSvc.ListTransactions(r.Context(), userID, limit, offset)
	if err != nil {
		http.Error(w, "erro ao listar transações", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(txs)
}

// RegisterRoutes registra todas as rotas do módulo financeiro sob /finance no roteador protegido.
func RegisterRoutes(r chi.Router, finH *FinanceHandler, limH *FinanceLimitHandler, anaH *FinanceAnalyticsHandler) {
	if finH == nil && limH == nil && anaH == nil {
		return
	}
	r.Route("/finance", func(fr chi.Router) {
		if finH != nil {
			fr.Get("/summary", finH.GetSummary)
			fr.Get("/accounts", finH.ListAccounts)
			if anaH == nil {
				fr.Get("/transactions", finH.ListTransactions)
			}
			fr.Get("/connections", finH.ListConnections)
			fr.Post("/connections", finH.CreateConnection)
			fr.Delete("/connections", finH.DeleteAllConnections)
			fr.Patch("/connections/{id}/status", finH.UpdateConnectionStatus)
			fr.Delete("/connections/{id}", finH.DeleteConnection)
			fr.Post("/sync", finH.SyncPayload)
			fr.Put("/byok-backup", finH.PutByokBackup)
			fr.Get("/byok-backup", finH.GetByokBackup)
			fr.Delete("/byok-backup", finH.DeleteByokBackup)
		}
		if limH != nil {
			fr.Get("/limits", limH.ListLimits)
			fr.Post("/limits", limH.UpsertLimit)
			fr.Get("/limits/suggestions", limH.GetLimitSuggestions)
			fr.Put("/limits/{id}", limH.UpsertLimit)
			fr.Delete("/limits/{id}", limH.DeleteLimit)
			fr.Get("/limits/{id}/history", limH.GetLimitHistory)
			fr.Post("/limits/{id}/mute", limH.MuteLimit)
			// Aliases retrocompatíveis /finance/budgets
			fr.Get("/budgets", limH.ListLimits)
			fr.Post("/budgets", limH.UpsertLimit)
			fr.Put("/budgets/{id}", limH.UpsertLimit)
			fr.Delete("/budgets/{id}", limH.DeleteLimit)
		}
		if anaH != nil {
			fr.Get("/transactions", anaH.SearchTransactions)
			if finH == nil || finH.financeSvc == nil || finH.financeSvc.proRepo == nil {
				fr.Patch("/transactions/{id}", anaH.RecategorizeTransaction)
			}
			fr.Get("/analytics/spending", anaH.GetSpendingAnalytics)
			fr.Get("/analytics/cashflow", anaH.GetCashFlowAnalytics)
			fr.Get("/cards", anaH.GetCardsOverview)
			fr.Get("/cards/{id}/bills", anaH.GetCardBills)
			fr.Get("/installments", anaH.GetInstallmentsOverview)
			fr.Get("/installments/projection", anaH.GetInstallmentsOverview)
			fr.Get("/calendar", anaH.GetFinanceCalendar)
		}
		if finH != nil && finH.financeSvc != nil && finH.financeSvc.proRepo != nil {
			proH := NewFinanceProHandler(finH.financeSvc)
			proH.RegisterRoutes(fr)
			proH.RegisterP2Routes(fr)
			proH.RegisterP3Routes(fr)
			proH.RegisterP4Routes(fr)
		}
		if finH != nil && finH.financeSvc != nil && finH.financeSvc.db != nil {
			RegisterV3Routes(fr, finH.financeSvc.db)
		}
	})
}
