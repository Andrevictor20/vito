package finance

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"regexp"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/google/uuid"
)

var (
	rePromptInjectionPatterns = regexp.MustCompile(`(?i)(ignore\s+(all\s+)?previous\s+instructions|system\s*:|assistant\s*:|developer\s*:|<script>|\[INST\]|\[\/INST\])`)
	reSanitizeControls        = regexp.MustCompile(`[\r\n\t]+`)
	reUntrustedCloseTag       = regexp.MustCompile(`(?i)</untrusted_content>`)
	reUntrustedOpenTag        = regexp.MustCompile(`(?i)<untrusted_content`)
	reUntrustedUserCloseTag   = regexp.MustCompile(`(?i)</untrusted_user_input>`)
	reUntrustedUserOpenTag    = regexp.MustCompile(`(?i)<untrusted_user_input>`)
)

// FinanceService gerencia regras de negócio, ingestão edge-sync, segurança e backup opaco BYOK.
type FinanceService struct {
	repo           FinanceRepository
	analyticsRepo  FinanceAnalyticsRepository
	proRepo        FinanceProRepository
	db             *sql.DB
	onSyncComplete func(ctx context.Context, userID string)
}

// NewFinanceService instancia o serviço financeiro (modelo 100% BYOK sem credencial mestra no servidor).
func NewFinanceService(repo FinanceRepository, analyticsRepo ...FinanceAnalyticsRepository) *FinanceService {
	var aRepo FinanceAnalyticsRepository
	if len(analyticsRepo) > 0 {
		aRepo = analyticsRepo[0]
	}
	var db *sql.DB
	if sr, ok := repo.(*sqliteFinanceRepo); ok {
		db = sr.db
	}
	var proRepo FinanceProRepository
	if db != nil {
		proRepo = NewFinanceProRepository(db)
	}
	return &FinanceService{repo: repo, analyticsRepo: aRepo, proRepo: proRepo, db: db}
}

func isGenericInstitutionName(name string) bool {
	n := strings.ToLower(strings.TrimSpace(name))
	return n == "" || n == "meu pluggy" || n == "meupluggy" || n == "pluggy"
}

// SetAnalyticsRepository injeta o repositório analítico financeiro.
func (s *FinanceService) SetAnalyticsRepository(repo FinanceAnalyticsRepository) {
	s.analyticsRepo = repo
}

// SetOnSyncComplete registra um callback assíncrono disparado após ingestão de transações (ex.: SpendingLimitEvaluator).
func (s *FinanceService) SetOnSyncComplete(fn func(ctx context.Context, userID string)) {
	s.onSyncComplete = fn
}

