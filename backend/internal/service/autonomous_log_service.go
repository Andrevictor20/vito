package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	ActionEventCreated       = "event_created"
	ActionTaskArchived       = "task_archived"
	ActionRoutineUpdated     = "routine_updated"
	ActionFinanceRuleApplied = "finance_rule_applied"
	ActionLoopClosed         = "loop_closed"

	DefaultUndoWindow = 10 * time.Second
)

var (
	ErrActionNotFound      = errors.New("ação autônoma não encontrada")
	ErrActionUndoUnsupported = errors.New("esta ação não suporta desfazer automático")
)

// AutonomousAction representa um registro auditável em autonomous_action_log.
type AutonomousAction struct {
	ID              string         `json:"id"`
	UserID          string         `json:"user_id"`
	ActionType      string         `json:"action_type"`
	Title           string         `json:"title"`
	Summary         string         `json:"summary"`
	SourceToolkit   string         `json:"source_toolkit,omitempty"`
	SourceRoutineID string         `json:"source_routine_id,omitempty"`
	UndoSupported   bool           `json:"undo_supported"`
	UndoPayload     map[string]any `json:"undo_payload,omitempty"`
	UndoExpiresAt   string         `json:"undo_expires_at,omitempty"`
	UndoneAt        string         `json:"undone_at,omitempty"`
	CreatedAt       string         `json:"created_at"`
}

// UndoResult devolve o resultado idempotente de POST /api/v1/actions/{id}/undo.
type UndoResult struct {
	ActionID      string `json:"action_id"`
	ActionType    string `json:"action_type"`
	Undone        bool   `json:"undone"`
	AlreadyUndone bool   `json:"already_undone"`
	Message       string `json:"message"`
	UndoneAt      string `json:"undone_at"`
}

// RecordAutonomousActionInput é a entrada para registrar uma ação autônoma.
type RecordAutonomousActionInput struct {
	UserID          string
	ActionType      string
	Title           string
	Summary         string
	SourceToolkit   string
	SourceRoutineID string
	UndoSupported   bool
	UndoPayload     map[string]any
	UndoWindow      time.Duration
}

// AutonomousLogService gerencia o log auditável e compensadores determinísticos de desfazer.
type AutonomousLogService struct {
	db            *sql.DB
	onFinanceUndo func(ctx context.Context, userID string)
}

// NewAutonomousLogService instancia o serviço sobre o SQLite compartilhado.
func NewAutonomousLogService(db *sql.DB) *AutonomousLogService {
	return &AutonomousLogService{db: db}
}

// SetFinanceUndoHook registra callback opcional para re-reconciliar transações após desfazer regra financeira.
func (s *AutonomousLogService) SetFinanceUndoHook(fn func(ctx context.Context, userID string)) {
	s.onFinanceUndo = fn
}

// Record grava uma nova ação executada automaticamente pelo Vito.
func (s *AutonomousLogService) Record(ctx context.Context, in RecordAutonomousActionInput) (*AutonomousAction, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("autonomous log service indisponível")
	}
	userID := strings.TrimSpace(in.UserID)
	if userID == "" {
		return nil, errors.New("user_id obrigatório")
	}
	actionType := strings.TrimSpace(in.ActionType)
	if actionType == "" {
		return nil, errors.New("action_type obrigatório")
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = actionType
	}
	summary := strings.TrimSpace(in.Summary)
	if summary == "" {
		summary = title
	}

	payloadJSON := "{}"
	if len(in.UndoPayload) > 0 {
		raw, err := json.Marshal(in.UndoPayload)
		if err != nil {
			return nil, fmt.Errorf("serializar undo_payload: %w", err)
		}
		payloadJSON = string(raw)
	}

	now := time.Now().UTC()
	createdAt := now.Format(time.RFC3339)
	expiresAt := ""
	if in.UndoSupported {
		win := in.UndoWindow
		if win <= 0 {
			win = DefaultUndoWindow
		}
		expiresAt = now.Add(win).Format(time.RFC3339)
	}

	id := uuid.NewString()
	undoInt := 0
	if in.UndoSupported {
		undoInt = 1
	}

	_, err := s.db.ExecContext(ctx, `
		INSERT INTO autonomous_action_log (
			id, user_id, action_type, title, summary,
			source_toolkit, source_routine_id, undo_supported,
			undo_payload_json, undo_expires_at, undone_at, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
	`, id, userID, actionType, title, summary,
		nullIfEmpty(in.SourceToolkit), nullIfEmpty(in.SourceRoutineID), undoInt,
		payloadJSON, nullIfEmpty(expiresAt), createdAt)
	if err != nil {
		return nil, fmt.Errorf("inserir autonomous_action_log: %w", err)
	}

	return &AutonomousAction{
		ID:              id,
		UserID:          userID,
		ActionType:      actionType,
		Title:           title,
		Summary:         summary,
		SourceToolkit:   strings.TrimSpace(in.SourceToolkit),
		SourceRoutineID: strings.TrimSpace(in.SourceRoutineID),
		UndoSupported:   in.UndoSupported,
		UndoPayload:     in.UndoPayload,
		UndoExpiresAt:   expiresAt,
		CreatedAt:       createdAt,
	}, nil
}

