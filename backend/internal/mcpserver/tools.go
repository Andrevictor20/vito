package mcpserver

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
)

type toolDef struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

func (s *Server) listToolDefinitions() []toolDef {
	obj := func(props map[string]any, req ...string) map[string]any {
		m := map[string]any{"type": "object", "properties": props}
		if len(req) > 0 {
			m["required"] = req
		}
		return m
	}
	return []toolDef{
		{Name: "vito_chat", Description: "Envia um turno real para o motor do Vito e retorna resposta, ui_blocks e turn_id (escopo: chat).", InputSchema: obj(map[string]any{"message": map[string]any{"type": "string"}, "thread_id": map[string]any{"type": "string"}, "channel": map[string]any{"type": "string"}, "effort_override": map[string]any{"type": "string"}}, "message")},
		{Name: "vito_chat_history", Description: "Lê últimas mensagens de uma thread (escopo: chat).", InputSchema: obj(map[string]any{"thread_id": map[string]any{"type": "string"}, "limit": map[string]any{"type": "integer"}}, "thread_id")},
		{Name: "vito_inspect_turn", Description: "Inspeciona telemetria completa de um turno: Vito Senso v5, tools chamadas, latência e ui_blocks (escopo: inspect:ai).", InputSchema: obj(map[string]any{"turn_id": map[string]any{"type": "string"}}, "turn_id")},
		{Name: "vito_list_pending_blocks", Description: "Lista UIBlocks pendentes (choice_prompt / action_proposal) (escopo: read).", InputSchema: obj(map[string]any{})},
		{Name: "vito_respond_block", Description: "Responde um UIBlock pendente explicitamente (escopo: confirm:explicit).", InputSchema: obj(map[string]any{"block_id": map[string]any{"type": "string"}, "option_id": map[string]any{"type": "string"}, "decision": map[string]any{"type": "string"}}, "block_id")},
		{Name: "vito_undo_action", Description: "Executa Undo idempotente de uma ação recente (escopo: write:reversible).", InputSchema: obj(map[string]any{"action_id": map[string]any{"type": "string"}}, "action_id")},
		{Name: "vito_autonomous_log", Description: "Lista ações recentes do Vito e do MCP (escopo: read).", InputSchema: obj(map[string]any{"limit": map[string]any{"type": "integer"}})},
		{Name: "vito_agenda_list", Description: "Lista compromissos da agenda (escopo: read).", InputSchema: obj(map[string]any{"limit": map[string]any{"type": "integer"}})},
		{Name: "vito_tasks_list", Description: "Lista tarefas pendentes e concluídas (escopo: read).", InputSchema: obj(map[string]any{"limit": map[string]any{"type": "integer"}})},
		{Name: "vito_finance_summary", Description: "Resumo financeiro determinístico do mês (escopo: read).", InputSchema: obj(map[string]any{})},
		{Name: "vito_feed_list", Description: "Lista cards ativos do Feed do Vito (escopo: read).", InputSchema: obj(map[string]any{})},
		{Name: "vito_routines_list", Description: "Lista rotinas unificadas (tabela routines) com arquétipo, agenda, progresso de hábito e pendências (escopo: read).", InputSchema: obj(map[string]any{"limit": map[string]any{"type": "integer"}})},
		{Name: "vito_routine_inspect", Description: "Inspeciona contrato completo de uma rotina, skill, runs, steps e pendências HITL (escopo: inspect:ai).", InputSchema: obj(map[string]any{"routine_id": map[string]any{"type": "string"}, "run_limit": map[string]any{"type": "integer"}}, "routine_id")},
		{Name: "vito_routine_compile", Description: "Compila rotina via linguagem natural/campos estruturados com validação de toolkits e dry-run opcional (escopo: write:reversible).", InputSchema: obj(map[string]any{"prompt": map[string]any{"type": "string"}, "title": map[string]any{"type": "string"}, "goal": map[string]any{"type": "string"}, "archetype": map[string]any{"type": "string"}, "schedule_mode": map[string]any{"type": "string"}, "schedule_label": map[string]any{"type": "string"}, "toolkits": map[string]any{"type": "array"}, "dry_run": map[string]any{"type": "boolean"}, "confirm_persist": map[string]any{"type": "boolean"}})},
		{Name: "vito_routine_run", Description: "Simula (dry_run=true padrão) ou executa uma rotina com simulated_now e context_overrides (escopo: write:reversible).", InputSchema: obj(map[string]any{"routine_id": map[string]any{"type": "string"}, "dry_run": map[string]any{"type": "boolean"}, "simulated_now": map[string]any{"type": "string"}, "context_overrides": map[string]any{"type": "object"}, "execute_ai": map[string]any{"type": "boolean"}}, "routine_id")},
		{Name: "vito_routine_simulate_timeline", Description: "Simula execução de uma rotina ao longo de checkpoints ou intervalo temporal (máx 48 pontos) (escopo: inspect:ai).", InputSchema: obj(map[string]any{"routine_id": map[string]any{"type": "string"}, "checkpoints": map[string]any{"type": "array"}, "from": map[string]any{"type": "string"}, "to": map[string]any{"type": "string"}, "step_minutes": map[string]any{"type": "integer"}}, "routine_id")},
		{Name: "vito_routine_simulate_event", Description: "Simula disparo de evento (whatsapp/pluggy/composio/calendar) no RoutineEventDispatcher em dry_run (escopo: inspect:ai).", InputSchema: obj(map[string]any{"event_source": map[string]any{"type": "string"}, "event_type": map[string]any{"type": "string"}, "external_ref": map[string]any{"type": "string"}, "text": map[string]any{"type": "string"}, "metadata": map[string]any{"type": "object"}, "simulated_now": map[string]any{"type": "string"}, "context_overrides": map[string]any{"type": "object"}, "dry_run": map[string]any{"type": "boolean"}}, "event_source")},
		{Name: "vito_routine_adjust", Description: "Ajusta rotina por instrução em linguagem natural (ApplyRoutineMetaTool) ou patch estruturado (escopo: write:reversible).", InputSchema: obj(map[string]any{"routine_id": map[string]any{"type": "string"}, "instruction": map[string]any{"type": "string"}, "enabled": map[string]any{"type": "boolean"}, "schedule_label": map[string]any{"type": "string"}, "schedule_mode": map[string]any{"type": "string"}, "archetype": map[string]any{"type": "string"}, "weekdays": map[string]any{"type": "string"}, "active_window": map[string]any{"type": "object"}, "action_policies": map[string]any{"type": "object"}, "snooze_minutes": map[string]any{"type": "integer"}, "only_on_change": map[string]any{"type": "boolean"}}, "routine_id")},
		{Name: "vito_routine_habit_tick", Description: "Atualiza progresso diário de um hábito (increment/complete/reset) (escopo: write:reversible).", InputSchema: obj(map[string]any{"routine_id": map[string]any{"type": "string"}, "action": map[string]any{"type": "string"}, "delta": map[string]any{"type": "integer"}}, "routine_id")},
		{Name: "vito_routine_pending_resolve", Description: "Lista ou resolve pendências HITL de uma rotina (list|allow_once|deny|edit_and_allow) (escopo: confirm:explicit).", InputSchema: obj(map[string]any{"routine_id": map[string]any{"type": "string"}, "pending_id": map[string]any{"type": "string"}, "action": map[string]any{"type": "string"}, "edited_params": map[string]any{"type": "object"}}, "routine_id", "action")},
		{Name: "vito_memory_list", Description: "Lista regras e memórias aprendidas pelo Vito (escopo: read).", InputSchema: obj(map[string]any{})},
		{Name: "vito_spaces_list", Description: "Lista colaborações/spaces ativos do usuário (escopo: read).", InputSchema: obj(map[string]any{})},
		{Name: "vito_task_create", Description: "Cria uma nova tarefa reversível (escopo: write:reversible).", InputSchema: obj(map[string]any{"title": map[string]any{"type": "string"}, "due_date": map[string]any{"type": "string"}}, "title")},
		{Name: "vito_task_complete", Description: "Marca uma tarefa como concluída (escopo: write:reversible).", InputSchema: obj(map[string]any{"id": map[string]any{"type": "string"}}, "id")},
		{Name: "vito_feed_dismiss", Description: "Silencia um card do Feed (escopo: write:reversible).", InputSchema: obj(map[string]any{"id": map[string]any{"type": "string"}}, "id")},
		{Name: "vito_finance_transactions", Description: "Busca transações financeiras enriquecidas (escopo: read).", InputSchema: obj(map[string]any{"query": map[string]any{"type": "string"}, "limit": map[string]any{"type": "integer"}})},
		{Name: "vito_finance_upcoming_months", Description: "Projeta compromissos futuros (parcelas e contas fixas) para os próximos N meses (escopo: read).", InputSchema: obj(map[string]any{"months": map[string]any{"type": "integer"}, "scope": map[string]any{"type": "string"}})},
		{Name: "vito_finance_best_card_today", Description: "Recomenda o melhor cartão próprio para comprar hoje com base em fechamento e vencimento (escopo: read).", InputSchema: obj(map[string]any{"amount_cents": map[string]any{"type": "integer"}})},
		{Name: "vito_finance_goals", Description: "Lista metas financeiras e previsão pela taxa de poupança (escopo: read).", InputSchema: obj(map[string]any{})},
		{Name: "vito_finance_budget_alerts", Description: "Lista alertas de teto mensal por categoria com progresso atual (escopo: read).", InputSchema: obj(map[string]any{})},
		{Name: "vito_finance_retrospective", Description: "Gera retrospectiva mensal (YYYY-MM) ou anual (YYYY) com sobra, poupança e dedutíveis (escopo: read).", InputSchema: obj(map[string]any{"period": map[string]any{"type": "string"}, "scope": map[string]any{"type": "string"}})},
		{Name: "vito_event_create", Description: "Cria evento na agenda (escopo: write:reversible).", InputSchema: obj(map[string]any{"title": map[string]any{"type": "string"}, "start_time": map[string]any{"type": "string"}, "end_time": map[string]any{"type": "string"}}, "title", "start_time", "end_time")},
		{Name: "vito_event_update", Description: "Atualiza título ou horário de um evento (escopo: write:reversible).", InputSchema: obj(map[string]any{"id": map[string]any{"type": "string"}, "title": map[string]any{"type": "string"}, "start_time": map[string]any{"type": "string"}, "end_time": map[string]any{"type": "string"}}, "id")},
		{Name: "vito_memory_update", Description: "Atualiza conteúdo de uma memória (escopo: write:reversible).", InputSchema: obj(map[string]any{"id": map[string]any{"type": "string"}, "content": map[string]any{"type": "string"}}, "id", "content")},
		{Name: "vito_memory_forget", Description: "Remove uma memória aprendida (escopo: write:reversible).", InputSchema: obj(map[string]any{"id": map[string]any{"type": "string"}}, "id")},
		{Name: "vito_memory_reset", Description: "Apaga todas as memórias pessoais do usuário (NÃO apaga bot_memories, conversas, agenda, tarefas ou finanças). Se include_learned_rules=true (padrão false), também limpa user_routing_prefs, finance_rules, feed_preferences e tone_profile/vip_score de people. Exige confirmation='RESETAR' (escopo: write:reversible).", InputSchema: obj(map[string]any{"confirmation": map[string]any{"type": "string"}, "include_learned_rules": map[string]any{"type": "boolean"}}, "confirmation")},
		{Name: "vito_chat_cancel", Description: "Cancela turno em andamento (escopo: chat).", InputSchema: obj(map[string]any{"turn_id": map[string]any{"type": "string"}}, "turn_id")},
	}
}