// IngestSyncPayload processa o lote de contas e transações enviado pelo Edge-Sync mobile.
func (s *FinanceService) IngestSyncPayload(ctx context.Context, userID string, payload *domain.FinanceSyncPayload) error {
	if payload == nil {
		return domain.ErrFinanceInvalidPayload
	}

	// 1. Atualizar ou registrar conexão se houver itemId
	connID := payload.ConnectionID
	existingInstName := ""
	if payload.PluggyItemID != "" {
		existing, err := s.repo.GetConnectionByPluggyItemID(ctx, userID, payload.PluggyItemID)
		if err == nil && existing != nil {
			if connID == "" {
				connID = existing.ID
			}
			existingInstName = strings.TrimSpace(existing.InstitutionName)
		} else if len(payload.Accounts) == 0 && len(payload.Investments) == 0 && len(payload.Loans) == 0 {
			// Nunca criar conexão fantasma "UPDATED" no servidor sem contas reais.
			return domain.ErrFinanceInvalidPayload
		}
		if connID == "" {
			connID = uuid.NewString()
		}
		payload.ConnectionID = connID
		now := time.Now().UTC()
		instName := strings.TrimSpace(payload.InstitutionName)
		if isGenericInstitutionName(instName) && !isGenericInstitutionName(existingInstName) {
			instName = existingInstName
		}
		if isGenericInstitutionName(instName) && len(payload.Accounts) > 0 {
			for _, a := range payload.Accounts {
				if cand := normalizeShortIssuer(a.InstitutionName); cand != "" {
					instName = cand
					break
				}
				if cand := normalizeShortIssuer(a.Name); cand != "" && (cand == "Nubank" || cand == "Inter") {
					instName = cand
					break
				}
			}
		}
		if instName == "" {
			instName = "Meu Pluggy"
		}
		payload.InstitutionName = instName
		connectorID := payload.ConnectorID
		if connectorID <= 0 {
			connectorID = 200
		}
		status := payload.Status
		if status == "" {
			status = domain.ConnectionStatusUpdated
		}
		_ = s.repo.UpsertConnection(ctx, &domain.FinanceConnection{
			ID:                    connID,
			UserID:                userID,
			PluggyItemID:          payload.PluggyItemID,
			ConnectorID:           connectorID,
			InstitutionName:       instName,
			LastSyncAt:            &now,
			LastAttemptAt:         &now,
			LastBankRefreshAt:     payload.LastBankRefreshAt,
			PluggyLastUpdatedAt:   payload.PluggyLastUpdatedAt,
			NextAutoSyncAt:        payload.NextAutoSyncAt,
			PluggyExecutionStatus: payload.PluggyExecutionStatus,
			LastErrorCode:         payload.LastErrorCode,
			LastErrorMessage:      payload.LastErrorMessage,
			ConsecutiveFailures:   0,
			ConsentExpiresAt:      payload.ConsentExpiresAt,
			Status:                status,
		})
	}

	// 2. Persistir contas em lote
	if len(payload.Accounts) > 0 {
		batchIssuer := normalizeShortIssuer(payload.InstitutionName)
		if batchIssuer == "" {
			for _, a := range payload.Accounts {
				if a.AccountType == domain.AccountTypeBank {
					if cand := normalizeShortIssuer(a.Name); cand != "" && (cand == "Nubank" || cand == "Inter") {
						batchIssuer = cand
						break
					}
					if cand := normalizeShortIssuer(a.InstitutionName); cand != "" {
						batchIssuer = cand
						break
					}
				}
			}
		}
		for i := range payload.Accounts {
			payload.Accounts[i].UserID = userID
			if payload.Accounts[i].ID == "" {
				payload.Accounts[i].ID = uuid.NewString()
			}
			if payload.Accounts[i].ConnectionID == "" && connID != "" {
				payload.Accounts[i].ConnectionID = connID
			}
			inst := batchIssuer
			if inst == "" {
				inst = strings.TrimSpace(payload.InstitutionName)
			}
			accInst := strings.TrimSpace(payload.Accounts[i].InstitutionName)
			accName := strings.TrimSpace(payload.Accounts[i].Name)
			if !isGenericInstitutionName(inst) {
				if isGenericInstitutionName(accInst) || strings.EqualFold(accInst, accName) {
					payload.Accounts[i].InstitutionName = inst
				}
			}
		}
		if err := s.repo.UpsertAccountsBatch(ctx, userID, payload.Accounts); err != nil {
			return fmt.Errorf("falha ao persistir contas: %w", err)
		}
		// Deduplicação: remove conexões antigas que ficaram vazias após migração de contas para o novo itemId.
		if s.db != nil && connID != "" {
			_, _ = s.db.ExecContext(ctx, `
				DELETE FROM finance_connections
				WHERE user_id = ? AND id <> ?
				  AND NOT EXISTS (SELECT 1 FROM finance_accounts a WHERE a.user_id = finance_connections.user_id AND a.connection_id = finance_connections.id)
				  AND NOT EXISTS (SELECT 1 FROM finance_investments i WHERE i.user_id = finance_connections.user_id AND i.connection_id = finance_connections.id)
				  AND NOT EXISTS (SELECT 1 FROM finance_loans l WHERE l.user_id = finance_connections.user_id AND l.connection_id = finance_connections.id)
			`, userID, connID)
		}
	}

	// 3. Sanitizar descrições de transações contra Prompt Injection e persistir
	if len(payload.Transactions) > 0 {
		for i := range payload.Transactions {
			payload.Transactions[i].UserID = userID
			if payload.Transactions[i].ID == "" {
				payload.Transactions[i].ID = uuid.NewString()
			}
			payload.Transactions[i].Description = SanitizeFinancialDescription(payload.Transactions[i].Description)
			payload.Transactions[i].CleanMerchantName = SanitizeFinancialDescription(payload.Transactions[i].CleanMerchantName)
		}
		if err := s.repo.UpsertTransactionsBatch(ctx, userID, payload.Transactions); err != nil {
			return fmt.Errorf("falha ao persistir transações: %w", err)
		}
		if s.db != nil {
			_, _ = MatchInternalTransfers(ctx, s.db, userID)
		}
		if s.proRepo != nil {
			_, _ = s.proRepo.ApplyAutoTagsForUser(ctx, userID)
			_, _ = s.proRepo.ReconcilePayableBills(ctx, userID)
		}
	}

	// 4. F4: Persistir investimentos e empréstimos do Edge-Sync BYOK (opcional)
	if s.proRepo != nil {
		if len(payload.Investments) > 0 {
			for i := range payload.Investments {
				payload.Investments[i].Name = SanitizeFinancialDescription(payload.Investments[i].Name)
			}
			_ = s.proRepo.UpsertInvestmentsBatch(ctx, userID, connID, payload.Investments)
		}
		if len(payload.Loans) > 0 {
			for i := range payload.Loans {
				payload.Loans[i].ProductName = SanitizeFinancialDescription(payload.Loans[i].ProductName)
			}
			_ = s.proRepo.UpsertLoansBatch(ctx, userID, connID, payload.Loans)
		}
		if s.db != nil {
			_ = SyncRecurringBills(ctx, s.db, userID, time.Now().UTC())
		}
		if _, pErr := s.proRepo.ProjectToAgenda(ctx, userID, time.Now().UTC()); pErr != nil {
			log.Printf("[Finance] ProjectToAgenda falhou para user %s: %v", userID, pErr)
		}
		_ = RunPeriodicAutomations(ctx, s.db, s.proRepo, userID, time.Now().UTC())
	}

	if s.onSyncComplete != nil {
		go s.onSyncComplete(context.Background(), userID)
	}

	return nil
}

