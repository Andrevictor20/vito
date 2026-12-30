package proactive

import (
	"fmt"
	"strings"
	"sync"
	"time"
)

// Destinos decididos pelo AttentionGatekeeper.
const (
	RouteSilent    = "silent"     // < 30: só snapshot/histórico
	RouteFeed      = "feed"       // 30-59: Feed do Vito
	RouteHomeSoft  = "home_soft"  // 60-79: faixa Atenção agora na Home (máx 3) + badge
	RouteImmediate = "immediate"  // >= 80: WhatsApp/Telegram/Push + Home
)

// AlertKind identifica a pontuação base do alerta candidato.
const (
	KindRoutineCritical = "routine_critical" // +55
	KindApprovalDue     = "approval_due"     // +45
	KindReplyNeeded     = "reply_needed"     // +35
	KindInformative     = "informative"      // +20
)

// CandidateAlert descreve um alerta candidato avaliado pelo AttentionGatekeeper.
type CandidateAlert struct {
	UserID            string     `json:"user_id"`
	Kind              string     `json:"kind"`
	Topic             string     `json:"topic,omitempty"`
	Title             string     `json:"title"`
	Body              string     `json:"body"`
	DueAt             *time.Time `json:"due_at,omitempty"`
	VIPScore          int        `json:"vip_score"` // 0..30
	InMeetingNow      bool       `json:"in_meeting_now"`
	InVoiceSession    bool       `json:"in_voice_session"`
	InQuietHours      bool       `json:"in_quiet_hours"`
	RecentIgnoredCnt  int        `json:"recent_ignored_count"`
	PushedLast15Min   bool       `json:"pushed_last_15_min"`
	CriticalAlarmFlag bool       `json:"critical_alarm"`
	PrefWeight        float64    `json:"pref_weight,omitempty"` // 0 = padrão (1.0)
	PrefMuted         bool       `json:"pref_muted,omitempty"`
	Now               time.Time  `json:"now"`
}

// GatekeeperDecision detalha a pontuação e o destino de um alerta.
type GatekeeperDecision struct {
	Score         int    `json:"score"`
	Base          int    `json:"base"`
	DeadlineBonus int    `json:"deadline_bonus"`
	VIPBonus      int    `json:"vip_bonus"`
	BusyPenalty   int    `json:"busy_penalty"`
	FatiguePen    int    `json:"fatigue_penalty"`
	Route         string `json:"route"`
	CriticalAlarm bool   `json:"critical_alarm"`
	OverrideQuiet bool   `json:"override_quiet"`
	Reason        string `json:"reason"`
}

// AttentionGatekeeper é o motor determinístico único de silêncio e ritmo (< 350 linhas).
// Fórmula: Score = Base + Prazo + VIP - Ocupado - Fadiga (clampado em 0..100).
type AttentionGatekeeper struct {
	mu             sync.Mutex
	debounceWindow time.Duration
	pending        map[string][]CandidateAlert
	morningPending map[string][]CandidateAlert
	timers         map[string]*time.Timer
	onFlush        func(userID string, batch []CandidateAlert, digest string)
}

// NewAttentionGatekeeper instancia o porteiro único de interrupções.
func NewAttentionGatekeeper(debounceWindow time.Duration) *AttentionGatekeeper {
	if debounceWindow <= 0 {
		debounceWindow = 60 * time.Second
	}
	return &AttentionGatekeeper{
		debounceWindow: debounceWindow,
		pending:        make(map[string][]CandidateAlert),
		morningPending: make(map[string][]CandidateAlert),
		timers:         make(map[string]*time.Timer),
	}
}

// SetFlushCallback define o callback invocado quando o debouncer de 60s consolida alertas.
func (g *AttentionGatekeeper) SetFlushCallback(fn func(userID string, batch []CandidateAlert, digest string)) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.onFlush = fn
}

// Evaluate calcula deterministicamente a pontuação (0..100) e a faixa de entrega.
func (g *AttentionGatekeeper) Evaluate(c CandidateAlert) GatekeeperDecision {
	now := c.Now
	if now.IsZero() {
		now = time.Now().UTC()
	}

	if c.PrefMuted && !c.CriticalAlarmFlag {
		return GatekeeperDecision{
			Score:  0,
			Route:  RouteSilent,
			Reason: "topic_muted_by_user",
		}
	}

	base := baseScoreForKind(c.Kind)
	deadline := deadlineBonus(c.DueAt, now)
	vip := clampInt(c.VIPScore, 0, 30)

	busy := 0
	if c.InMeetingNow {
		busy += 25
	}
	if c.InVoiceSession {
		busy += 35
	}
	overrideQuiet := false
	if c.InQuietHours {
		if base+deadline >= 85 || c.CriticalAlarmFlag {
			overrideQuiet = true
		} else {
			busy += 40
		}
	}

	fatigue := 0
	if c.RecentIgnoredCnt >= 3 {
		fatigue += 20
	}
	if c.PushedLast15Min {
		fatigue += 15
	}

	raw := base + deadline + vip - busy - fatigue
	if c.PrefWeight > 0 && c.PrefWeight != 1.0 {
		raw = int(float64(raw) * c.PrefWeight)
	}
	score := clampInt(raw, 0, 100)

	route := routeForScore(score)
	escalateAlarm := false
	if c.CriticalAlarmFlag && (score >= 80 || overrideQuiet) {
		route = RouteImmediate
		escalateAlarm = true
	}

	reason := fmt.Sprintf("base=%d+prazo=%d+vip=%d-ocupado=%d-fadiga=%d", base, deadline, vip, busy, fatigue)
	if overrideQuiet {
		reason += "+override_quiet"
	}
	if escalateAlarm {
		reason += "+critical_alarm"
	}

	return GatekeeperDecision{
		Score:         score,
		Base:          base,
		DeadlineBonus: deadline,
		VIPBonus:      vip,
		BusyPenalty:   busy,
		FatiguePen:    fatigue,
		Route:         route,
		CriticalAlarm: escalateAlarm,
		OverrideQuiet: overrideQuiet,
		Reason:        reason,
	}
}