func (s *Server) callTool(ctx context.Context, tok *AuthTokenInfo, name string, rawArgs json.RawMessage) (map[string]any, bool) {
	needScope := func(scope string) bool { return tok.HasScope(scope) }
	deny := func(scope string) (map[string]any, bool) {
		return map[string]any{"error": "escopo insuficiente", "required_scope": scope}, true
	}

	switch name {
	case "vito_chat":
		if !needScope("chat") {
			return deny("chat")
		}
		if !s.oauth.AllowRateLimit("chat:"+tok.ID, 15) {
			return map[string]any{"error": "limite de 15 turnos/min atingido"}, true
		}
		var args struct {
			Message        string `json:"message"`
			ThreadID       string `json:"thread_id"`
			Channel        string `json:"channel"`
			EffortOverride string `json:"effort_override"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.Message) == "" {
			return map[string]any{"error": "campo message obrigatório"}, true
		}
		if s.cfg.Engine == nil {
			return map[string]any{"error": "AssistantEngine não configurado"}, true
		}
		ch := strings.TrimSpace(args.Channel)
		if ch == "" {
			ch = "app_mobile"
		}
		start := time.Now()
		resp, err := s.cfg.Engine.Run(ctx, domain.UnifiedAssistantRequest{
			UserID:         tok.UserID,
			ThreadID:       args.ThreadID,
			Channel:        ch,
			Message:        args.Message,
			EffortOverride: args.EffortOverride,
		})
		if err != nil {
			return map[string]any{"error": err.Error()}, true
		}
		turnID := resp.TurnID
		if turnID == "" {
			turnID = uuid.NewString()
		}
		latency := time.Since(start).Milliseconds()
		var sensoDec senso.Decision
		if s.cfg.Senso != nil && s.cfg.Senso.Ready() {
			sensoDec = s.cfg.Senso.Evaluate(args.Message, ch, senso.MultiTurnContext{})
		}
		s.recordTrace(TurnTrace{
			TurnID:      turnID,
			ThreadID:    resp.ThreadID,
			UserID:      tok.UserID,
			Channel:     ch,
			Message:     args.Message,
			Reply:          resp.Reply,
			LatencyMs:      latency,
			StageTimings:   resp.Telemetry.StageTimings,
			Senso:          sensoDec,
			ModelUsed:      resp.ModelUsed,
			TokensIn:       resp.Telemetry.TokensIn,
			CachedTokensIn: resp.Telemetry.CachedTokensIn,
			TokensOut:      resp.Telemetry.TokensOut,
			ToolsCalled: resp.ToolCalls,
			Cards:       resp.Cards,
			CreatedAt:   time.Now().UTC().Format(time.RFC3339),
		})
		s.logMCPAction(ctx, tok, "mcp_chat", "Turno via MCP", fmt.Sprintf("Cliente %s enviou turno no chat.", tok.ClientName))
		return map[string]any{
			"turn_id":               turnID,
			"thread_id":             resp.ThreadID,
			"reply":                 resp.Reply,
			"ui_blocks":             resp.Cards,
			"requires_confirmation": resp.RequiresConfirmation,
			"latency_ms":            latency,
		}, false

	case "vito_inspect_turn":
		if !needScope("inspect:ai") {
			return deny("inspect:ai")
		}
		var args struct {
			TurnID string `json:"turn_id"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		tr, ok := s.getTrace(tok.UserID, args.TurnID)
		if !ok {
			return map[string]any{"error": "turn_id não encontrado"}, true
		}
		return map[string]any{"trace": tr}, false

	case "vito_autonomous_log":
		if !needScope("read") {
			return deny("read")
		}
		return s.querySimpleRows(ctx, `SELECT id, action_type, title, summary, COALESCE(source_toolkit,''), created_at FROM autonomous_action_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 25`, tok.UserID), false

	case "vito_agenda_list":
		if !needScope("read") {
			return deny("read")
		}
		return s.querySimpleRows(ctx, `SELECT id, title, start_at, end_at, COALESCE(location,''), COALESCE(source,'') FROM events WHERE user_id = ? ORDER BY start_at ASC LIMIT 25`, tok.UserID), false

	case "vito_tasks_list":
		if !needScope("read") {
			return deny("read")
		}
		return s.querySimpleRows(ctx, `SELECT id, title, status, COALESCE(due_date,'') FROM todos WHERE user_id = ? ORDER BY CASE WHEN status = 'completed' THEN 1 ELSE 0 END ASC, created_at DESC LIMIT 30`, tok.UserID), false

	case "vito_feed_list":
		if !needScope("read") {
			return deny("read")
		}
		return s.querySimpleRows(ctx, `SELECT id, title, body_markdown, feedback_state, created_at FROM feed_items WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`, tok.UserID), false

	case "vito_routines_list":
		res, isErr, _ := s.callRoutineTool(ctx, tok, name, rawArgs)
		return res, isErr

	case "vito_memory_list":
		if !needScope("read") {
			return deny("read")
		}
		return s.querySimpleRows(ctx, `SELECT id, category, content FROM memories WHERE user_id = ? ORDER BY updated_at DESC LIMIT 30`, tok.UserID), false

	case "vito_spaces_list":
		if !needScope("read") {
			return deny("read")
		}
		return s.querySimpleRows(ctx, `SELECT slug, title, kind, updated_at FROM spaces WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 20`, tok.UserID), false

	case "vito_list_pending_blocks":
		if !needScope("read") {
			return deny("read")
		}
		return s.querySimpleRows(ctx, `SELECT id, block_type, status, updated_at FROM ui_blocks WHERE user_id = ? AND status = 'pending' ORDER BY updated_at DESC LIMIT 20`, tok.UserID), false

	case "vito_finance_summary":
		if !needScope("read") {
			return deny("read")
		}
		return s.querySimpleRows(ctx, `SELECT COUNT(*) AS tx_count FROM finance_transactions WHERE user_id = ?`, tok.UserID), false

	case "vito_task_create":
		if !needScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			Title   string `json:"title"`
			DueDate string `json:"due_date"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.Title) == "" {
			return map[string]any{"error": "title obrigatório"}, true
		}
		id := uuid.NewString()
		nowStr := time.Now().UTC().Format(time.RFC3339)
		_, err := s.cfg.WriteDB.ExecContext(ctx, `INSERT INTO todos (id, user_id, title, status, due_date, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
			id, tok.UserID, strings.TrimSpace(args.Title), args.DueDate, nowStr, nowStr)
		if err != nil {
			return map[string]any{"error": err.Error()}, true
		}
		s.logMCPAction(ctx, tok, "task_created", "Tarefa criada via MCP", args.Title)
		return map[string]any{"id": id, "title": args.Title, "created": true}, false

	case "vito_task_complete":
		if !needScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		res, err := s.cfg.WriteDB.ExecContext(ctx, `UPDATE todos SET status = 'completed', updated_at = ? WHERE id = ? AND user_id = ?`,
			time.Now().UTC().Format(time.RFC3339), args.ID, tok.UserID)
		if err != nil {
			return map[string]any{"error": err.Error()}, true
		}
		aff, _ := res.RowsAffected()
		s.logMCPAction(ctx, tok, "task_completed", "Tarefa concluída via MCP", args.ID)
		return map[string]any{"id": args.ID, "updated": aff > 0}, false

	case "vito_respond_block":
		if !needScope("confirm:explicit") {
			return deny("confirm:explicit")
		}
		var args struct {
			BlockID  string `json:"block_id"`
			OptionID string `json:"option_id"`
			Decision string `json:"decision"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.BlockID) == "" {
			return map[string]any{"error": "block_id obrigatório"}, true
		}
		if s.cfg.Engine == nil {
			return map[string]any{"error": "motor de confirmação não configurado"}, true
		}
		decision := strings.ToLower(strings.TrimSpace(args.Decision))
		req := domain.UnifiedAssistantRequest{
			UserID:  tok.UserID,
			Channel: "mcp",
		}
		status := "executed"
		switch decision {
		case "reject", "cancel", "cancelled", "deny", "dismiss", "no", "nao", "não", "recusar", "cancelar":
			req.RejectPendingID = args.BlockID
			req.Message = "cancelar"
			status = "cancelled"
		default:
			req.ConfirmPendingID = args.BlockID
			req.Message = strings.TrimSpace(args.Decision)
		}
		resp, err := s.cfg.Engine.Run(ctx, req)
		if err != nil {
			return map[string]any{"block_id": args.BlockID, "decision": decision, "status": "error", "error": err.Error()}, true
		}
		s.logMCPAction(ctx, tok, "block_responded", "Bloco respondido via MCP", args.BlockID)
		return map[string]any{
			"block_id":  args.BlockID,
			"option_id": args.OptionID,
			"decision":  decision,
			"status":    status,
			"reply":     resp.Reply,
			"ui_blocks": resp.Cards,
		}, false

	case "vito_undo_action":
		if !needScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			ActionID string `json:"action_id"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		if s.cfg.UndoSvc == nil {
			return map[string]any{"error": "serviço de undo não configurado"}, true
		}
		undoRes, err := s.cfg.UndoSvc.Undo(ctx, tok.UserID, args.ActionID)
		if err != nil {
			return map[string]any{"error": err.Error()}, true
		}
		return map[string]any{"action_id": args.ActionID, "undone": true, "result": undoRes}, false

	case "vito_feed_dismiss":
		if !needScope("write:reversible") {
			return deny("write:reversible")
		}
		var args struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal(rawArgs, &args)
		_, _ = s.cfg.WriteDB.ExecContext(ctx, `UPDATE feed_items SET feedback_state = 'muted' WHERE id = ? AND user_id = ?`, args.ID, tok.UserID)
		return map[string]any{"id": args.ID, "dismissed": true}, false

	default:
		if res, isErr, handled := s.callRoutineTool(ctx, tok, name, rawArgs); handled {
			return res, isErr
		}
		if res, isErr, handled := s.callExtraTool(ctx, tok, name, rawArgs); handled {
			return res, isErr
		}
		return map[string]any{"error": "tool desconhecida: " + name}, true
	}
}

func (s *Server) querySimpleRows(ctx context.Context, query string, args ...any) map[string]any {
	if s.cfg.ReadDB == nil {
		return map[string]any{"items": []any{}}
	}
	rows, err := s.cfg.ReadDB.QueryContext(ctx, query, args...)
	if err != nil {
		return map[string]any{"items": []any{}, "note": "tabela ou consulta indisponível"}
	}
	defer rows.Close()
	cols, _ := rows.Columns()
	items := make([]map[string]any, 0)
	for rows.Next() {
		vals := make([]any, len(cols))
		ptrs := make([]any, len(cols))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			continue
		}
		row := make(map[string]any, len(cols))
		for i, col := range cols {
			if b, ok := vals[i].([]byte); ok {
				row[col] = string(b)
			} else {
				row[col] = vals[i]
			}
		}
		items = append(items, row)
	}
	return map[string]any{"items": items}
}

func listResourceDefinitions() []map[string]any {
	return []map[string]any{
		{"uri": "vito://profile/context", "name": "Contexto do Perfil", "mimeType": "application/json"},
		{"uri": "vito://agenda/today", "name": "Agenda de Hoje", "mimeType": "application/json"},
		{"uri": "vito://finance/summary", "name": "Resumo Financeiro", "mimeType": "application/json"},
		{"uri": "vito://feed/active", "name": "Feed Ativo", "mimeType": "application/json"},
		{"uri": "vito://memory/items", "name": "Memória do Vito", "mimeType": "application/json"},
	}
}

func (s *Server) readResource(ctx context.Context, tok *AuthTokenInfo, uri string) (string, error) {
	if !tok.HasScope("read") && !strings.HasPrefix(uri, "vito://turn/") {
		return "", fmt.Errorf("escopo 'read' obrigatório")
	}
	if strings.HasPrefix(uri, "vito://turn/") {
		if !tok.HasScope("inspect:ai") {
			return "", fmt.Errorf("escopo 'inspect:ai' obrigatório")
		}
		turnID := strings.TrimPrefix(uri, "vito://turn/")
		tr, ok := s.getTrace(tok.UserID, turnID)
		if !ok {
			return "", fmt.Errorf("turno não encontrado")
		}
		b, _ := json.Marshal(tr)
		return string(b), nil
	}
	switch uri {
	case "vito://profile/context":
		b, _ := json.Marshal(map[string]any{"user_id": tok.UserID, "client": tok.ClientName, "scopes": tok.Scopes})
		return string(b), nil
	case "vito://agenda/today":
		b, _ := json.Marshal(s.querySimpleRows(ctx, `SELECT id, title, start_at, end_at, COALESCE(location,''), COALESCE(source,'') FROM events WHERE user_id = ? LIMIT 15`, tok.UserID))
		return string(b), nil
	case "vito://finance/summary":
		b, _ := json.Marshal(s.querySimpleRows(ctx, `SELECT COUNT(*) AS tx_count FROM finance_transactions WHERE user_id = ?`, tok.UserID))
		return string(b), nil
	case "vito://feed/active":
		b, _ := json.Marshal(s.querySimpleRows(ctx, `SELECT id, title, body_markdown FROM feed_items WHERE user_id = ? LIMIT 15`, tok.UserID))
		return string(b), nil
	case "vito://memory/items":
		b, _ := json.Marshal(s.querySimpleRows(ctx, `SELECT id, category, content FROM memories WHERE user_id = ? LIMIT 20`, tok.UserID))
		return string(b), nil
	default:
		return "", fmt.Errorf("resource desconhecido: %s", uri)
	}
}

func listPromptDefinitions() []map[string]any {
	return []map[string]any{
		{"name": "test_chat_intelligence", "description": "Roda bateria de validação de naturalidade, gírias PT-BR, elipses e ask_user_options via vito_chat + vito_inspect_turn."},
		{"name": "daily_briefing", "description": "Resume agenda, tarefas urgentes, feed e saúde financeira do dia."},
		{"name": "audit_turn", "description": "Explica por que o Vito escolheu determinado EffortTier, tool ou resposta em um turn_id."},
	}
}

func getPromptContent(name string) map[string]any {
	var text string
	switch name {
	case "test_chat_intelligence":
		text = "Use vito_chat para testar frases vagas, gírias PT-BR e pedidos sensíveis, e depois chame vito_inspect_turn em cada turn_id para auditar Vito Senso v5, ui_blocks e latência."
	case "daily_briefing":
		text = "Consulte vito_agenda_list, vito_tasks_list, vito_feed_list e vito_finance_summary e monte um resumo objetivo do dia em PT-BR."
	case "audit_turn":
		text = "Chame vito_inspect_turn para o turn_id informado e explique as decisões de roteamento, risco, ambiguidade e ferramentas."
	default:
		text = "Prompt Vito MCP: " + name
	}
	return map[string]any{
		"messages": []map[string]any{
			{"role": "user", "content": map[string]any{"type": "text", "text": text}},
		},
	}
}
