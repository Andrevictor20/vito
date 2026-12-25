package handler

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"github.com/andrevmp/vito/backend/internal/service"
)

// StoreComplianceHandler expõe endpoints REST de assinatura, privacidade, LGPD e suporte (#s-store).
type StoreComplianceHandler struct {
	svc *service.StoreComplianceService
}

// NewStoreComplianceHandler instancia o handler de loja e conformidade LGPD.
func NewStoreComplianceHandler(svc *service.StoreComplianceService) *StoreComplianceHandler {
	return &StoreComplianceHandler{svc: svc}
}

// GetSubscription retorna a assinatura atual do usuário (GET /api/v1/billing/subscription).
func (h *StoreComplianceHandler) GetSubscription(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	sub, err := h.svc.GetSubscription(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao consultar assinatura")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, sub)
}

// UpdateSubscription ativa trial ou atualiza assinatura da loja (POST /api/v1/billing/subscription).
func (h *StoreComplianceHandler) UpdateSubscription(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var in service.SubscriptionUpdateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	sub, err := h.svc.UpsertSubscription(r.Context(), userID, in)
	if err != nil {
		httpx.RespondError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, sub)
}

// RestoreSubscription restaura compras prévias do usuário autenticado (POST /api/v1/billing/restore).
func (h *StoreComplianceHandler) RestoreSubscription(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req struct {
		StoreToken string `json:"store_token"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&req)
	}
	restored, sub, err := h.svc.RestoreSubscription(r.Context(), userID, req.StoreToken)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao restaurar assinatura")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"restored":     restored,
		"subscription": sub,
	})
}

// GetPrivacySettings retorna as configurações de privacidade e compartilhamento (GET /api/v1/privacy/settings).
func (h *StoreComplianceHandler) GetPrivacySettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	ps, err := h.svc.GetPrivacySettings(r.Context(), userID)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao consultar privacidade")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, ps)
}

// UpdatePrivacySettings atualiza compartilhamento e permissões (PUT /api/v1/privacy/settings).
func (h *StoreComplianceHandler) UpdatePrivacySettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var upd domain.PrivacySettingsUpdate
	if err := json.NewDecoder(r.Body).Decode(&upd); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	ps, err := h.svc.UpdatePrivacySettings(r.Context(), userID, upd)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao salvar privacidade")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, ps)
}

// ExportAccount gera o pacote JSON LGPD completo do usuário com filtro de período opcional (POST /api/v1/account/export).
func (h *StoreComplianceHandler) ExportAccount(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var in service.ExportFilterInput
	if r.Body != nil {
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil && !errors.Is(err, io.EOF) {
			httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
			return
		}
	}
	bundle, err := h.svc.ExportAccountJSONFiltered(r.Context(), userID, in)
	if err != nil {
		if errors.Is(err, service.ErrInvalidExportFilter) {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao exportar dados da conta")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, bundle)
}

// CreateExportPDFLink cria um link temporário (10 min) para download do relatório PDF (POST /api/v1/account/export/pdf/link).
func (h *StoreComplianceHandler) CreateExportPDFLink(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var in service.ExportFilterInput
	if r.Body != nil {
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil && !errors.Is(err, io.EOF) {
			httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
			return
		}
	}
	res, err := h.svc.CreateExportPDFLink(r.Context(), userID, in)
	if err != nil {
		if errors.Is(err, service.ErrInvalidExportFilter) {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		log.Printf("⚠️ [StoreCompliance] CreateExportPDFLink falhou: %v", err)
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao preparar download em PDF")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

// CreateExportJSONLink cria um link temporário (10 min) para download do arquivo JSON (POST /api/v1/account/export/json/link).
func (h *StoreComplianceHandler) CreateExportJSONLink(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var in service.ExportFilterInput
	if r.Body != nil {
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil && !errors.Is(err, io.EOF) {
			httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
			return
		}
	}
	res, err := h.svc.CreateExportJSONLink(r.Context(), userID, in)
	if err != nil {
		if errors.Is(err, service.ErrInvalidExportFilter) {
			httpx.WriteJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		log.Printf("⚠️ [StoreCompliance] CreateExportJSONLink falhou: %v", err)
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao preparar download em JSON")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

// DownloadExportJSON entrega o arquivo JSON completo de portabilidade LGPD via token temporário (GET /api/v1/account/export/json?token=...).
func (h *StoreComplianceHandler) DownloadExportJSON(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("token")
	bundle, filename, err := h.svc.ExportJSONBundleByToken(r.Context(), token)
	if err != nil {
		if errors.Is(err, service.ErrExportTokenInvalid) {
			httpx.WriteJSONError(w, http.StatusUnauthorized, err.Error())
			return
		}
		log.Printf("⚠️ [StoreCompliance] DownloadExportJSON falhou: %v", err)
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao gerar arquivo JSON")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	_ = enc.Encode(bundle)
}

// DownloadExportPDF entrega o relatório PDF estilizado no padrão Vito via token temporário (GET /api/v1/account/export/pdf?token=...).
func (h *StoreComplianceHandler) DownloadExportPDF(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("token")
	pdfBytes, filename, err := h.svc.RenderExportPDFByToken(r.Context(), token)
	if err != nil {
		if errors.Is(err, service.ErrExportTokenInvalid) {
			httpx.WriteJSONError(w, http.StatusUnauthorized, err.Error())
			return
		}
		httpx.WriteJSONError(w, http.StatusInternalServerError, "falha ao gerar relatório PDF")
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(pdfBytes)
}

// DeleteAccount agenda a exclusão definitiva em 30 dias após confirmar "EXCLUIR" (POST /api/v1/account/delete).
func (h *StoreComplianceHandler) DeleteAccount(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req struct {
		Confirmation string `json:"confirmation"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	out, err := h.svc.ScheduleAccountDeletion(r.Context(), userID, req.Confirmation)
	if err != nil {
		httpx.RespondError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// ContactSupport registra uma solicitação de contato com o suporte (POST /api/v1/support/contact).
func (h *StoreComplianceHandler) ContactSupport(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req struct {
		Subject string `json:"subject"`
		Message string `json:"message"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	out, err := h.svc.SubmitSupportContact(r.Context(), userID, req.Subject, req.Message)
	if err != nil {
		httpx.RespondError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// ReportAIContent registra uma denúncia de resposta gerada pela IA (POST /api/v1/ai/report).
func (h *StoreComplianceHandler) ReportAIContent(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok || userID == "" {
		httpx.WriteJSONError(w, http.StatusUnauthorized, "não autorizado")
		return
	}
	var req struct {
		ThreadID string `json:"thread_id"`
		Reason   string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload inválido")
		return
	}
	out, err := h.svc.ReportAIContent(r.Context(), userID, req.ThreadID, req.Reason)
	if err != nil {
		httpx.RespondError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}
