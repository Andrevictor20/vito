package mcpserver

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/proactive"
	"github.com/andrevmp/vito/backend/internal/routines"
)

func parseSimNow(raw string) time.Time {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Now().UTC()
	}
	if t, err := time.Parse(time.RFC3339, raw); err == nil {
		return t
	}
	return time.Now().UTC()
}

func boolOverride(m map[string]any, key string) bool {
	if m == nil {
		return false
	}
	if v, ok := m[key].(bool); ok {
		return v
	}
	return false
}

func intOverride(m map[string]any, key string) (int, bool) {
	if m == nil {
		return 0, false
	}
	switch v := m[key].(type) {
	case float64:
		return int(v), true
	case int:
		return v, true
	case int64:
		return int(v), true
	default:
		return 0, false
	}
}

func (s *Server) evaluateSimulatedStep(rt routines.Routine2, simNow time.Time, ov map[string]any) map[string]any {
	nowBRT := simNow.In(mcpBRTZone)
	busy := boolOverride(ov, "busy_in_calendar")
	runsToday, _ := intOverride(ov, "runs_today")
	policy := routines.EvaluateExecutionPolicy(rt, nowBRT, runsToday, busy)
	kind := proactive.KindInformative
	if rt.CriticalAlarm {
		kind = proactive.KindRoutineCritical
	}
	quiet := nowBRT.Hour() >= 22 || nowBRT.Hour() < 7
	gk := s.gatekeeper().Evaluate(proactive.CandidateAlert{
		UserID:            rt.UserID,
		Kind:              kind,
		Title:             rt.Title,
		Body:              rt.GoalText,
		InMeetingNow:      busy,
		InQuietHours:      quiet,
		CriticalAlarmFlag: rt.CriticalAlarm,
		Now:               simNow,
	})
	nextRun := routines.CalculateUnifiedNextRun(rt, simNow, mcpBRTZone).Format(time.RFC3339)
	preview := fmt.Sprintf("[%s] %s", rt.DeliveryChannel, rt.Title)
	if price, ok := ov["synthetic_price"]; ok {
		preview += fmt.Sprintf(" (preço simulado: %v)", price)
	}
	return map[string]any{
		"simulated_now":       simNow.Format(time.RFC3339),
		"simulated_brt":       nowBRT.Format(time.RFC3339),
		"policy_decision":     policy,
		"gatekeeper_decision": gk,
		"next_run_preview":    nextRun,
		"would_send_preview":  preview,
		"would_notify":        policy.Allowed && gk.Route != proactive.RouteSilent,
	}
}

