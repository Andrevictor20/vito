package proactive

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"regexp"
	"strings"
	"sync"
	"time"
)

// SensoScorer é a interface opcional compatível com *senso.Engine (Vito Senso v5).
type SensoScorer interface {
	Ready() bool
	Embed(text string) []float32
}

var (
	brtZone        = time.FixedZone("BRT", -3*3600)
	nonAlphaNumRe  = regexp.MustCompile(`[^a-z0-9]+`)
	travelKeywords = []string{"voo", "embarque", "passagem", "reserva", "hotel", "check-in", "checkin", "urgente", "atrasado", "cancelado"}
)

// DiscoverySignal representa uma oportunidade descoberta antes da deduplicação/publicação.
type DiscoverySignal struct {
	UserID       string
	GroupKey     string
	Topic        string
	Title        string
	BodyMarkdown string
	Score        int
	Provenance   map[string]any
}

// ProactiveDiscoveryWorker descobre oportunidades proativas via SQLite (0 tokens) + Senso v5 opcional.
type ProactiveDiscoveryWorker struct {
	db         *sql.DB
	feedSvc    *FeedService
	gatekeeper *AttentionGatekeeper
	senso      SensoScorer
	interval   time.Duration

	mu     sync.Mutex
	stopCh chan struct{}
	wg     sync.WaitGroup
}

// NewProactiveDiscoveryWorker cria o worker periódico de proatividade espontânea.
func NewProactiveDiscoveryWorker(db *sql.DB, feedSvc *FeedService, gatekeeper *AttentionGatekeeper, sensoEngine SensoScorer) *ProactiveDiscoveryWorker {
	return &ProactiveDiscoveryWorker{
		db:         db,
		feedSvc:    feedSvc,
		gatekeeper: gatekeeper,
		senso:      sensoEngine,
		interval:   3 * time.Hour,
	}
}

// Start inicia o loop periódico em background (ticker de 3h), ignorando horário silencioso (22h–07h BRT).
func (w *ProactiveDiscoveryWorker) Start() {
	if w == nil || w.db == nil || w.feedSvc == nil {
		return
	}
	w.mu.Lock()
	if w.stopCh != nil {
		w.mu.Unlock()
		return
	}
	stopCh := make(chan struct{})
	w.stopCh = stopCh
	w.wg.Add(1)
	w.mu.Unlock()

	go func() {
		defer w.wg.Done()
		ticker := time.NewTicker(w.interval)
		defer ticker.Stop()
		for {
			select {
			case <-stopCh:
				return
			case now := <-ticker.C:
				if isQuietHoursBRT(now) {
					continue
				}
				ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
				_, _ = w.RunOnce(ctx, now)
				cancel()
			}
		}
	}()
}

// Stop encerra graciosamente o loop periódico.
func (w *ProactiveDiscoveryWorker) Stop() {
	if w == nil {
		return
	}
	w.mu.Lock()
	stopCh := w.stopCh
	w.stopCh = nil
	w.mu.Unlock()
	if stopCh != nil {
		close(stopCh)
	}
	w.wg.Wait()
}

