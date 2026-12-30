package mcpserver

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/proactive"
	"github.com/andrevmp/vito/backend/internal/routines"
)

var mcpBRTZone = time.FixedZone("BRT", -3*3600)

func (s *Server) routinesRepo() *routines.Routines2Repo {
	if s.cfg.RoutinesRepo != nil {
		return s.cfg.RoutinesRepo
	}
	if s.cfg.WriteDB != nil {
		return routines.NewRoutines2Repo(s.cfg.WriteDB)
	}
	if s.cfg.ReadDB != nil {
		return routines.NewRoutines2Repo(s.cfg.ReadDB)
	}
	return nil
}

func (s *Server) gatekeeper() *proactive.AttentionGatekeeper {
	if s.cfg.Gatekeeper != nil {
		return s.cfg.Gatekeeper
	}
	return proactive.NewAttentionGatekeeper(60 * time.Second)
}

func (s *Server) eventDispatcher() *routines.RoutineEventDispatcher {
	if s.cfg.EventDispatcher != nil {
		return s.cfg.EventDispatcher
	}
	return routines.NewRoutineEventDispatcher(s.routinesRepo(), s.cfg.BotRunner, nil)
}

func (s *Server) connectedToolkits(ctx context.Context, userID string) map[string]bool {
	if s.cfg.AppCache != nil {
		return s.cfg.AppCache.ConnectedApps(ctx, userID)
	}
	if s.cfg.ReadDB != nil {
		return routines.NewDBAppConnectionChecker(s.cfg.ReadDB).ConnectedApps(ctx, userID)
	}
	return map[string]bool{}
}

func (s *Server) callRoutineTool(ctx context.Context, tok *AuthTokenInfo, name string, rawArgs json.RawMessage) (map[string]any, bool, bool) {
	deny := func(scope string) (map[string]any, bool, bool) {
		return map[string]any{"error": "escopo insuficiente", "required_scope": scope}, true, true
	}
	switch name {
	case "vito_routines_list":
		if !tok.HasScope("read") {
			return deny("read")
		}
		res, isErr := s.handleRoutinesList(ctx, tok, rawArgs)
		return res, isErr, true
	case "vito_routine_inspect":
		if !tok.HasScope("inspect:ai") {
			return deny("inspect:ai")
		}
		res, isErr := s.handleRoutineInspect(ctx, tok, rawArgs)
		return res, isErr, true
	case "vito_routine_compile":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		res, isErr := s.handleRoutineCompile(ctx, tok, rawArgs)
		return res, isErr, true
	case "vito_routine_run":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		res, isErr := s.handleRoutineRun(ctx, tok, rawArgs)
		return res, isErr, true
	case "vito_routine_simulate_timeline":
		if !tok.HasScope("inspect:ai") {
			return deny("inspect:ai")
		}
		res, isErr := s.handleRoutineSimulateTimeline(ctx, tok, rawArgs)
		return res, isErr, true
	case "vito_routine_simulate_event":
		if !tok.HasScope("inspect:ai") {
			return deny("inspect:ai")
		}
		res, isErr := s.handleRoutineSimulateEvent(ctx, tok, rawArgs)
		return res, isErr, true
	case "vito_routine_adjust":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		res, isErr := s.handleRoutineAdjust(ctx, tok, rawArgs)
		return res, isErr, true
	case "vito_routine_habit_tick":
		if !tok.HasScope("write:reversible") {
			return deny("write:reversible")
		}
		res, isErr := s.handleRoutineHabitTick(ctx, tok, rawArgs)
		return res, isErr, true
	case "vito_routine_pending_resolve":
		if !tok.HasScope("confirm:explicit") {
			return deny("confirm:explicit")
		}
		res, isErr := s.handleRoutinePendingResolve(ctx, tok, rawArgs)
		return res, isErr, true
	}
	return nil, false, false
}

