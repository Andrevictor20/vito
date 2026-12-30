package routines

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

var (
	reEveryHours  = regexp.MustCompile(`(?i)a cada\s+(\d+)\s*(?:h|hora|horas)`)
	reEveryMins   = regexp.MustCompile(`(?i)a cada\s+(\d+)\s*(?:min|minuto|minutos)`)
	reDailyAtTime = regexp.MustCompile(`(?i)(?:todo dia|di[aá]rio|às|as)\s*(\d{1,2})(?::(\d{2}))?`)
	reHabitTarget = regexp.MustCompile(`(?i)meta\s+(?:de\s+)?(\d+)`)
)

// RoutineChatResult é retornado por POST /api/v1/routines/{id}/chat para auto-edição contextual.
type RoutineChatResult struct {
	Reply             string   `json:"reply"`
	Mutations         []string `json:"mutations"`
	InvalidateQueries []string `json:"invalidate_queries"`
	Routine           Routine2 `json:"routine"`
}

// ApplyRoutineMetaTool interpreta comandos em linguagem natural ou chamadas diretas de meta-tool
// (Chat Principal, Bottom Sheet da rotina e Modo Voz via delegate_to_vito).
func ApplyRoutineMetaTool(ctx context.Context, repo *Routines2Repo, userID, routineID, message string, now time.Time) (*RoutineChatResult, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	rt, err := repo.GetRoutine(ctx, userID, routineID)
	if err != nil {
		return nil, err
	}
	if rt == nil {
		// Ponte transparente para rotinas legadas armazenadas na tabela `triggers`
		rt, err = repo.SeedFromLegacyTrigger(ctx, userID, routineID)
		if err != nil || rt == nil {
			return nil, err
		}
	}
	low := strings.ToLower(strings.TrimSpace(message))
	var mutations []string
	var replyParts []string

	if strings.Contains(low, "dias úteis") || strings.Contains(low, "dias uteis") || strings.Contains(low, "não roda sábado") || strings.Contains(low, "nao roda sabado") {
		rt.ActiveDays = "weekdays"
		mutations = append(mutations, "update_active_window:active_days=weekdays")
		replyParts = append(replyParts, "agora roda só em dias úteis")
	} else if strings.Contains(low, "fim de semana") || strings.Contains(low, "fins de semana") {
		rt.ActiveDays = "weekends"
		mutations = append(mutations, "update_active_window:active_days=weekends")
		replyParts = append(replyParts, "agora roda só nos fins de semana")
	}
	if strings.Contains(low, "8h às 22h") || strings.Contains(low, "8h as 22h") || strings.Contains(low, "08:00") {
		rt.ActiveHoursStart = "08:00"
		rt.ActiveHoursEnd = "22:00"
		mutations = append(mutations, "update_active_window:08:00-22:00")
		replyParts = append(replyParts, "janela ajustada para 08:00–22:00")
	}
	if strings.Contains(low, "em reunião") || strings.Contains(low, "em reuniao") {
		if strings.Contains(low, "pula") {
			rt.CalendarConflictPolicy = "skip_if_busy"
			mutations = append(mutations, "update_active_window:calendar_conflict_policy=skip_if_busy")
			replyParts = append(replyParts, "vai pular se você estiver em reunião")
		} else {
			rt.CalendarConflictPolicy = "defer_until_free"
			mutations = append(mutations, "update_active_window:calendar_conflict_policy=defer_until_free")
			replyParts = append(replyParts, "vai adiar até você ficar livre")
		}
	}
	if strings.Contains(low, "pausa até segunda") || strings.Contains(low, "pausa ate segunda") || strings.Contains(low, "snooze") {
		days := (int(time.Monday) - int(now.Weekday()) + 7) % 7
		if days == 0 {
			days = 7
		}
		target := now.AddDate(0, 0, days)
		rt.SnoozedUntil = time.Date(target.Year(), target.Month(), target.Day(), 8, 0, 0, 0, time.UTC).Format(time.RFC3339)
		mutations = append(mutations, "set_routine_snooze:until_monday")
		replyParts = append(replyParts, "pausada até segunda-feira às 08:00")
	}
	if strings.Contains(low, "toca alarme") || strings.Contains(low, "alarme crítico") || strings.Contains(low, "alarme critico") || strings.Contains(low, "urgente") {
		rt.CriticalAlarm = true
		mutations = append(mutations, "set_critical_alarm:true")
		replyParts = append(replyParts, "escalada de alarme crítico ativada")
	}
	if strings.Contains(low, "limita a 4x") || strings.Contains(low, "4x por dia") {
		rt.MaxRunsPerDay = 4
		mutations = append(mutations, "update_routine_limits:max_runs_per_day=4")
		replyParts = append(replyParts, "limite ajustado para 4x/dia")
	}
	if strings.Contains(low, "6h") && (strings.Contains(low, "não atualizar") || strings.Contains(low, "nao atualizar") || strings.Contains(low, "avisa")) {
		rt.StaleAfterHours = 6
		rt.StalePolicy = "warn_and_retry"
		mutations = append(mutations, "update_routine_limits:stale_after_hours=6")
		replyParts = append(replyParts, "vai avisar se ficar sem dados novos por 6h")
	}
	if strings.Contains(low, "salva") && strings.Contains(low, "skill") {
		sk, err := repo.UpsertSkill(ctx, RoutineSkill{
			UserID:       userID,
			Name:         "Skill de " + rt.Title,
			Instructions: rt.GoalText,
			OutputFormat: "summary",
		})
		if err == nil && sk != nil {
			rt.SkillID = sk.ID
			mutations = append(mutations, "save_or_attach_skill:"+sk.ID)
			replyParts = append(replyParts, "salva como skill reutilizável")
		}
	}
	if strings.Contains(low, "reativa") || strings.Contains(low, "ativa") {
		if !strings.Contains(low, "desativa") {
			rt.Enabled = true
			mutations = append(mutations, "set_enabled:true")
			replyParts = append(replyParts, "rotina reativada")
		}
	}
	if strings.Contains(low, "desativa") || (strings.Contains(low, "pausa") && !strings.Contains(low, "segunda")) {
		rt.Enabled = false
		mutations = append(mutations, "set_enabled:false")
		replyParts = append(replyParts, "rotina pausada")
	}
	if m := reEveryHours.FindStringSubmatch(low); len(m) == 2 {
		if h, e := strconv.Atoi(m[1]); e == nil && h > 0 {
			rt.ScheduleMode = "interval"
			rt.IntervalMinutes = h * 60
			rt.ScheduleLabel = fmt.Sprintf("a cada %dh", h)
			mutations = append(mutations, fmt.Sprintf("set_interval:%dm", rt.IntervalMinutes))
			replyParts = append(replyParts, fmt.Sprintf("frequência ajustada para a cada %dh", h))
		}
	} else if m := reEveryMins.FindStringSubmatch(low); len(m) == 2 {
		if mins, e := strconv.Atoi(m[1]); e == nil && mins > 0 {
			rt.ScheduleMode = "interval"
			rt.IntervalMinutes = mins
			rt.ScheduleLabel = fmt.Sprintf("a cada %d min", mins)
			mutations = append(mutations, fmt.Sprintf("set_interval:%dm", mins))
			replyParts = append(replyParts, fmt.Sprintf("frequência ajustada para a cada %d min", mins))
		}
	} else if m := reDailyAtTime.FindStringSubmatch(low); len(m) >= 2 && !strings.Contains(low, "8h às 22h") && !strings.Contains(low, "8h as 22h") {
		hh, e := strconv.Atoi(m[1])
		mm := 0
		if len(m) >= 3 && m[2] != "" {
			mm, _ = strconv.Atoi(m[2])
		}
		if e == nil && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 {
			rt.ScheduleMode = "daily"
			rt.ScheduleLabel = fmt.Sprintf("%02d:%02d", hh, mm)
			mutations = append(mutations, "set_schedule:"+rt.ScheduleLabel)
			replyParts = append(replyParts, "horário ajustado para "+rt.ScheduleLabel)
		}
	}
	if strings.Contains(low, "whatsapp") {
		rt.DeliveryChannel = "whatsapp"
		mutations = append(mutations, "set_channel:whatsapp")
		replyParts = append(replyParts, "entrega pelo WhatsApp")
	} else if strings.Contains(low, "telegram") {
		rt.DeliveryChannel = "telegram"
		mutations = append(mutations, "set_channel:telegram")
		replyParts = append(replyParts, "entrega pelo Telegram")
	} else if strings.Contains(low, "no app") {
		rt.DeliveryChannel = "app"
		mutations = append(mutations, "set_channel:app")
		replyParts = append(replyParts, "entrega no app")
	} else if strings.Contains(low, "no feed") {
		rt.DeliveryChannel = "feed"
		mutations = append(mutations, "set_channel:feed")
		replyParts = append(replyParts, "entrega no feed")
	}
	if m := reHabitTarget.FindStringSubmatch(low); len(m) == 2 {
		if target, e := strconv.Atoi(m[1]); e == nil && target > 0 {
			rt.HabitTarget = target
			mutations = append(mutations, fmt.Sprintf("set_habit_target:%d", target))
			replyParts = append(replyParts, fmt.Sprintf("meta ajustada para %d", target))
		}
	}
	if strings.Contains(low, "sempre avisa") {
		rt.OnlyOnChange = false
		mutations = append(mutations, "set_only_on_change:false")
		replyParts = append(replyParts, "vai avisar sempre")
	} else if strings.Contains(low, "só se mudar") || strings.Contains(low, "so se mudar") {
		rt.OnlyOnChange = true
		mutations = append(mutations, "set_only_on_change:true")
		replyParts = append(replyParts, "só vai avisar se houver mudança")
	}

	if len(mutations) > 0 {
		updated, err := repo.UpsertRoutine(ctx, *rt)
		if err != nil {
			return nil, err
		}
		rt = updated
		if rt.LegacyTriggerID != "" && repo.db != nil {
			status := "ACTIVE"
			if !rt.Enabled {
				status = "PAUSED"
			}
			_, _ = repo.db.ExecContext(ctx, `UPDATE triggers SET status = ?, scheduled_time = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
				status, rt.ScheduleLabel, time.Now().UTC().Format(time.RFC3339), rt.LegacyTriggerID, userID)
		}
	}
	reply := "Pronto: " + strings.Join(replyParts, "; ") + "."
	if len(replyParts) == 0 {
		reply = fmt.Sprintf("Entendi seu pedido para '%s'. Você pode ajustar horário, dias úteis, reunião, limite diário, pausa até segunda ou alarme crítico.", rt.Title)
	}
	return &RoutineChatResult{
		Reply:             reply,
		Mutations:         mutations,
		InvalidateQueries: []string{"routine_overview:" + rt.ID, "routines_list", "feed_items"},
		Routine:           *rt,
	}, nil
}

// Routines2Handler expõe os endpoints REST /api/v1/routines/... e /api/v1/routine-skills.
type Routines2Handler struct {
	repo              *Routines2Repo
	userIDFrom        func(r *http.Request) string
	connectedResolver func(ctx context.Context, userID string) map[string]bool
}

// NewRoutines2Handler instancia o handler HTTP de Rotinas 2.0.
func NewRoutines2Handler(repo *Routines2Repo, userIDFrom func(r *http.Request) string) *Routines2Handler {
	return &Routines2Handler{repo: repo, userIDFrom: userIDFrom}
}

// SetConnectedToolkitsResolver injeta o verificador real de integrações OAuth (Etapa 2 do Compilador).
func (h *Routines2Handler) SetConnectedToolkitsResolver(fn func(ctx context.Context, userID string) map[string]bool) {
	h.connectedResolver = fn
}

// RegisterRoutes registra os endpoints de Rotinas 2.0 no router protegido.
// Usa rotas diretas (sem r.Route("/routines", ...)) e /{id}/adjust para coexistir com RoutineHandler sem panic no chi.
func (h *Routines2Handler) RegisterRoutes(r chi.Router) {
	if h == nil || h.repo == nil {
		return
	}
	r.Get("/routines", h.ListRoutines)
	r.Post("/routines/compile", h.Compile)
	r.Post("/routines/promote-reminder", h.PromoteReminder)
	r.Get("/routines/{id}/overview", h.Overview)
	r.Post("/routines/{id}/adjust", h.Chat)
	r.Post("/routines/{id}/habit-tick", h.HabitTick)
	r.Get("/routine-skills", h.ListSkills)
	r.Post("/routine-skills", h.CreateSkill)
}

// ListRoutines retorna todas as rotinas unificadas (v2) do usuário autenticado.
func (h *Routines2Handler) ListRoutines(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	items, err := h.repo.ListRoutinesByUser(r.Context(), uid)
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeR2JSON(w, http.StatusOK, map[string]any{"routines": items})
}

// HabitTick registra progresso determinístico de um hábito (delta ou action: complete | reset).
func (h *Routines2Handler) HabitTick(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	id := chi.URLParam(r, "id")
	var req struct {
		Delta  int    `json:"delta"`
		Action string `json:"action"` // complete | reset
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	rt, err := h.repo.GetRoutine(r.Context(), uid, id)
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if rt == nil {
		writeR2JSON(w, http.StatusNotFound, map[string]string{"error": "routine not found"})
		return
	}
	todayBRT := time.Now().In(brtLocation()).Format("2006-01-02")
	delta := req.Delta
	switch strings.ToLower(strings.TrimSpace(req.Action)) {
	case "complete":
		if rt.HabitTarget > 0 {
			cur := rt.HabitProgressToday
			if rt.HabitProgressDate != todayBRT {
				cur = 0
			}
			delta = rt.HabitTarget - cur
			if delta < 0 {
				delta = 0
			}
		} else {
			delta = 1
		}
	case "reset":
		delta = -rt.HabitProgressToday
		if delta == 0 {
			delta = -1000000
		}
	default:
		if delta == 0 {
			delta = 1
		}
	}
	updated, err := h.repo.IncrementHabitProgress(r.Context(), uid, id, delta, todayBRT)
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	label := fmt.Sprintf("%d", updated.HabitProgressToday)
	if updated.HabitTarget > 0 {
		label = fmt.Sprintf("%d de %d", updated.HabitProgressToday, updated.HabitTarget)
	}
	_, _ = h.repo.RecordRun(r.Context(), RoutineRun{
		RoutineID: updated.ID,
		Outcome:   "habit_logged",
		Summary:   label,
		Status:    "completed",
	})
	if updated.LegacyTriggerID != "" && h.repo.db != nil {
		_, _ = h.repo.db.ExecContext(r.Context(), `UPDATE triggers SET current_value = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
			label, time.Now().UTC().Format(time.RFC3339), updated.LegacyTriggerID, uid)
	}
	writeR2JSON(w, http.StatusOK, map[string]any{
		"routine":        updated,
		"progress_label": label,
	})
}

func (h *Routines2Handler) uid(r *http.Request) string {
	if h.userIDFrom == nil {
		return ""
	}
	return h.userIDFrom(r)
}

func (h *Routines2Handler) Overview(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	id := chi.URLParam(r, "id")
	rt, err := h.repo.GetRoutine(r.Context(), uid, id)
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if rt == nil {
		writeR2JSON(w, http.StatusNotFound, map[string]string{"error": "routine not found"})
		return
	}
	runs, _ := h.repo.ListRuns(r.Context(), id, 20)
	writeR2JSON(w, http.StatusOK, map[string]any{
		"routine":           rt,
		"pending_proposals": []any{},
		"snapshot":          rt.LastSnapshot,
		"budget_summary_pt": FormatBudgetSummaryPTBR(*rt),
		"runs":              runs,
		"composer_chips": []string{
			"Só dias úteis",
			"Das 8h às 22h",
			"Adiar em reunião",
			"Pausar até segunda",
			"Ativar alarme crítico",
		},
	})
}

func (h *Routines2Handler) Chat(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	id := chi.URLParam(r, "id")
	var req struct {
		Message string `json:"message"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeR2JSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	res, err := ApplyRoutineMetaTool(r.Context(), h.repo, uid, id, req.Message, time.Now().UTC())
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if res == nil {
		writeR2JSON(w, http.StatusNotFound, map[string]string{"error": "routine not found"})
		return
	}
	writeR2JSON(w, http.StatusOK, res)
}

func (h *Routines2Handler) Compile(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	var req CompileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeR2JSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	req.UserID = uid
	var connected map[string]bool
	if h.connectedResolver != nil {
		connected = h.connectedResolver(r.Context(), uid)
	}
	res, err := CompileRoutine(r.Context(), h.repo, req, connected)
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeR2JSON(w, http.StatusOK, res)
}

// PromoteReminder promove um lembrete recorrente ou busca em Rotina 2.0 preservando o histórico.
func (h *Routines2Handler) PromoteReminder(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	var req struct {
		Title         string `json:"title"`
		GoalText      string `json:"goal_text"`
		Category      string `json:"category"`
		ScheduleLabel string `json:"schedule_label"`
		ActiveStart   string `json:"active_hours_start"`
		ActiveEnd     string `json:"active_hours_end"`
		ActiveDays    string `json:"active_days"`
		SourceRef     string `json:"source_ref"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Title) == "" {
		writeR2JSON(w, http.StatusBadRequest, map[string]string{"error": "title é obrigatório"})
		return
	}
	if req.Category == "" {
		req.Category = "lembrete"
	}
	if req.ScheduleLabel == "" {
		req.ScheduleLabel = "diário"
	}
	if req.ActiveDays == "" {
		req.ActiveDays = "daily"
	}
	rt, err := h.repo.UpsertRoutine(r.Context(), Routine2{
		UserID:           uid,
		Title:            req.Title,
		Category:         req.Category,
		Enabled:          true,
		GoalText:         req.GoalText,
		ScheduleLabel:    req.ScheduleLabel,
		DeliveryChannel:  "app",
		OnlyOnChange:     false,
		ActiveHoursStart: req.ActiveStart,
		ActiveHoursEnd:   req.ActiveEnd,
		ActiveDays:       req.ActiveDays,
		CompiledSpec:     map[string]any{"promoted_from": req.SourceRef},
	})
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	_, _ = h.repo.RecordRun(r.Context(), RoutineRun{
		RoutineID: rt.ID,
		Outcome:   "baseline_created",
		Summary:   "Promovida de lembrete/busca preservando histórico.",
	})
	writeR2JSON(w, http.StatusCreated, rt)
}

func (h *Routines2Handler) ListSkills(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	skills, err := h.repo.ListSkills(r.Context(), uid)
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeR2JSON(w, http.StatusOK, map[string]any{"skills": skills})
}

func (h *Routines2Handler) CreateSkill(w http.ResponseWriter, r *http.Request) {
	uid := h.uid(r)
	var sk RoutineSkill
	if err := json.NewDecoder(r.Body).Decode(&sk); err != nil {
		writeR2JSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	sk.UserID = uid
	saved, err := h.repo.UpsertSkill(r.Context(), sk)
	if err != nil {
		writeR2JSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeR2JSON(w, http.StatusCreated, saved)
}

func writeR2JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
