package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// ErrInvalidExportFilter indica filtro de período ou intervalo de datas inválido.
var ErrInvalidExportFilter = errors.New("período de exportação inválido")

// ErrExportTokenInvalid indica link de download PDF expirado ou inexistente.
var ErrExportTokenInvalid = errors.New("link de download expirado ou inválido")

// ExportFilterInput representa os filtros opcionais enviados pelo cliente ao exportar dados.
type ExportFilterInput struct {
	Period string `json:"period"`
	From   string `json:"from"`
	To     string `json:"to"`
}

// ExportPDFLinkResult retorna o token temporário e a validade do link para download do PDF.
type ExportPDFLinkResult struct {
	RequestID string              `json:"request_id"`
	Token     string              `json:"token"`
	Filename  string              `json:"filename"`
	ExpiresAt time.Time           `json:"expires_at"`
	Filter    domain.ExportFilter `json:"filter"`
}

type pdfTokenEntry struct {
	userID    string
	requestID string
	filter    domain.ExportFilter
	expiresAt time.Time
}

type exportPDFTokenStore struct {
	mu      sync.Mutex
	entries map[string]pdfTokenEntry
}

func newExportPDFTokenStore() *exportPDFTokenStore {
	return &exportPDFTokenStore{entries: map[string]pdfTokenEntry{}}
}

func (st *exportPDFTokenStore) put(userID, requestID string, filter domain.ExportFilter, ttl time.Duration) (string, time.Time, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", time.Time{}, err
	}
	token := hex.EncodeToString(raw)
	now := time.Now().UTC()
	exp := now.Add(ttl)

	st.mu.Lock()
	defer st.mu.Unlock()
	for k, v := range st.entries {
		if now.After(v.expiresAt) {
			delete(st.entries, k)
		}
	}
	st.entries[token] = pdfTokenEntry{
		userID:    userID,
		requestID: requestID,
		filter:    filter,
		expiresAt: exp,
	}
	return token, exp, nil
}

func (st *exportPDFTokenStore) get(token string) (pdfTokenEntry, bool) {
	st.mu.Lock()
	defer st.mu.Unlock()
	entry, ok := st.entries[token]
	if !ok {
		return pdfTokenEntry{}, false
	}
	if time.Now().UTC().After(entry.expiresAt) {
		delete(st.entries, token)
		return pdfTokenEntry{}, false
	}
	return entry, true
}