func (s *Server) handleRoutinesList(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		Limit int `json:"limit"`
	}
	_ = json.Unmarshal(rawArgs, &args)
	if args.Limit <= 0 || args.Limit > 100 {
		args.Limit = 50
	}
	repo := s.routinesRepo()
	if repo == nil {
		return map[string]any{"items": []any{}, "note": "repositório de rotinas indisponível"}, false
	}
	list, err := repo.ListRoutinesByUser(ctx, tok.UserID)
	if err != nil {
		return s.querySimpleRows(ctx, `SELECT id, title, status FROM triggers WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`, tok.UserID), false
	}
	if len(list) > args.Limit {
		list = list[:args.Limit]
	}
	items := make([]map[string]any, 0, len(list))
	for _, rt := range list {
		lastOutcome, lastError := "", ""
		if runs, rErr := repo.ListRuns(ctx, rt.ID, 1); rErr == nil && len(runs) > 0 {
			lastOutcome = runs[0].Outcome
			if runs[0].Status == "failed" || runs[0].Status == "error" {
				lastError = runs[0].Summary
			}
		}
		pendingCount := s.countPendingActions(ctx, tok.UserID, rt.ID)
		items = append(items, map[string]any{
			"id":             rt.ID,
			"title":          rt.Title,
			"category":       rt.Category,
			"archetype":      rt.Archetype,
			"schedule_mode":  rt.ScheduleMode,
			"schedule_label": rt.ScheduleLabel,
			"bound_toolkits": rt.CompiledSpec["bound_toolkits"],
			"enabled":        rt.Enabled,
			"next_run_at":    rt.NextRunAt,
			"last_outcome":   lastOutcome,
			"last_error":     lastError,
			"pending_count":  pendingCount,
			"habit_progress": map[string]any{
				"habit_done_today":   rt.HabitProgressToday,
				"habit_target_today": rt.HabitTarget,
				"habit_unit":         rt.CompiledSpec["habit_unit"],
				"streak_count":       rt.LastSnapshot["streak_count"],
			},
		})
	}
	return map[string]any{"items": items, "count": len(items)}, false
}

func (s *Server) countPendingActions(ctx context.Context, userID, routineID string) int {
	if s.cfg.ReadDB == nil {
		return 0
	}
	var cnt int
	err := s.cfg.ReadDB.QueryRowContext(ctx,
		`SELECT COUNT(1) FROM bot_pending_actions WHERE user_id = ? AND bot_id = ? AND status = 'pending'`,
		userID, routineID,
	).Scan(&cnt)
	if err != nil {
		return 0
	}
	return cnt
}

func (s *Server) listPendingActions(ctx context.Context, userID, routineID string) []map[string]any {
	if s.cfg.ReadDB == nil {
		return []map[string]any{}
	}
	res := s.querySimpleRows(ctx,
		`SELECT id, tool_name, status, created_at FROM bot_pending_actions WHERE user_id = ? AND bot_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 20`,
		userID, routineID,
	)
	if items, ok := res["items"].([]map[string]any); ok {
		return items
	}
	return []map[string]any{}
}

