package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/google/uuid"
	"strings"
	"time"
)

var (
	ErrDuplicatePendingConfirmation = errors.New("confirmação duplicada já pendente")
	ErrConfirmationAlreadyResolved  = errors.New("a confirmação já foi resolvida anteriormente")
	ErrConfirmationCancelled        = errors.New("a confirmação foi cancelada pelo usuário")
	ErrUnauthorizedTenant           = errors.New("usuário não autorizado para esta confirmação")
)

// CreatePendingRequest encapsula a solicitação de suspensão de ação no gate.
type CreatePendingRequest struct {
	UserID          string
	ThreadID        string
	Channel         string
	ToolsetName     string
	Operation       string
	ArgumentsJSON   string
	PreviewJSON     string
	InputSchemaJSON string
	IdempotencyKey  string
	TaintedContext  bool
	TTL             time.Duration
}

// ImplicitFeedbackRecorder registra aprendizado operacional quando o usuário rejeita ou edita uma ação no gate.
type ImplicitFeedbackRecorder interface {
	RecordImplicitFeedback(ctx context.Context, userID, toolName, action, reason string) error
}

// ConfirmationGateService fornece a interface de alto nível para o Confirmation Gate.
type ConfirmationGateService struct {
	fsm              *ConfirmationStateMachine
	db               *sql.DB
	feedbackRecorder ImplicitFeedbackRecorder
}

// NewConfirmationGateService cria o serviço.
func NewConfirmationGateService(db *sql.DB) *ConfirmationGateService {
	return &ConfirmationGateService{
		fsm: NewConfirmationStateMachine(db),
		db:  db,
	}
}

// SetFeedbackRecorder conecta o worker de consolidação para registrar rejeições e edições como feedback implícito.
func (s *ConfirmationGateService) SetFeedbackRecorder(recorder ImplicitFeedbackRecorder) {
	s.feedbackRecorder = recorder
}

// CreatePending registra uma nova pendência de confirmação.
func (s *ConfirmationGateService) CreatePending(ctx context.Context, req *CreatePendingRequest) (*PendingConfirmationRecord, error) {
	now := time.Now().UTC()
	_ = s.fsm.ExpireStaleForUser(ctx, req.UserID, now)

	recordID := uuid.New().String()
	idempotencyKey := strings.TrimSpace(req.IdempotencyKey)
	if idempotencyKey != "" {
		// Checa se já existe item suspenso com a mesma idempotency key
		query := `
			SELECT id, user_id, thread_id, channel, toolset_name, operation,
			       arguments_json, preview_json, COALESCE(input_schema_json, ''), idempotency_key, tainted_context,
			       status, expires_at, resolved_at, execution_result_json, created_at
			FROM pending_confirmations
			WHERE user_id = ? AND idempotency_key = ? AND status = 'SUSPENDED'
		`
		row := s.db.QueryRowContext(ctx, query, req.UserID, idempotencyKey)
		existing, err := scanPendingConfirmation(row)
		if err == nil && existing != nil {
			if !now.After(existing.ExpiresAt) {
				return existing, nil
			}
			_ = s.fsm.ExpireAction(ctx, existing.ID)
		}
	} else {
		_ = s.fsm.SupersedePendingForOperation(ctx, req.UserID, req.ThreadID, req.ToolsetName, req.Operation, now)
		idempotencyKey = fmt.Sprintf("%s:%s:%s:%s", req.UserID, req.ToolsetName, req.Operation, recordID)
	}

	ttl := req.TTL
	if ttl == 0 {
		ttl = 24 * time.Hour
	}

	record := &PendingConfirmationRecord{
		ID:              recordID,
		UserID:          req.UserID,
		ThreadID:        req.ThreadID,
		Channel:         req.Channel,
		ToolsetName:     req.ToolsetName,
		Operation:       req.Operation,
		ArgumentsJSON:   req.ArgumentsJSON,
		PreviewJSON:     req.PreviewJSON,
		InputSchemaJSON: req.InputSchemaJSON,
		IdempotencyKey:  idempotencyKey,
		TaintedContext:  req.TaintedContext,
		Status:          StatusSuspended,
		ExpiresAt:       now.Add(ttl),
		CreatedAt:       now,
	}

	return s.fsm.SuspendAction(ctx, record)
}