// IngestScannedBills grava boletos detectados no Gmail/WhatsApp em finance_payable_bills sem duplicar.
func (s *FinanceService) IngestScannedBills(ctx context.Context, userID, source string, bills []domain.ScannedBill) (int, error) {
	if s.proRepo == nil {
		return 0, nil
	}
	return s.proRepo.IngestScannedBills(ctx, userID, source, bills)
}

// UpdateConnectionStatus atualiza o status operacional e telemetria de uma conexão Open Finance.
func (s *FinanceService) UpdateConnectionStatus(ctx context.Context, userID, connectionID string, upd domain.FinanceConnectionStatusUpdate) error {
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(connectionID) == "" || upd.Status == "" {
		return domain.ErrFinanceInvalidPayload
	}
	if upd.Status == domain.ConnectionStatusUpdated {
		upd.ResetFailures = true
	}
	return s.repo.UpdateConnectionStatus(ctx, userID, connectionID, upd)
}

// GetFinancialSummary obtém o raio-x financeiro enriquecido com alertas proativos.
func (s *FinanceService) GetFinancialSummary(ctx context.Context, userID string) (*domain.FinancialSummary, error) {
	summary, err := s.repo.GetFinancialSummary(ctx, userID, time.Now().UTC())
	if err != nil {
		return nil, err
	}

	// Geração de Alertas Proativos
	if summary.OpenInvoicesTotal > 0 && summary.ConsolidatedBalance < summary.OpenInvoicesTotal {
		deficit := summary.OpenInvoicesTotal - summary.ConsolidatedBalance
		summary.Alerts = append(summary.Alerts, domain.FinanceAlert{
			ID:           "alert-invoice-deficit",
			Kind:         "INVOICE_EXCEEDS_BALANCE",
			Title:        "Atenção com Faturas de Cartão",
			Message:      fmt.Sprintf("Suas faturas abertas superam o saldo em conta em R$ %.2f.", deficit),
			Severity:     "critical",
			ActionLabel:  "Ver Contas",
			ActionPrompt: "Quanto falta para cobrir a fatura do cartão?",
		})
	}

	if summary.SafeToSpendDaily > 0 && summary.SafeToSpendDaily < 30.0 {
		summary.Alerts = append(summary.Alerts, domain.FinanceAlert{
			ID:           "alert-safe-to-spend-low",
			Kind:         "SAFE_TO_SPEND_LOW",
			Title:        "Ritmo de Gastos Apertado",
			Message:      fmt.Sprintf("Seu disponível por dia é de apenas R$ %.2f até o fim do mês.", summary.SafeToSpendDaily),
			Severity:     "warning",
			ActionLabel:  "Ajustar Gastos",
			ActionPrompt: "Como posso economizar até o fim do mês?",
		})
	}

	summary.AttentionAlerts = summary.Alerts
	return summary, nil
}

// UpsertByokBackup valida e armazena o blob opaco cifrado no cliente para o usuário autenticado.
func (s *FinanceService) UpsertByokBackup(ctx context.Context, userID string, ciphertext, nonce []byte, keyVersion int) (*domain.FinanceByokBackup, error) {
	if strings.TrimSpace(userID) == "" {
		return nil, domain.ErrByokBackupInvalid
	}
	if len(ciphertext) == 0 || len(ciphertext) > domain.MaxByokCiphertextBytes {
		return nil, domain.ErrByokBackupInvalid
	}
	if len(nonce) == 0 || len(nonce) > domain.MaxByokNonceBytes {
		return nil, domain.ErrByokBackupInvalid
	}
	if keyVersion < 0 {
		return nil, domain.ErrByokBackupInvalid
	}
	if keyVersion == 0 {
		keyVersion = 1
	}

	backup := &domain.FinanceByokBackup{
		UserID:     userID,
		Ciphertext: ciphertext,
		Nonce:      nonce,
		KeyVersion: keyVersion,
	}
	if err := s.repo.UpsertByokBackup(ctx, backup); err != nil {
		return nil, err
	}
	return backup, nil
}