func (s *Server) handleRoutineInspect(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		RoutineID string `json:"routine_id"`
		RunLimit  int    `json:"run_limit"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.RoutineID) == "" {
		return map[string]any{"error": "routine_id obrigatório"}, true
	}
	if args.RunLimit <= 0 || args.RunLimit > 50 {
		args.RunLimit = 5
	}
	repo := s.routinesRepo()
	if repo == nil {
		return map[string]any{"error": "repositório de rotinas indisponível"}, true
	}
	rt, err := repo.GetRoutine(ctx, tok.UserID, args.RoutineID)
	if err != nil || rt == nil {
		return map[string]any{"error": "rotina não encontrada"}, true
	}
	skills, _ := repo.ListSkills(ctx, tok.UserID)
	runs, _ := repo.ListRuns(ctx, rt.ID, args.RunLimit)
	runViews := make([]map[string]any, 0, len(runs))
	for _, r := range runs {
		steps, _ := repo.ListRunSteps(ctx, r.ID)
		runViews = append(runViews, map[string]any{"run": r, "steps": steps})
	}
	return map[string]any{
		"routine":         rt,
		"compiled_spec":   rt.CompiledSpec,
		"action_policies": rt.CompiledSpec["action_policies"],
		"skills":          skills,
		"last_snapshot":   rt.LastSnapshot,
		"runs":            runViews,
		"pending_actions": s.listPendingActions(ctx, tok.UserID, rt.ID),
	}, false
}

func (s *Server) handleRoutineCompile(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		Prompt         string   `json:"prompt"`
		Title          string   `json:"title"`
		Goal           string   `json:"goal"`
		Archetype      string   `json:"archetype"`
		ScheduleMode   string   `json:"schedule_mode"`
		ScheduleLabel  string   `json:"schedule_label"`
		Toolkits       []string `json:"toolkits"`
		DryRun         *bool    `json:"dry_run"`
		ConfirmPersist bool     `json:"confirm_persist"`
	}
	_ = json.Unmarshal(rawArgs, &args)
	goal := strings.TrimSpace(args.Goal)
	if goal == "" {
		goal = strings.TrimSpace(args.Prompt)
	}
	title := strings.TrimSpace(args.Title)
	if title == "" {
		title = goal
		if len(title) > 48 {
			title = title[:48]
		}
	}
	dryRun := true
	if args.DryRun != nil {
		dryRun = *args.DryRun
	}
	req := routines.CompileRequest{
		UserID:         tok.UserID,
		Title:          title,
		GoalText:       goal,
		Archetype:      args.Archetype,
		ScheduleMode:   args.ScheduleMode,
		ScheduleLabel:  args.ScheduleLabel,
		BoundToolkits:  args.Toolkits,
		ConfirmPersist: args.ConfirmPersist,
	}
	connected := s.connectedToolkits(ctx, tok.UserID)
	res, err := routines.CompileRoutineWithDryRun(ctx, s.routinesRepo(), req, connected, nil)
	if err != nil {
		return map[string]any{"error": err.Error()}, true
	}
	if args.ConfirmPersist && res.PersistedRoutine != nil {
		s.logMCPAction(ctx, tok, "routine_compiled", "Rotina compilada via MCP", res.PersistedRoutine.Title)
	}
	return map[string]any{
		"dry_run":           dryRun,
		"stage":             res.Stage,
		"needs_clarify":     res.NeedsClarify,
		"missing_toolkits":  res.MissingToolkits,
		"compiled_spec":     res.Contract.CompiledSpec,
		"dry_run_result":    res.Contract.DryRunSummary,
		"contract":          res.Contract,
		"persisted_routine": res.PersistedRoutine,
	}, false
}

func (s *Server) handleRoutineAdjust(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		RoutineID      string         `json:"routine_id"`
		Instruction    string         `json:"instruction"`
		Enabled        *bool          `json:"enabled"`
		ScheduleLabel  string         `json:"schedule_label"`
		ScheduleMode   string         `json:"schedule_mode"`
		Archetype      string         `json:"archetype"`
		Weekdays       string         `json:"weekdays"`
		ActiveWindow   map[string]any `json:"active_window"`
		ActionPolicies map[string]any `json:"action_policies"`
		SnoozeMinutes  int            `json:"snooze_minutes"`
		OnlyOnChange   *bool          `json:"only_on_change"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.RoutineID) == "" {
		return map[string]any{"error": "routine_id obrigatório"}, true
	}
	repo := s.routinesRepo()
	var rt *routines.Routine2
	var mutations []string
	if strings.TrimSpace(args.Instruction) != "" {
		res, err := routines.ApplyRoutineMetaTool(ctx, repo, tok.UserID, args.RoutineID, args.Instruction, time.Now().UTC())
		if err != nil || res == nil {
			return map[string]any{"error": "falha ao aplicar instrução na rotina"}, true
		}
		rt = &res.Routine
		mutations = append(mutations, res.Mutations...)
	} else {
		var err error
		rt, err = repo.GetRoutine(ctx, tok.UserID, args.RoutineID)
		if err != nil || rt == nil {
			return map[string]any{"error": "rotina não encontrada"}, true
		}
	}
	if args.Enabled != nil {
		rt.Enabled = *args.Enabled
		mutations = append(mutations, "enabled")
	}
	if args.ScheduleLabel != "" {
		rt.ScheduleLabel = args.ScheduleLabel
		mutations = append(mutations, "schedule_label")
	}
	if args.ScheduleMode != "" {
		rt.ScheduleMode = args.ScheduleMode
		mutations = append(mutations, "schedule_mode")
	}
	if args.Archetype != "" {
		rt.Archetype = args.Archetype
		mutations = append(mutations, "archetype")
	}
	if args.Weekdays != "" {
		rt.ActiveDays = args.Weekdays
		mutations = append(mutations, "active_days")
	}
	if args.OnlyOnChange != nil {
		rt.OnlyOnChange = *args.OnlyOnChange
		mutations = append(mutations, "only_on_change")
	}
	if args.SnoozeMinutes > 0 {
		rt.SnoozedUntil = time.Now().UTC().Add(time.Duration(args.SnoozeMinutes) * time.Minute).Format(time.RFC3339)
		mutations = append(mutations, "snoozed_until")
	}
	if args.ActiveWindow != nil {
		if st, ok := args.ActiveWindow["start"].(string); ok {
			rt.ActiveHoursStart = st
		}
		if en, ok := args.ActiveWindow["end"].(string); ok {
			rt.ActiveHoursEnd = en
		}
		mutations = append(mutations, "active_window")
	}
	if args.ActionPolicies != nil {
		if rt.CompiledSpec == nil {
			rt.CompiledSpec = map[string]any{}
		}
		rt.CompiledSpec["action_policies"] = args.ActionPolicies
		mutations = append(mutations, "action_policies")
	}
	updated, err := repo.UpsertRoutine(ctx, *rt)
	if err != nil {
		return map[string]any{"error": err.Error()}, true
	}
	s.logMCPAction(ctx, tok, "routine_adjusted", "Rotina ajustada via MCP", updated.Title)
	return map[string]any{"routine": updated, "mutations": mutations}, false
}