// GetByID busca uma confirmação validando isolamento por tenant.
func (s *ConfirmationGateService) GetByID(ctx context.Context, id, userID string) (*PendingConfirmationRecord, error) {
	p, err := s.fsm.GetPending(ctx, id)
	if err != nil {
		return nil, err
	}
	if p.UserID != userID {
		return nil, ErrUnauthorizedTenant
	}
	return p, nil
}

// Resume aprova a confirmação e transiciona para RESUMED.
func (s *ConfirmationGateService) Resume(ctx context.Context, id, userID string) (*PendingConfirmationRecord, error) {
	p, err := s.GetByID(ctx, id, userID)
	if err != nil {
		return nil, err
	}

	if p.Status == StatusResumed {
		return nil, ErrConfirmationAlreadyResolved
	}
	if p.Status == StatusCancelled {
		return nil, ErrConfirmationCancelled
	}
	if time.Now().After(p.ExpiresAt) {
		_ = s.fsm.ExpireAction(ctx, id)
		return nil, ErrConfirmationExpired
	}

	now := time.Now().UTC()
	err = s.fsm.ResumeAction(ctx, id, map[string]any{"resumed_at": now})
	if err != nil {
		if errors.Is(err, ErrConfirmationNotPending) {
			return nil, ErrConfirmationAlreadyResolved
		}
		return nil, err
	}

	p.Status = StatusResumed
	p.ResolvedAt = &now
	return p, nil
}

// ResumeWithInputs mescla os inputs preenchidos pelo usuário na elicitação mid-tool e retoma em fast-path.
func (s *ConfirmationGateService) ResumeWithInputs(ctx context.Context, id, userID string, inputs map[string]any) (*PendingConfirmationRecord, error) {
	p, err := s.GetByID(ctx, id, userID)
	if err != nil {
		return nil, err
	}
	if p.Status == StatusResumed {
		return nil, ErrConfirmationAlreadyResolved
	}
	if p.Status == StatusCancelled {
		return nil, ErrConfirmationCancelled
	}
	if time.Now().After(p.ExpiresAt) {
		_ = s.fsm.ExpireAction(ctx, id)
		return nil, ErrConfirmationExpired
	}

	mergedJSON := mergeInputsIntoArgumentsJSON(p.ArgumentsJSON, inputs)
	now := time.Now().UTC()
	resBytes, _ := json.Marshal(map[string]any{"resumed_at": now, "inputs": inputs})

	query := `
		UPDATE pending_confirmations
		SET arguments_json = ?, status = ?, resolved_at = ?, execution_result_json = ?
		WHERE id = ? AND user_id = ? AND status = ?
	`
	affected, err := database.ExecuteQueuedWriteRows(ctx, func() (sql.Result, error) {
		return s.db.ExecContext(ctx, query, mergedJSON, string(StatusResumed), now, string(resBytes), id, userID, string(StatusSuspended))
	})
	if err != nil {
		return nil, err
	}
	if affected == 0 {
		return nil, ErrConfirmationAlreadyResolved
	}
	p.ArgumentsJSON = mergedJSON
	p.Status = StatusResumed
	p.ResolvedAt = &now
	if s.feedbackRecorder != nil && len(inputs) > 0 {
		keys := make([]string, 0, len(inputs))
		for k := range inputs {
			keys = append(keys, k)
		}
		_ = s.feedbackRecorder.RecordImplicitFeedback(ctx, p.UserID, p.ToolsetName, p.Operation, fmt.Sprintf("usuário ajustou parâmetros (%s) antes de confirmar %s", strings.Join(keys, ", "), p.Operation))
	}
	return p, nil
}

func mergeInputsIntoArgumentsJSON(rawArgs string, inputs map[string]any) string {
	if len(inputs) == 0 {
		return rawArgs
	}
	argsMap := map[string]any{}
	if strings.TrimSpace(rawArgs) != "" {
		_ = json.Unmarshal([]byte(rawArgs), &argsMap)
	}
	for k, v := range inputs {
		argsMap[k] = v
	}
	if nested, ok := argsMap["params"].(map[string]any); ok {
		for k, v := range inputs {
			nested[k] = v
		}
		argsMap["params"] = nested
	}
	encoded, err := json.Marshal(argsMap)
	if err != nil {
		return rawArgs
	}
	return string(encoded)
}