// List retorna as ações autônomas recentes do usuário para a tela "O que o Vito fez por você".
func (s *AutonomousLogService) List(ctx context.Context, userID string, limit int) ([]AutonomousAction, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("autonomous log service indisponível")
	}
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, user_id, action_type, title, summary,
		       COALESCE(source_toolkit, ''), COALESCE(source_routine_id, ''),
		       undo_supported, COALESCE(undo_payload_json, '{}'),
		       COALESCE(undo_expires_at, ''), COALESCE(undone_at, ''), created_at
		FROM autonomous_action_log
		WHERE user_id = ?
		ORDER BY created_at DESC
		LIMIT ?
	`, strings.TrimSpace(userID), limit)
	if err != nil {
		return nil, fmt.Errorf("listar autonomous_action_log: %w", err)
	}
	defer rows.Close()

	out := make([]AutonomousAction, 0)
	for rows.Next() {
		var a AutonomousAction
		var undoInt int
		var payloadRaw string
		if err := rows.Scan(
			&a.ID, &a.UserID, &a.ActionType, &a.Title, &a.Summary,
			&a.SourceToolkit, &a.SourceRoutineID,
			&undoInt, &payloadRaw,
			&a.UndoExpiresAt, &a.UndoneAt, &a.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan autonomous_action_log: %w", err)
		}
		a.UndoSupported = undoInt == 1
		if strings.TrimSpace(payloadRaw) != "" && payloadRaw != "{}" {
			var m map[string]any
			if err := json.Unmarshal([]byte(payloadRaw), &m); err == nil {
				a.UndoPayload = m
			}
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// Undo executa o compensador determinístico de forma idempotente e marca undone_at.
func (s *AutonomousLogService) Undo(ctx context.Context, userID, actionID string) (*UndoResult, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("autonomous log service indisponível")
	}
	userID = strings.TrimSpace(userID)
	actionID = strings.TrimSpace(actionID)
	if userID == "" || actionID == "" {
		return nil, ErrActionNotFound
	}

	var actionType, payloadRaw, undoneAt string
	var undoInt int
	err := s.db.QueryRowContext(ctx, `
		SELECT action_type, undo_supported, COALESCE(undo_payload_json, '{}'), COALESCE(undone_at, '')
		FROM autonomous_action_log
		WHERE id = ? AND user_id = ?
	`, actionID, userID).Scan(&actionType, &undoInt, &payloadRaw, &undoneAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrActionNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("buscar ação autônoma: %w", err)
	}

	if undoneAt != "" {
		return &UndoResult{
			ActionID:      actionID,
			ActionType:    actionType,
			Undone:        true,
			AlreadyUndone: true,
			Message:       "Esta ação já havia sido desfeita.",
			UndoneAt:      undoneAt,
		}, nil
	}
	if undoInt != 1 {
		return nil, ErrActionUndoUnsupported
	}

	payload := map[string]any{}
	if strings.TrimSpace(payloadRaw) != "" {
		_ = json.Unmarshal([]byte(payloadRaw), &payload)
	}

	msg, err := s.runCompensator(ctx, userID, actionType, payload)
	if err != nil {
		return nil, err
	}

	nowStr := time.Now().UTC().Format(time.RFC3339)
	res, err := s.db.ExecContext(ctx, `
		UPDATE autonomous_action_log
		SET undone_at = ?
		WHERE id = ? AND user_id = ? AND undone_at IS NULL
	`, nowStr, actionID, userID)
	if err != nil {
		return nil, fmt.Errorf("marcar undone_at: %w", err)
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		// Corrida entre duas requisições simultâneas: lê valor gravado e mantém idempotência.
		var existing string
		_ = s.db.QueryRowContext(ctx, `SELECT COALESCE(undone_at, '') FROM autonomous_action_log WHERE id = ? AND user_id = ?`, actionID, userID).Scan(&existing)
		return &UndoResult{
			ActionID:      actionID,
			ActionType:    actionType,
			Undone:        true,
			AlreadyUndone: true,
			Message:       "Esta ação já havia sido desfeita.",
			UndoneAt:      existing,
		}, nil
	}

	if actionType == ActionFinanceRuleApplied && s.onFinanceUndo != nil {
		s.onFinanceUndo(ctx, userID)
	}

	return &UndoResult{
		ActionID:      actionID,
		ActionType:    actionType,
		Undone:        true,
		AlreadyUndone: false,
		Message:       msg,
		UndoneAt:      nowStr,
	}, nil
}

// UndoLatest desfaz a ação autônoma reversível mais recente do usuário (suporte ao comando falado "desfaz isso").
func (s *AutonomousLogService) UndoLatest(ctx context.Context, userID string) (*UndoResult, error) {
	var actionID string
	err := s.db.QueryRowContext(ctx, `
		SELECT id
		FROM autonomous_action_log
		WHERE user_id = ? AND undo_supported = 1 AND undone_at IS NULL
		ORDER BY created_at DESC
		LIMIT 1
	`, strings.TrimSpace(userID)).Scan(&actionID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrActionNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("buscar última ação reversível: %w", err)
	}
	return s.Undo(ctx, userID, actionID)
}

func (s *AutonomousLogService) runCompensator(ctx context.Context, userID, actionType string, payload map[string]any) (string, error) {
	str := func(k string) string {
		if v, ok := payload[k]; ok && v != nil {
			return strings.TrimSpace(fmt.Sprint(v))
		}
		return ""
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)

	switch actionType {
	case ActionEventCreated:
		eventID := str("event_id")
		if eventID == "" {
			return "Evento não informado no payload de undo.", nil
		}
		if _, err := s.db.ExecContext(ctx, `DELETE FROM events WHERE id = ? AND user_id = ?`, eventID, userID); err != nil {
			return "", fmt.Errorf("desfazer evento: %w", err)
		}
		return "Compromisso removido da sua agenda.", nil

	case ActionTaskArchived:
		todoID := str("todo_id")
		prevStatus := str("previous_status")
		if prevStatus == "" {
			prevStatus = "pending"
		}
		if todoID == "" {
			return "Tarefa não informada no payload de undo.", nil
		}
		if _, err := s.db.ExecContext(ctx, `UPDATE todos SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?`, prevStatus, nowStr, todoID, userID); err != nil {
			return "", fmt.Errorf("restaurar tarefa: %w", err)
		}
		return "Tarefa restaurada para sua lista.", nil

	case ActionRoutineUpdated:
		routineID := str("routine_id")
		if routineID == "" {
			return "Rotina não informada no payload de undo.", nil
		}
		prevGoal := str("previous_goal_text")
		prevSchedule := str("previous_schedule_label")
		if _, hasEnabled := payload["previous_enabled"]; hasEnabled {
			enabledInt := 0
			if b, ok := payload["previous_enabled"].(bool); ok && b {
				enabledInt = 1
			} else if f, ok := payload["previous_enabled"].(float64); ok && f != 0 {
				enabledInt = 1
			}
			_, err := s.db.ExecContext(ctx, `
				UPDATE routines
				SET enabled = ?,
				    goal_text = CASE WHEN ? != '' THEN ? ELSE goal_text END,
				    schedule_label = CASE WHEN ? != '' THEN ? ELSE schedule_label END,
				    updated_at = ?
				WHERE id = ? AND user_id = ?
			`, enabledInt, prevGoal, prevGoal, prevSchedule, prevSchedule, nowStr, routineID, userID)
			if err != nil {
				return "", fmt.Errorf("restaurar rotina: %w", err)
			}
		} else {
			_, err := s.db.ExecContext(ctx, `
				UPDATE routines
				SET goal_text = CASE WHEN ? != '' THEN ? ELSE goal_text END,
				    schedule_label = CASE WHEN ? != '' THEN ? ELSE schedule_label END,
				    updated_at = ?
				WHERE id = ? AND user_id = ?
			`, prevGoal, prevGoal, prevSchedule, prevSchedule, nowStr, routineID, userID)
			if err != nil {
				return "", fmt.Errorf("restaurar rotina: %w", err)
			}
		}
		return "Configuração anterior da rotina restaurada.", nil

	case ActionFinanceRuleApplied:
		ruleID := str("rule_id")
		if ruleID == "" {
			return "Regra financeira não informada no payload de undo.", nil
		}
		if _, err := s.db.ExecContext(ctx, `DELETE FROM finance_rules WHERE id = ? AND user_id = ?`, ruleID, userID); err != nil {
			return "", fmt.Errorf("remover finance_rule: %w", err)
		}
		return "Regra financeira removida.", nil

	case ActionLoopClosed:
		loopID := str("loop_id")
		if loopID == "" {
			return "Loop não informado no payload de undo.", nil
		}
		if _, err := s.db.ExecContext(ctx, `UPDATE open_loops SET status = 'open', resolved_at = NULL WHERE id = ? AND user_id = ?`, loopID, userID); err != nil {
			return "", fmt.Errorf("reabrir open_loop: %w", err)
		}
		return "Pendência reaberta no radar do Vito.", nil

	default:
		return "", ErrActionUndoUnsupported
	}
}

func nullIfEmpty(s string) any {
	t := strings.TrimSpace(s)
	if t == "" {
		return nil
	}
	return t
}