func (s *Server) handleRoutineRun(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		RoutineID        string         `json:"routine_id"`
		DryRun           *bool          `json:"dry_run"`
		SimulatedNow     string         `json:"simulated_now"`
		ContextOverrides map[string]any `json:"context_overrides"`
		ExecuteAI        bool           `json:"execute_ai"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.RoutineID) == "" {
		return map[string]any{"error": "routine_id obrigatório"}, true
	}
	repo := s.routinesRepo()
	rt, err := repo.GetRoutine(ctx, tok.UserID, args.RoutineID)
	if err != nil || rt == nil {
		return map[string]any{"error": "rotina não encontrada"}, true
	}
	dryRun := true
	if args.DryRun != nil {
		dryRun = *args.DryRun
	}
	simNow := parseSimNow(args.SimulatedNow)
	if dryRun {
		out := s.evaluateSimulatedStep(*rt, simNow, args.ContextOverrides)
		out["dry_run"] = true
		out["routine_id"] = rt.ID
		out["context_overrides"] = args.ContextOverrides
		return out, false
	}
	if s.cfg.BotRunner != nil && rt.Archetype != "habit" {
		rep, runErr := s.cfg.BotRunner.RunBotNow(ctx, tok.UserID, rt.ID)
		if runErr != nil {
			return map[string]any{"error": runErr.Error()}, true
		}
		s.logMCPAction(ctx, tok, "routine_run", "Rotina executada via MCP", rt.Title)
		return map[string]any{"dry_run": false, "routine_id": rt.ID, "report": rep}, false
	}
	run, _ := repo.RecordRun(ctx, routines.RoutineRun{
		RoutineID: rt.ID,
		Outcome:   "manual_run",
		Summary:   "Execução disparada via MCP",
		Status:    "completed",
		RanAt:     simNow.UTC().Format(time.RFC3339),
	})
	s.logMCPAction(ctx, tok, "routine_run", "Rotina executada via MCP", rt.Title)
	return map[string]any{"dry_run": false, "routine_id": rt.ID, "run": run}, false
}

func (s *Server) handleRoutineSimulateTimeline(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		RoutineID   string `json:"routine_id"`
		Checkpoints []struct {
			At        string         `json:"at"`
			Label     string         `json:"label"`
			Overrides map[string]any `json:"overrides"`
		} `json:"checkpoints"`
		From        string `json:"from"`
		To          string `json:"to"`
		StepMinutes int    `json:"step_minutes"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.RoutineID) == "" {
		return map[string]any{"error": "routine_id obrigatório"}, true
	}
	rt, err := s.routinesRepo().GetRoutine(ctx, tok.UserID, args.RoutineID)
	if err != nil || rt == nil {
		return map[string]any{"error": "rotina não encontrada"}, true
	}
	type point struct {
		at    time.Time
		label string
		ov    map[string]any
	}
	points := []point{}
	if len(args.Checkpoints) > 0 {
		for _, cp := range args.Checkpoints {
			if len(points) >= 48 {
				break
			}
			points = append(points, point{at: parseSimNow(cp.At), label: cp.Label, ov: cp.Overrides})
		}
	} else {
		from := parseSimNow(args.From)
		to := parseSimNow(args.To)
		step := args.StepMinutes
		if step <= 0 {
			step = 60
		}
		for cur := from; !cur.After(to) && len(points) < 48; cur = cur.Add(time.Duration(step) * time.Minute) {
			points = append(points, point{at: cur, label: cur.In(mcpBRTZone).Format("15:04")})
		}
	}
	timeline := make([]map[string]any, 0, len(points))
	summary := map[string]int{"allowed": 0, "skipped_window": 0, "deferred_busy": 0, "budget_capped": 0, "would_notify": 0}
	for _, p := range points {
		item := s.evaluateSimulatedStep(*rt, p.at, p.ov)
		item["label"] = p.label
		pol := item["policy_decision"].(routines.ExecutionDecision)
		if pol.Allowed {
			summary["allowed"]++
		} else {
			summary[pol.Outcome]++
		}
		if item["would_notify"] == true {
			summary["would_notify"]++
		}
		timeline = append(timeline, item)
	}
	return map[string]any{"routine_id": rt.ID, "timeline": timeline, "summary": summary}, false
}

func (s *Server) handleRoutineSimulateEvent(ctx context.Context, tok *AuthTokenInfo, rawArgs json.RawMessage) (map[string]any, bool) {
	var args struct {
		EventSource      string         `json:"event_source"`
		EventType        string         `json:"event_type"`
		ExternalRef      string         `json:"external_ref"`
		Text             string         `json:"text"`
		Metadata         map[string]any `json:"metadata"`
		SimulatedNow     string         `json:"simulated_now"`
		ContextOverrides map[string]any `json:"context_overrides"`
		DryRun           *bool          `json:"dry_run"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil || strings.TrimSpace(args.EventSource) == "" {
		return map[string]any{"error": "event_source obrigatório"}, true
	}
	dryRun := true
	if args.DryRun != nil {
		dryRun = *args.DryRun
	}
	var runsOverride *int
	if n, ok := intOverride(args.ContextOverrides, "runs_today"); ok {
		runsOverride = &n
	}
	outcomes, err := s.eventDispatcher().Dispatch(ctx, routines.RoutineEventInput{
		UserID:            tok.UserID,
		EventSource:       args.EventSource,
		EventType:         args.EventType,
		ExternalRef:       args.ExternalRef,
		Text:              args.Text,
		Metadata:          args.Metadata,
		OccurredAt:        parseSimNow(args.SimulatedNow),
		DryRun:            dryRun,
		BusyInCalendar:    boolOverride(args.ContextOverrides, "busy_in_calendar"),
		RunsTodayOverride: runsOverride,
	})
	if err != nil {
		return map[string]any{"error": err.Error()}, true
	}
	return map[string]any{"dry_run": dryRun, "outcomes": outcomes, "count": len(outcomes)}, false
}