// Cancel cancela a confirmação pendente.
func (s *ConfirmationGateService) Cancel(ctx context.Context, id, userID string) error {
	return s.CancelWithReason(ctx, id, userID, "")
}

// CancelWithReason cancela a confirmação pendente e registra feedback implícito de rejeição quando configurado.
func (s *ConfirmationGateService) CancelWithReason(ctx context.Context, id, userID, reason string) error {
	p, err := s.GetByID(ctx, id, userID)
	if err != nil {
		return err
	}
	if p.Status != StatusSuspended {
		return ErrConfirmationAlreadyResolved
	}
	if err := s.fsm.CancelAction(ctx, id); err != nil {
		return err
	}
	if s.feedbackRecorder != nil {
		effectiveReason := strings.TrimSpace(reason)
		if effectiveReason == "" {
			effectiveReason = fmt.Sprintf("usuário cancelou/rejeitou a ação %s (%s)", p.Operation, p.ToolsetName)
		}
		_ = s.feedbackRecorder.RecordImplicitFeedback(ctx, p.UserID, p.ToolsetName, p.Operation, effectiveReason)
	}
	return nil
}

// GetLatestPending busca a última confirmação pendente ativa do usuário/thread.
func (s *ConfirmationGateService) GetLatestPending(ctx context.Context, userID, threadID string) (*PendingConfirmationRecord, error) {
	if s.db == nil || strings.TrimSpace(userID) == "" {
		return nil, sql.ErrNoRows
	}

	now := time.Now().UTC()
	query := `
		SELECT id, user_id, thread_id, channel, toolset_name, operation,
		       arguments_json, preview_json, COALESCE(input_schema_json, ''), idempotency_key, tainted_context,
		       status, expires_at, resolved_at, execution_result_json, created_at
		FROM pending_confirmations
		WHERE user_id = ? AND (thread_id = ? OR ? = '') AND status = 'SUSPENDED' AND expires_at > ?
		ORDER BY created_at DESC
		LIMIT 1
	`
	row := s.db.QueryRowContext(ctx, query, userID, threadID, threadID, now)
	p, err := scanPendingConfirmation(row)
	if err != nil {
		if (errors.Is(err, sql.ErrNoRows) || errors.Is(err, ErrConfirmationNotFound)) && threadID != "" {
			// Fallback: busca qualquer pendência recente do usuário em outra thread (ex: iniciou no app e confirmou na voz)
			queryAny := `
				SELECT id, user_id, thread_id, channel, toolset_name, operation,
				       arguments_json, preview_json, COALESCE(input_schema_json, ''), idempotency_key, tainted_context,
				       status, expires_at, resolved_at, execution_result_json, created_at
				FROM pending_confirmations
				WHERE user_id = ? AND status = 'SUSPENDED' AND expires_at > ?
				ORDER BY created_at DESC
				LIMIT 1
			`
			rowAny := s.db.QueryRowContext(ctx, queryAny, userID, now)
			pAny, errAny := scanPendingConfirmation(rowAny)
			if errAny != nil || pAny == nil || now.After(pAny.ExpiresAt) {
				if errAny == nil && pAny != nil && now.After(pAny.ExpiresAt) {
					return nil, ErrConfirmationExpired
				}
				return nil, errAny
			}
			return pAny, nil
		}
		return nil, err
	}
	if p != nil && now.After(p.ExpiresAt) {
		return nil, ErrConfirmationExpired
	}
	return p, nil
}

// SaveExecutionResult persiste o resultado da execução da ferramenta na tabela.
func (s *ConfirmationGateService) SaveExecutionResult(ctx context.Context, id, resultJSON string) error {
	if s.db == nil || strings.TrimSpace(id) == "" {
		return nil
	}
	query := `UPDATE pending_confirmations SET execution_result_json = ? WHERE id = ?`
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := s.db.ExecContext(ctx, query, resultJSON, id)
		return err
	})
}