// GetByokBackup recupera o blob opaco cifrado no cliente pertencente ao usuário autenticado.
func (s *FinanceService) GetByokBackup(ctx context.Context, userID string) (*domain.FinanceByokBackup, error) {
	if strings.TrimSpace(userID) == "" {
		return nil, domain.ErrByokBackupInvalid
	}
	return s.repo.GetByokBackup(ctx, userID)
}

// DeleteByokBackup remove o blob opaco do usuário autenticado.
func (s *FinanceService) DeleteByokBackup(ctx context.Context, userID string) error {
	if strings.TrimSpace(userID) == "" {
		return domain.ErrByokBackupInvalid
	}
	return s.repo.DeleteByokBackup(ctx, userID)
}

// CreateConnection cadastra uma nova conexão manualmente.
func (s *FinanceService) CreateConnection(ctx context.Context, conn *domain.FinanceConnection) error {
	return s.repo.UpsertConnection(ctx, conn)
}

// ListConnections retorna todas as instituições conectadas do usuário.
func (s *FinanceService) ListConnections(ctx context.Context, userID string) ([]domain.FinanceConnection, error) {
	return s.repo.ListConnections(ctx, userID)
}

// DeleteConnection desconecta e expurga os dados de uma instituição.
func (s *FinanceService) DeleteConnection(ctx context.Context, userID, connectionID string) error {
	if err := s.repo.DeleteConnection(ctx, userID, connectionID); err != nil {
		return err
	}
	if s.db != nil {
		_ = SyncRecurringBills(ctx, s.db, userID, time.Now().UTC())
	}
	if s.proRepo != nil {
		if _, pErr := s.proRepo.ProjectToAgenda(ctx, userID, time.Now().UTC()); pErr != nil {
			log.Printf("[Finance] ProjectToAgenda após delete falhou para user %s: %v", userID, pErr)
		}
	}
	return nil
}

// DeleteAllConnections desconecta todas as instituições Open Finance e limpa a projeção financeira da Agenda.
func (s *FinanceService) DeleteAllConnections(ctx context.Context, userID string) error {
	if err := s.repo.DeleteAllConnections(ctx, userID); err != nil {
		return err
	}
	if s.proRepo != nil {
		if _, pErr := s.proRepo.ProjectToAgenda(ctx, userID, time.Now().UTC()); pErr != nil {
			log.Printf("[Finance] ProjectToAgenda após delete-all falhou para user %s: %v", userID, pErr)
		}
	}
	return nil
}

// ListAccounts lista todas as contas bancárias do usuário.
func (s *FinanceService) ListAccounts(ctx context.Context, userID string) ([]domain.FinanceAccount, error) {
	return s.repo.ListAccounts(ctx, userID)
}

// ListTransactions lista transações com paginação.
func (s *FinanceService) ListTransactions(ctx context.Context, userID string, limit, offset int) ([]domain.FinanceTransaction, error) {
	return s.repo.ListTransactions(ctx, userID, limit, offset)
}

// SanitizeFinancialDescription neutraliza tentativas de prompt injection em extratos bancários.
func SanitizeFinancialDescription(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	clean := reSanitizeControls.ReplaceAllString(trimmed, " ")

	var sb strings.Builder
	sb.Grow(len(clean))
	for _, r := range clean {
		if r == '\u200B' || r == '\u200C' || r == '\u200D' || r == '\uFEFF' || r < 32 {
			continue
		}
		sb.WriteRune(r)
	}
	clean = sb.String()

	clean = reUntrustedCloseTag.ReplaceAllString(clean, "[escaped_closed_tag]")
	clean = reUntrustedOpenTag.ReplaceAllString(clean, "[escaped_open_tag")
	clean = reUntrustedUserCloseTag.ReplaceAllString(clean, "[escaped_closed_tag]")
	clean = reUntrustedUserOpenTag.ReplaceAllString(clean, "[escaped_open_tag]")
	clean = strings.ReplaceAll(clean, "```", "")
	clean = rePromptInjectionPatterns.ReplaceAllLiteralString(clean, "[REDACTED]")
	clean = strings.TrimSpace(clean)

	runes := []rune(clean)
	if len(runes) > 200 {
		clean = strings.TrimSpace(string(runes[:200]))
	}
	return clean
}