func (s *Server) handleRoutineHabitTick(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		RoutineID string `json:"routine_id"`
		Action    string `json:"action"`
		Delta     int    `json:"delta"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.RoutineID) == "" {
		return map[string]any{"error": "routine_id obrigatório"}, true
	}
	repo := s.routinesRepo()
	rt, err := repo.GetRoutine(ctx, tok.UserID, args.RoutineID)
	if err != nil || rt == nil {
		return map[string]any{"error": "rotina não encontrada"}, true
	}
	todayBRT := time.Now().In(mcpBRTZone).Format("2006-01-02")
	delta := args.Delta
	switch strings.ToLower(strings.TrimSpace(args.Action)) {
	case "complete":
		cur := rt.HabitProgressToday
		if rt.HabitProgressDate != todayBRT {
			cur = 0
		}
		delta = rt.HabitTarget - cur
		if delta < 0 {
			delta = 0
		}
	case "reset":
		delta = -1000000
	default:
		if delta == 0 {
			delta = 1
		}
	}
	updated, err := repo.IncrementHabitProgress(ctx, tok.UserID, args.RoutineID, delta, todayBRT)
	if err != nil {
		return map[string]any{"error": err.Error()}, true
	}
	s.logMCPAction(ctx, tok, "routine_habit_tick", "Hábito atualizado via MCP", updated.Title)
	return map[string]any{"routine": updated, "habit_done_today": updated.HabitProgressToday}, false
}

func (s *Server) handleRoutinePendingResolve(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		RoutineID    string         `json:"routine_id"`
		PendingID    string         `json:"pending_id"`
		Action       string         `json:"action"`
		EditedParams map[string]any `json:"edited_params"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.RoutineID) == "" {
		return map[string]any{"error": "routine_id obrigatório"}, true
	}
	act := strings.ToLower(strings.TrimSpace(args.Action))
	if act == "" || act == "list" {
		return map[string]any{"pending": s.listPendingActions(ctx, tok.UserID, args.RoutineID)}, false
	}
	if strings.TrimSpace(args.PendingID) == "" {
		return map[string]any{"error": "pending_id obrigatório"}, true
	}
	status := "approved"
	if act == "deny" {
		status = "denied"
	}
	if s.cfg.WriteDB != nil {
		_, err := s.cfg.WriteDB.ExecContext(ctx,
			`UPDATE bot_pending_actions SET status = ?, updated_at = ? WHERE id = ? AND bot_id = ? AND user_id = ?`,
			status, time.Now().UTC().Format(time.RFC3339), args.PendingID, args.RoutineID, tok.UserID,
		)
		if err != nil {
			return map[string]any{"error": err.Error()}, true
		}
	}
	s.logMCPAction(ctx, tok, "routine_pending_resolved", "Pendência HITL resolvida via MCP", args.PendingID)
	return map[string]any{"pending_id": args.PendingID, "routine_id": args.RoutineID, "status": status, "action": act}, false
}