// ResolveExportFilter converte e valida o período solicitado em um intervalo concreto UTC.
func ResolveExportFilter(in ExportFilterInput, now time.Time) (domain.ExportFilter, error) {
	now = now.UTC()
	endOfToday := time.Date(now.Year(), now.Month(), now.Day(), 23, 59, 59, 0, time.UTC)
	period := domain.ExportPeriod(strings.ToLower(strings.TrimSpace(in.Period)))
	if period == "" {
		period = domain.ExportPeriod90d
	}

	switch period {
	case domain.ExportPeriod30d:
		from := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -30)
		return domain.ExportFilter{
			Period: period,
			From:   &from,
			To:     &endOfToday,
			Label:  fmt.Sprintf("%s a %s (últimos 30 dias)", from.Format("02/01/2006"), endOfToday.Format("02/01/2006")),
		}, nil
	case domain.ExportPeriod90d:
		from := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -90)
		return domain.ExportFilter{
			Period: period,
			From:   &from,
			To:     &endOfToday,
			Label:  fmt.Sprintf("%s a %s (últimos 90 dias)", from.Format("02/01/2006"), endOfToday.Format("02/01/2006")),
		}, nil
	case domain.ExportPeriod1y:
		from := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).AddDate(-1, 0, 0)
		return domain.ExportFilter{
			Period: period,
			From:   &from,
			To:     &endOfToday,
			Label:  fmt.Sprintf("%s a %s (último 1 ano)", from.Format("02/01/2006"), endOfToday.Format("02/01/2006")),
		}, nil
	case domain.ExportPeriodAll:
		return domain.ExportFilter{
			Period: period,
			Label:  "Todo o histórico desde o início",
		}, nil
	case domain.ExportPeriodCustom:
		fromStr := strings.TrimSpace(in.From)
		toStr := strings.TrimSpace(in.To)
		if fromStr == "" || toStr == "" {
			return domain.ExportFilter{}, fmt.Errorf("%w: informe data inicial e final", ErrInvalidExportFilter)
		}
		fromParsed, err := time.Parse("2006-01-02", fromStr)
		if err != nil {
			return domain.ExportFilter{}, fmt.Errorf("%w: data inicial inválida", ErrInvalidExportFilter)
		}
		toParsed, err := time.Parse("2006-01-02", toStr)
		if err != nil {
			return domain.ExportFilter{}, fmt.Errorf("%w: data final inválida", ErrInvalidExportFilter)
		}
		if fromParsed.After(toParsed) {
			return domain.ExportFilter{}, fmt.Errorf("%w: data inicial não pode ser maior que a data final", ErrInvalidExportFilter)
		}
		from := time.Date(fromParsed.Year(), fromParsed.Month(), fromParsed.Day(), 0, 0, 0, 0, time.UTC)
		to := time.Date(toParsed.Year(), toParsed.Month(), toParsed.Day(), 23, 59, 59, 0, time.UTC)
		return domain.ExportFilter{
			Period: period,
			From:   &from,
			To:     &to,
			Label:  fmt.Sprintf("%s a %s", from.Format("02/01/2006"), to.Format("02/01/2006")),
		}, nil
	default:
		return domain.ExportFilter{}, fmt.Errorf("%w: período desconhecido", ErrInvalidExportFilter)
	}
}

// ExportAccountJSONFiltered gera o pacote JSON LGPD completo aplicando o filtro de período.
func (s *StoreComplianceService) ExportAccountJSONFiltered(
	ctx context.Context,
	userID string,
	in ExportFilterInput,
) (*domain.LGPDExportBundle, error) {
	now := time.Now().UTC()
	filter, err := ResolveExportFilter(in, now)
	if err != nil {
		return nil, err
	}
	req := &domain.AccountComplianceRequest{
		ID:          uuid.NewString(),
		UserID:      userID,
		Kind:        domain.ComplianceKindExportJSON,
		Status:      "completed",
		RequestedAt: now,
	}
	if err := s.repo.CreateComplianceRequest(ctx, req); err != nil {
		return nil, err
	}
	data, err := s.repo.CollectLGPDExportDataFiltered(ctx, userID, filter)
	if err != nil {
		return nil, err
	}
	return &domain.LGPDExportBundle{
		RequestID:  req.ID,
		Kind:       req.Kind,
		Status:     req.Status,
		ExportedAt: now,
		Filter:     filter,
		Data:       *data,
	}, nil
}

// CreateExportPDFLink cria um link temporário (10 min) para baixar o relatório PDF no padrão Vito.
func (s *StoreComplianceService) CreateExportPDFLink(
	ctx context.Context,
	userID string,
	in ExportFilterInput,
) (*ExportPDFLinkResult, error) {
	now := time.Now().UTC()
	filter, err := ResolveExportFilter(in, now)
	if err != nil {
		return nil, err
	}
	req := &domain.AccountComplianceRequest{
		ID:          uuid.NewString(),
		UserID:      userID,
		// A tabela SQLite account_compliance_requests tem CHECK (kind IN ('export_json','delete_account')).
		// Persistimos como export_json para compatibilidade sem recriar tabela em produção.
		Kind:        domain.ComplianceKindExportJSON,
		Status:      "completed",
		RequestedAt: now,
	}
	if err := s.repo.CreateComplianceRequest(ctx, req); err != nil {
		return nil, err
	}
	if s.pdfTokens == nil {
		s.pdfTokens = newExportPDFTokenStore()
	}
	token, exp, err := s.pdfTokens.put(userID, req.ID, filter, 10*time.Minute)
	if err != nil {
		return nil, err
	}
	filename := fmt.Sprintf("vito-meus-dados-%s.pdf", now.Format("2006-01-02"))
	return &ExportPDFLinkResult{
		RequestID: req.ID,
		Token:     token,
		Filename:  filename,
		ExpiresAt: exp,
		Filter:    filter,
	}, nil
}