// RunOnce executa uma varredura determinística completa e retorna o número de itens publicados.
func (w *ProactiveDiscoveryWorker) RunOnce(ctx context.Context, now time.Time) (int, error) {
	if w == nil || w.db == nil || w.feedSvc == nil {
		return 0, nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	if isQuietHoursBRT(now) {
		return 0, nil
	}

	var signals []DiscoverySignal
	if s1, err := w.scanFinanceSignals(ctx, now); err == nil {
		signals = append(signals, s1...)
	}
	if s2, err := w.scanCommunicationSignals(ctx, now); err == nil {
		signals = append(signals, s2...)
	}
	if s3, err := w.scanCommuteSignals(ctx, now); err == nil {
		signals = append(signals, s3...)
	}

	published := 0
	for _, sig := range signals {
		if sig.UserID == "" || sig.GroupKey == "" {
			continue
		}
		if w.hasRecentFeedItem(ctx, sig.UserID, sig.GroupKey, now.Add(-48*time.Hour)) {
			continue
		}
		score := w.scoreWithSenso(sig)
		if sig.Provenance == nil {
			sig.Provenance = map[string]any{}
		}
		sig.Provenance["source"] = "proactive_discovery"
		sig.Provenance["senso_ready"] = w.senso != nil && w.senso.Ready()

		_, err := w.feedSvc.CreateItem(ctx, FeedItem{
			UserID:       sig.UserID,
			Kind:         FeedKindProactiveIdea,
			Topic:        sig.Topic,
			Title:        sig.Title,
			BodyMarkdown: sig.BodyMarkdown,
			ActionLabel:  "Criar rotina para isso",
			Score:        score,
			GroupKey:     sig.GroupKey,
			Provenance:   sig.Provenance,
			CreatedAt:    now.UTC().Format(time.RFC3339),
		})
		if err != nil {
			continue
		}
		published++
		w.routeThroughGatekeeper(sig, score, now)
	}
	return published, nil
}

func (w *ProactiveDiscoveryWorker) scanFinanceSignals(ctx context.Context, now time.Time) ([]DiscoverySignal, error) {
	since := now.UTC().Add(-60 * 24 * time.Hour).Format(time.RFC3339)
	rows, err := w.db.QueryContext(ctx, `
		SELECT user_id, description, amount, occurred_at
		FROM finance_transactions
		WHERE occurred_at >= ?
		ORDER BY user_id, occurred_at ASC
	`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type txEntry struct {
		userID string
		desc   string
		norm   string
		amount float64
		month  string
	}
	grouped := make(map[string][]txEntry)
	for rows.Next() {
		var uid, desc, occ string
		var amt float64
		if err := rows.Scan(&uid, &desc, &amt, &occ); err != nil {
			continue
		}
		month := ""
		if len(occ) >= 7 {
			month = occ[:7]
		}
		norm := normalizeDesc(desc)
		if uid == "" || norm == "" || month == "" {
			continue
		}
		key := uid + "|" + norm
		grouped[key] = append(grouped[key], txEntry{userID: uid, desc: desc, norm: norm, amount: math.Abs(amt), month: month})
	}
	_ = rows.Err()
	_ = rows.Close()

	var out []DiscoverySignal
	for _, entries := range grouped {
		if len(entries) < 2 {
			continue
		}
		first, last := entries[0], entries[len(entries)-1]
		if first.month == last.month || first.amount <= 0 {
			continue
		}
		if w.hasActiveRoutineMatching(ctx, first.userID, []string{"financ", "assinat", "fatura", "gasto", first.norm}) {
			continue
		}
		pct := ((last.amount - first.amount) / first.amount) * 100
		if pct > 10 {
			out = append(out, DiscoverySignal{
				UserID:   first.userID,
				GroupKey: "proactive:finance:" + first.norm,
				Topic:    "financas",
				Title:    fmt.Sprintf("Reajuste de %.0f%% em %s", pct, strings.TrimSpace(last.desc)),
				BodyMarkdown: fmt.Sprintf(
					"Detectei cobrança recorrente de **%s** que subiu de R$ %.2f (%s) para R$ %.2f (%s).",
					strings.TrimSpace(last.desc), first.amount, first.month, last.amount, last.month,
				),
				Score:      65,
				Provenance: map[string]any{"signal": "finance_recurring_increase", "pct_increase": math.Round(pct*10) / 10},
			})
		}
	}
	return out, nil
}

func (w *ProactiveDiscoveryWorker) scanCommunicationSignals(ctx context.Context, now time.Time) ([]DiscoverySignal, error) {
	var hasTable int
	err := w.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='whatsapp_messages'`).Scan(&hasTable)
	if err != nil || hasTable == 0 {
		return nil, nil
	}
	since := now.UTC().Add(-72 * time.Hour).Format(time.RFC3339)
	rows, err := w.db.QueryContext(ctx, `
		SELECT id, user_id, body, created_at
		FROM whatsapp_messages
		WHERE created_at >= ?
		LIMIT 50
	`, since)
	if err != nil {
		return nil, nil
	}
	defer rows.Close()

	var out []DiscoverySignal
	for rows.Next() {
		var id, uid, body, createdAt string
		if err := rows.Scan(&id, &uid, &body, &createdAt); err != nil {
			continue
		}
		lower := strings.ToLower(body)
		for _, kw := range travelKeywords {
			if strings.Contains(lower, kw) {
				out = append(out, DiscoverySignal{
					UserID:       uid,
					GroupKey:     "proactive:vip:" + id,
					Topic:        "viagem",
					Title:        "Aviso importante detectado nas mensagens",
					BodyMarkdown: fmt.Sprintf("Encontrei uma mensagem recente mencionando **%s**. Deseja monitorar isso?", kw),
					Score:        58,
					Provenance:   map[string]any{"signal": "comm_keyword", "keyword": kw},
				})
				break
			}
		}
	}
	return out, rows.Err()
}

func (w *ProactiveDiscoveryWorker) scanCommuteSignals(ctx context.Context, now time.Time) ([]DiscoverySignal, error) {
	startISO := now.UTC().Format(time.RFC3339)
	endISO := now.UTC().Add(36 * time.Hour).Format(time.RFC3339)
	rows, err := w.db.QueryContext(ctx, `
		SELECT id, user_id, title, location, start_at
		FROM events
		WHERE location IS NOT NULL AND TRIM(location) != ''
		  AND start_at >= ? AND start_at <= ?
	`, startISO, endISO)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type evRow struct{ id, uid, title, loc, startAt string }
	var pending []evRow
	for rows.Next() {
		var r evRow
		if err := rows.Scan(&r.id, &r.uid, &r.title, &r.loc, &r.startAt); err != nil {
			continue
		}
		pending = append(pending, r)
	}
	_ = rows.Err()
	_ = rows.Close()

	var out []DiscoverySignal
	for _, r := range pending {
		if w.hasActiveRoutineMatching(ctx, r.uid, []string{"saída", "saida", "trânsito", "transito", "deslocamento", "rota"}) {
			continue
		}
		out = append(out, DiscoverySignal{
			UserID:   r.uid,
			GroupKey: "proactive:commute:" + r.id,
			Topic:    "agenda",
			Title:    fmt.Sprintf("Alerta de saída para %s", strings.TrimSpace(r.title)),
			BodyMarkdown: fmt.Sprintf(
				"Você tem **%s** presencial em *%s* (%s) e nenhuma rotina de deslocamento ativa.",
				strings.TrimSpace(r.title), strings.TrimSpace(r.loc), r.startAt,
			),
			Score:      62,
			Provenance: map[string]any{"signal": "commute_event", "event_id": r.id, "location": r.loc},
		})
	}
	return out, nil
}

func (w *ProactiveDiscoveryWorker) hasActiveRoutineMatching(ctx context.Context, userID string, terms []string) bool {
	rows, err := w.db.QueryContext(ctx, `SELECT title, category, goal_text FROM routines WHERE user_id = ? AND enabled = 1`, userID)
	if err != nil {
		return false
	}
	defer rows.Close()
	for rows.Next() {
		var title, cat, goal string
		if err := rows.Scan(&title, &cat, &goal); err != nil {
			continue
		}
		blob := strings.ToLower(title + " " + cat + " " + goal)
		for _, t := range terms {
			if t != "" && strings.Contains(blob, strings.ToLower(t)) {
				return true
			}
		}
	}
	return false
}

func (w *ProactiveDiscoveryWorker) hasRecentFeedItem(ctx context.Context, userID, groupKey string, since time.Time) bool {
	var cnt int
	err := w.db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM feed_items
		WHERE user_id = ? AND group_key = ? AND created_at >= ?
	`, userID, groupKey, since.UTC().Format(time.RFC3339)).Scan(&cnt)
	return err == nil && cnt > 0
}

func (w *ProactiveDiscoveryWorker) scoreWithSenso(sig DiscoverySignal) int {
	score := sig.Score
	if w.senso != nil && w.senso.Ready() {
		vec := w.senso.Embed(sig.Title + " " + sig.BodyMarkdown)
		if len(vec) > 0 {
			score += 5
		}
	}
	return clampInt(score, 0, 100)
}

func (w *ProactiveDiscoveryWorker) routeThroughGatekeeper(sig DiscoverySignal, score int, now time.Time) {
	if w.gatekeeper == nil {
		return
	}
	alert := CandidateAlert{
		UserID:       sig.UserID,
		Kind:         KindInformative,
		Topic:        sig.Topic,
		Title:        sig.Title,
		Body:         sig.BodyMarkdown,
		InQuietHours: isQuietHoursBRT(now),
		Now:          now,
	}
	d := w.gatekeeper.Evaluate(alert)
	if d.Route == RouteSilent && score < 55 {
		return
	}
	if isMorningBriefWindowBRT(now) {
		w.gatekeeper.EnqueueMorningBrief(alert)
		return
	}
	w.gatekeeper.EnqueueDebounce(alert)
}

func normalizeDesc(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = nonAlphaNumRe.ReplaceAllString(s, "_")
	return strings.Trim(s, "_")
}

func isQuietHoursBRT(now time.Time) bool {
	hr := now.In(brtZone).Hour()
	return hr >= 22 || hr < 7
}

func isMorningBriefWindowBRT(now time.Time) bool {
	t := now.In(brtZone)
	mins := t.Hour()*60 + t.Minute()
	return mins >= 7*60 && mins <= 9*60+30
}