// EnqueueDebounce agrupa alertas simultâneos do mesmo user_id dentro da janela (padrão 60s).
func (g *AttentionGatekeeper) EnqueueDebounce(c CandidateAlert) {
	if g == nil || strings.TrimSpace(c.UserID) == "" {
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	g.pending[c.UserID] = append(g.pending[c.UserID], c)
	if _, exists := g.timers[c.UserID]; exists {
		return
	}
	uid := c.UserID
	g.timers[uid] = time.AfterFunc(g.debounceWindow, func() {
		g.FlushUser(uid)
	})
}

// FlushUser consolida os alertas pendentes do usuário em uma mensagem fluida de 3–4 linhas.
func (g *AttentionGatekeeper) FlushUser(userID string) ([]CandidateAlert, string) {
	g.mu.Lock()
	batch := g.pending[userID]
	delete(g.pending, userID)
	if t, ok := g.timers[userID]; ok {
		t.Stop()
		delete(g.timers, userID)
	}
	cb := g.onFlush
	g.mu.Unlock()

	if len(batch) == 0 {
		return nil, ""
	}
	digest := FormatDebouncedDigest(batch)
	if cb != nil {
		cb(userID, batch, digest)
	}
	return batch, digest
}

// EnqueueMorningBrief acumula entregas não-urgentes da janela matinal (07:00–09:30 BRT)
// para consolidação em um único Morning Brief estruturado.
func (g *AttentionGatekeeper) EnqueueMorningBrief(c CandidateAlert) {
	if g == nil || strings.TrimSpace(c.UserID) == "" {
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	g.morningPending[c.UserID] = append(g.morningPending[c.UserID], c)
}

// FlushMorningBrief consolida e esvazia os itens matinais pendentes do usuário.
func (g *AttentionGatekeeper) FlushMorningBrief(userID string) ([]CandidateAlert, string) {
	if g == nil || strings.TrimSpace(userID) == "" {
		return nil, ""
	}
	g.mu.Lock()
	batch := g.morningPending[userID]
	delete(g.morningPending, userID)
	cb := g.onFlush
	g.mu.Unlock()
	if len(batch) == 0 {
		return nil, ""
	}
	digest := BuildMorningBriefDigest(batch)
	if cb != nil {
		cb(userID, batch, digest)
	}
	return batch, digest
}

// BuildMorningBriefDigest gera um resumo matinal único e coeso agrupando itens não-urgentes.
func BuildMorningBriefDigest(batch []CandidateAlert) string {
	if len(batch) == 0 {
		return ""
	}
	lines := make([]string, 0, len(batch)+2)
	lines = append(lines, "🌅 Resumo da manhã do Vito")
	for _, item := range batch {
		title := strings.TrimSpace(item.Title)
		if title == "" {
			continue
		}
		if topic := strings.TrimSpace(item.Topic); topic != "" {
			lines = append(lines, fmt.Sprintf("• [%s] %s", topic, title))
		} else {
			lines = append(lines, "• "+title)
		}
	}
	return strings.Join(lines, "\n")
}

// FormatDebouncedDigest gera um resumo curto (máx 4 linhas) para múltiplos alertas simultâneos.
func FormatDebouncedDigest(batch []CandidateAlert) string {
	if len(batch) == 0 {
		return ""
	}
	if len(batch) == 1 {
		return strings.TrimSpace(batch[0].Title)
	}
	lines := make([]string, 0, 4)
	limit := 3
	if len(batch) < limit {
		limit = len(batch)
	}
	for i := 0; i < limit; i++ {
		lines = append(lines, "• "+strings.TrimSpace(batch[i].Title))
	}
	if len(batch) > limit {
		lines = append(lines, fmt.Sprintf("• +%d outros alertas", len(batch)-limit))
	}
	return strings.Join(lines, "\n")
}

func baseScoreForKind(kind string) int {
	switch strings.ToLower(strings.TrimSpace(kind)) {
	case KindRoutineCritical, "critical_alarm":
		return 55
	case KindApprovalDue, "approval":
		return 45
	case KindReplyNeeded, "reply":
		return 35
	default:
		return 20
	}
}

func deadlineBonus(dueAt *time.Time, now time.Time) int {
	if dueAt == nil || dueAt.IsZero() {
		return 0
	}
	diff := dueAt.UTC().Sub(now.UTC())
	switch {
	case diff <= 2*time.Hour:
		return 40
	case diff <= 24*time.Hour:
		return 25
	case diff <= 48*time.Hour:
		return 10
	default:
		return 0
	}
}

func routeForScore(score int) string {
	switch {
	case score < 30:
		return RouteSilent
	case score < 60:
		return RouteFeed
	case score < 80:
		return RouteHomeSoft
	default:
		return RouteImmediate
	}
}

func clampInt(v, minV, maxV int) int {
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}