// RenderExportPDFByToken valida o token temporário e renderiza o relatório PDF LGPD do usuário.
func (s *StoreComplianceService) RenderExportPDFByToken(ctx context.Context, token string) ([]byte, string, error) {
	if s.pdfTokens == nil || strings.TrimSpace(token) == "" {
		return nil, "", ErrExportTokenInvalid
	}
	entry, ok := s.pdfTokens.get(strings.TrimSpace(token))
	if !ok {
		return nil, "", ErrExportTokenInvalid
	}
	now := time.Now().UTC()
	data, err := s.repo.CollectLGPDExportDataFiltered(ctx, entry.userID, entry.filter)
	if err != nil {
		return nil, "", err
	}
	bundle := &domain.LGPDExportBundle{
		RequestID:  entry.requestID,
		Kind:       domain.ComplianceKindExportPDF,
		Status:     "completed",
		ExportedAt: now,
		Filter:     entry.filter,
		Data:       *data,
	}
	pdfBytes, err := RenderLGPDExportPDF(bundle)
	if err != nil {
		return nil, "", err
	}
	filename := fmt.Sprintf("vito-meus-dados-%s.pdf", now.Format("2006-01-02"))
	return pdfBytes, filename, nil
}

// CreateExportJSONLink cria um link temporário (10 min) para baixar o arquivo JSON completo (LGPD).
func (s *StoreComplianceService) CreateExportJSONLink(
	ctx context.Context,
	userID string,
	in ExportFilterInput,
) (*ExportPDFLinkResult, error) {
	now := time.Now().UTC()
	filter, err := ResolveExportFilter(in, now)
	if err != nil {
		return nil, err
	}
	req := &domain.AccountComplianceRequest{
		ID:          uuid.NewString(),
		UserID:      userID,
		Kind:        domain.ComplianceKindExportJSON,
		Status:      "completed",
		RequestedAt: now,
	}
	if err := s.repo.CreateComplianceRequest(ctx, req); err != nil {
		return nil, err
	}
	if s.pdfTokens == nil {
		s.pdfTokens = newExportPDFTokenStore()
	}
	token, exp, err := s.pdfTokens.put(userID, req.ID, filter, 10*time.Minute)
	if err != nil {
		return nil, err
	}
	filename := fmt.Sprintf("vito-meus-dados-%s.json", now.Format("2006-01-02"))
	return &ExportPDFLinkResult{
		RequestID: req.ID,
		Token:     token,
		Filename:  filename,
		ExpiresAt: exp,
		Filter:    filter,
	}, nil
}

// ExportJSONBundleByToken valida o token temporário e retorna o pacote JSON LGPD do usuário.
func (s *StoreComplianceService) ExportJSONBundleByToken(ctx context.Context, token string) (*domain.LGPDExportBundle, string, error) {
	if s.pdfTokens == nil || strings.TrimSpace(token) == "" {
		return nil, "", ErrExportTokenInvalid
	}
	entry, ok := s.pdfTokens.get(strings.TrimSpace(token))
	if !ok {
		return nil, "", ErrExportTokenInvalid
	}
	now := time.Now().UTC()
	data, err := s.repo.CollectLGPDExportDataFiltered(ctx, entry.userID, entry.filter)
	if err != nil {
		return nil, "", err
	}
	bundle := &domain.LGPDExportBundle{
		RequestID:  entry.requestID,
		Kind:       domain.ComplianceKindExportJSON,
		Status:     "completed",
		ExportedAt: now,
		Filter:     entry.filter,
		Data:       *data,
	}
	filename := fmt.Sprintf("vito-meus-dados-%s.json", now.Format("2006-01-02"))
	return bundle, filename, nil
}
