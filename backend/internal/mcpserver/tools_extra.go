package mcpserver

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/google/uuid"
)

func (s *Server) callExtraTool(ctx context.Context, tok *AuthTokenInfo, name string, rawArgs json.RawMessage) (map[string]any, bool, bool) {
	deny := func(scope string) (map[string]any, bool, bool) {
		return map[string]any{"error": "escopo insuficiente", "required_scope": scope}, true, true
	}
	switch name {
	case "vito_chat_history":
		if !tok.HasScope("chat") {
			return deny("chat")
		}
		var args struct {
			ThreadID string `json:"thread_id"`
			Limit    int    `json:"limit"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		if args.Limit <= 0 || args.Limit > 50 {
			args.Limit = 20
		}
		res := s.querySimpleRows(ctx, `SELECT id, role, content, created_at FROM conversation_turns WHERE user_id = ? AND thread_id = ? ORDER BY created_at DESC LIMIT ?`, tok.UserID, args.ThreadID, args.Limit)
		return res, false, true

	case "vito_chat_cancel":
		if !tok.HasScope("chat") {
			return deny("chat")
		}
		var args struct {
			TurnID string `json:"turn_id"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		return map[string]any{"turn_id": args.TurnID, "status": "cancel_requested"}, false, true

	case "vito_finance_transactions":
		if !tok.HasScope("read") {
			return deny("read")
		}
		var args struct {
			Query string `json:"query"`
			Limit int    `json:"limit"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		if args.Limit <= 0 || args.Limit > 50 {
			args.Limit = 25
		}
		like := "%" + strings.TrimSpace(args.Query) + "%"
		res := s.querySimpleRows(ctx, `SELECT id, description, amount, occurred_at, COALESCE(category,'') FROM finance_transactions WHERE user_id = ? AND (? = '%%' OR description LIKE ?) ORDER BY occurred_at DESC LIMIT ?`, tok.UserID, like, like, args.Limit)
		return res, false, true

	case "vito_event_create":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			Title     string `json:"title"`
			StartTime string `json:"start_time"`
			EndTime   string `json:"end_time"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.Title) == "" || strings.TrimSpace(args.StartTime) == "" {
			return map[string]any{"error": "title e start_time obrigatórios"}, true, true
		}
		id := uuid.NewString()
		nowStr := time.Now().UTC().Format(time.RFC3339)
		endTime := strings.TrimSpace(args.EndTime)
		if endTime == "" {
			endTime = args.StartTime
		}
		_, err := s.cfg.WriteDB.ExecContext(ctx, `INSERT INTO events (id, user_id, title, start_at, end_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			id, tok.UserID, strings.TrimSpace(args.Title), args.StartTime, endTime, nowStr, nowStr)
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		s.logMCPAction(ctx, tok, "event_created", "Evento criado via MCP", args.Title)
		return map[string]any{"id": id, "title": args.Title, "created": true}, false, true

	case "vito_event_update":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			ID        string `json:"id"`
			Title     string `json:"title"`
			StartTime string `json:"start_time"`
			EndTime   string `json:"end_time"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.ID) == "" {
			return map[string]any{"error": "id obrigatório"}, true, true
		}
		nowStr := time.Now().UTC().Format(time.RFC3339)
		_, err := s.cfg.WriteDB.ExecContext(ctx, `UPDATE events SET title = COALESCE(NULLIF(?,''), title), start_at = COALESCE(NULLIF(?,''), start_at), end_at = COALESCE(NULLIF(?,''), end_at), updated_at = ? WHERE id = ? AND user_id = ?`,
			args.Title, args.StartTime, args.EndTime, nowStr, args.ID, tok.UserID)
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		s.logMCPAction(ctx, tok, "event_updated", "Evento atualizado via MCP", args.ID)
		return map[string]any{"id": args.ID, "updated": true}, false, true

	case "vito_memory_update":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			ID      string `json:"id"`
			Content string `json:"content"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.ID) == "" || strings.TrimSpace(args.Content) == "" {
			return map[string]any{"error": "id e content obrigatórios"}, true, true
		}
		nowStr := time.Now().UTC().Format(time.RFC3339)
		_, err := s.cfg.WriteDB.ExecContext(ctx, `UPDATE memories SET content = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
			strings.TrimSpace(args.Content), nowStr, args.ID, tok.UserID)
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		s.logMCPAction(ctx, tok, "memory_updated", "Memória atualizada via MCP", args.ID)
		return map[string]any{"id": args.ID, "updated": true}, false, true

	case "vito_memory_forget":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		_, err := s.cfg.WriteDB.ExecContext(ctx, `DELETE FROM memories WHERE id = ? AND user_id = ?`, args.ID, tok.UserID)
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		s.logMCPAction(ctx, tok, "memory_forgotten", "Memória esquecida via MCP", args.ID)
		return map[string]any{"id": args.ID, "deleted": true}, false, true

	case "vito_memory_reset":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			Confirmation        string `json:"confirmation"`
			IncludeLearnedRules bool   `json:"include_learned_rules"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil || !strings.EqualFold(strings.TrimSpace(args.Confirmation), "RESETAR") {
			return map[string]any{"error": "confirmação inválida: envie confirmation='RESETAR'"}, true, true
		}
		if s.cfg.MemoryHierarchy == nil {
			return map[string]any{"error": "MemoryHierarchy não configurado"}, true, true
		}
		counts, err := s.cfg.MemoryHierarchy.ResetByUserWithOptions(ctx, tok.UserID, args.IncludeLearnedRules)
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		if s.cfg.MemoryFactRepo != nil {
			s.cfg.MemoryFactRepo.InvalidateUserVecCache(tok.UserID)
		}
		s.logMCPAction(ctx, tok, "memory_reset", "Memórias pessoais resetadas via MCP", "RESETAR")
		return map[string]any{"success": true, "deleted": counts}, false, true

	case "vito_finance_upcoming_months":
		if !tok.HasScope("read") {
			return deny("read")
		}
		var args struct {
			Months int    `json:"months"`
			Scope  string `json:"scope"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		res, err := finance.BuildUpcomingMonthsProjection(ctx, s.cfg.ReadDB, tok.UserID, args.Months, args.Scope, time.Now().UTC())
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		return map[string]any{"projection": res}, false, true

	case "vito_finance_best_card_today":
		if !tok.HasScope("read") {
			return deny("read")
		}
		var args struct {
			AmountCents int64 `json:"amount_cents"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		res, err := finance.RecommendBestCardToday(ctx, s.cfg.ReadDB, tok.UserID, args.AmountCents, time.Now().UTC())
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		return map[string]any{"recommendation": res}, false, true

	case "vito_finance_goals":
		if !tok.HasScope("read") {
			return deny("read")
		}
		goals, err := finance.ListGoals(ctx, s.cfg.ReadDB, tok.UserID, time.Now().UTC())
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		return map[string]any{"goals": goals}, false, true

	case "vito_finance_budget_alerts":
		if !tok.HasScope("read") {
			return deny("read")
		}
		alerts, err := finance.ListBudgetAlerts(ctx, s.cfg.ReadDB, tok.UserID, time.Now().UTC())
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		return map[string]any{"alerts": alerts}, false, true

	case "vito_finance_retrospective":
		if !tok.HasScope("read") {
			return deny("read")
		}
		var args struct {
			Period string `json:"period"`
			Scope  string `json:"scope"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		rep, err := finance.BuildRetrospective(ctx, s.cfg.ReadDB, tok.UserID, args.Period, args.Scope, time.Now().UTC())
		if err != nil {
			return map[string]any{"error": err.Error()}, true, true
		}
		return map[string]any{"retrospective": rep}, false, true
	}
	return nil, false, false
}
