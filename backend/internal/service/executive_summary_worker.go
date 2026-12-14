package service

import (
	"context"
	"database/sql"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/timeutil"
	"github.com/andrevmp/vito/backend/internal/platform/worker"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// ExecutiveSummaryWorker monitora os horários de fechamento de ciclos (diário, semanal e mensal)
// e despacha notificações executivas informando que os resumos estão disponíveis.
type ExecutiveSummaryWorker struct {
	db              *sql.DB
	userRepo        domain.UserRepository
	notifSvc        *NotificationService
	attentionBudget *AttentionBudgetService
	proactiveIntel  *ProactiveIntelService
	correlator      *CrossChannelCorrelator
	checkInterval   time.Duration
	location        *time.Location
	loop            *worker.PeriodicLoop
	mu              sync.Mutex
}

// SetAttentionBudget injeta o controlador de orçamento de atenção no worker de resumos.
func (w *ExecutiveSummaryWorker) SetAttentionBudget(ab *AttentionBudgetService) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.attentionBudget = ab
}

// SetProactiveIntel conecta a inteligência SQL para enriquecer resumos com alertas de sobrecarga.
func (w *ExecutiveSummaryWorker) SetProactiveIntel(pi *ProactiveIntelService) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.proactiveIntel = pi
}

// SetCorrelator conecta o correlacionador entre canais para detectar pendências em notificações/conversas.
func (w *ExecutiveSummaryWorker) SetCorrelator(c *CrossChannelCorrelator) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.correlator = c
}

func (w *ExecutiveSummaryWorker) getAttentionBudget() *AttentionBudgetService {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.attentionBudget
}

// NewExecutiveSummaryWorker instancia o worker de resumos executivos.
func NewExecutiveSummaryWorker(
	db *sql.DB,
	userRepo domain.UserRepository,
	notifSvc *NotificationService,
	checkInterval ...time.Duration,
) *ExecutiveSummaryWorker {
	interval := 1 * time.Minute
	if len(checkInterval) > 0 && checkInterval[0] > 0 {
		interval = checkInterval[0]
	}

	loc := timeutil.SaoPauloLocation()

	return &ExecutiveSummaryWorker{
		db:            db,
		userRepo:      userRepo,
		notifSvc:      notifSvc,
		checkInterval: interval,
		location:      loc,
		loop:          worker.NewPeriodicLoop(interval, false),
	}
}

// SetLocation permite customizar o timezone para testes unitários.
func (w *ExecutiveSummaryWorker) SetLocation(loc *time.Location) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.location = loc
}

// isAlreadyDispatched verifica idempotência no banco de dados.
func (w *ExecutiveSummaryWorker) isAlreadyDispatched(userID, summaryType, periodKey string) bool {
	if w.db == nil {
		return false
	}
	var count int
	query := `SELECT COUNT(*) FROM summary_dispatches WHERE user_id = ? AND summary_type = ? AND period_key = ?`
	err := w.db.QueryRow(query, userID, summaryType, periodKey).Scan(&count)
	return err == nil && count > 0
}

// markDispatched registra que a notificação foi enviada.
func (w *ExecutiveSummaryWorker) markDispatched(userID, summaryType, periodKey string, now time.Time) error {
	if w.db == nil {
		return nil
	}
	query := `
		INSERT INTO summary_dispatches (id, user_id, summary_type, period_key, dispatched_at)
		VALUES (?, ?, ?, ?, ?)
		ON CONFLICT(user_id, summary_type, period_key) DO NOTHING
	`
	_, err := w.db.Exec(query, uuid.New().String(), userID, summaryType, periodKey, now.UTC())
	return err
}

// listUserIDs busca todos os usuários com tokens registrados ou ativos no banco.
func (w *ExecutiveSummaryWorker) listUserIDs() ([]string, error) {
	if w.db == nil {
		return nil, nil
	}
	query := `SELECT id FROM users`
	rows, err := w.db.Query(query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var userIDs []string
	for rows.Next() {
		var uid string
		if err := rows.Scan(&uid); err == nil {
			userIDs = append(userIDs, uid)
		}
	}
	return userIDs, rows.Err()
}

// CheckAndDispatchSummaries avalia os horários diário, semanal e mensal e despacha alertas.
func (w *ExecutiveSummaryWorker) CheckAndDispatchSummaries(now time.Time) (int, error) {
	w.mu.Lock()
	loc := w.location
	w.mu.Unlock()

	userNow := now.In(loc)
	timeHM := userNow.Format("15:04")
	dispatchedCount := 0

	userIDs, err := w.listUserIDs()
	if err != nil || len(userIDs) == 0 {
		return 0, err
	}

	for _, userID := range userIDs {
		// 1. Resumo Diário (todos os dias às 20:30)
		if timeHM == "20:30" {
			periodKey := userNow.Format("2006-01-02")
			if !w.isAlreadyDispatched(userID, "daily", periodKey) {
				title := "🌅 Balanço do Dia Concluído"
				body := w.buildDailySummaryBody(context.Background(), userID, userNow)
				data := map[string]interface{}{
					"type":      "daily_summary",
					"date":      periodKey,
					"channelId": "vito_summaries",
				}
				if w.notifSvc != nil {
					cand := AttentionCandidate{
						UserID:       userID,
						SourceWorker: "executive_summary_worker",
						Category:     "resumo",
						Urgency:      "normal",
						DedupKey:     "summary:daily:" + periodKey,
						Title:        title,
						Body:         body,
						Now:          now,
					}
					if allowed, _ := w.getAttentionBudget().ShouldDeliver(context.Background(), cand); allowed {
						_, _ = w.notifSvc.SendPushToUser(userID, title, body, "default", data)
					}
				}
				_ = w.markDispatched(userID, "daily", periodKey, now)
				dispatchedCount++
			}
		}

		// 2. Balanço Semanal (Domingos às 20:00)
		if userNow.Weekday() == time.Sunday && timeHM == "20:00" {
			_, week := userNow.ISOWeek()
			periodKey := fmt.Sprintf("%d-W%02d", userNow.Year(), week)
			if !w.isAlreadyDispatched(userID, "weekly", periodKey) {
				title := "📊 Balanço Semanal Disponível"
				body := "Seu Raio-X semanal está pronto! Confira sua distribuição de tempo e produtividade na Central de Resumos."
				data := map[string]interface{}{
					"type":      "weekly_summary",
					"week":      periodKey,
					"channelId": "vito_summaries",
				}
				if w.notifSvc != nil {
					cand := AttentionCandidate{
						UserID:       userID,
						SourceWorker: "executive_summary_worker",
						Category:     "resumo",
						Urgency:      "normal",
						DedupKey:     "summary:weekly:" + periodKey,
						Title:        title,
						Body:         body,
						Now:          now,
					}
					if allowed, _ := w.getAttentionBudget().ShouldDeliver(context.Background(), cand); allowed {
						_, _ = w.notifSvc.SendPushToUser(userID, title, body, "default", data)
					}
				}
				_ = w.markDispatched(userID, "weekly", periodKey, now)
				dispatchedCount++
			}
		}

		// 3. Perspectiva Mensal (1º dia de cada mês às 09:00)
		if userNow.Day() == 1 && timeHM == "09:00" {
			periodKey := userNow.Format("2006-01")
			if !w.isAlreadyDispatched(userID, "monthly", periodKey) {
				title := "🗓️ Perspectiva Mensal Consolidada"
				body := "Novo mês iniciado! O balanço do mês anterior foi consolidado para sua reflexão na Central de Resumos."
				data := map[string]interface{}{
					"type":      "monthly_summary",
					"month":     periodKey,
					"channelId": "vito_summaries",
				}
				if w.notifSvc != nil {
					cand := AttentionCandidate{
						UserID:       userID,
						SourceWorker: "executive_summary_worker",
						Category:     "resumo",
						Urgency:      "normal",
						DedupKey:     "summary:monthly:" + periodKey,
						Title:        title,
						Body:         body,
						Now:          now,
					}
					if allowed, _ := w.getAttentionBudget().ShouldDeliver(context.Background(), cand); allowed {
						_, _ = w.notifSvc.SendPushToUser(userID, title, body, "default", data)
					}
				}
				_ = w.markDispatched(userID, "monthly", periodKey, now)
				dispatchedCount++
			}
		}
	}

	return dispatchedCount, nil
}

func (w *ExecutiveSummaryWorker) buildDailySummaryBody(ctx context.Context, userID string, userNow time.Time) string {
	base := "O Vito fechou o panorama do seu dia. Veja tarefas concluídas e compromissos na Central de Resumos."
	w.mu.Lock()
	pi := w.proactiveIntel
	corr := w.correlator
	w.mu.Unlock()

	var extras []string
	if pi != nil {
		if ov, err := pi.DetectScheduleOverload(ctx, userID, userNow.Add(24*time.Hour)); err == nil && ov != nil && ov.Overloaded {
			extras = append(extras, fmt.Sprintf("Amanhã há bloco de %.1fh seguidas na agenda — considere reservar pausa.", ov.MaxConsecutiveHours))
		}
	}
	if corr != nil && w.db != nil {
		rows, err := w.db.QueryContext(ctx, `
			SELECT channel, content, created_at FROM conversation_turns
			WHERE user_id = ? AND role = 'user' AND created_at >= ?
			ORDER BY created_at DESC LIMIT 8
		`, userID, userNow.Add(-24*time.Hour).UTC())
		if err == nil {
			var signals []ChannelSignal
			for rows.Next() {
				var ch, content string
				var ts time.Time
				if scanErr := rows.Scan(&ch, &content, &ts); scanErr == nil {
					signals = append(signals, ChannelSignal{Channel: ch, Content: content, Timestamp: ts})
				}
			}
			_ = rows.Close()
			if sugs := corr.CorrelateSignals(signals, nil, userNow); len(sugs) > 0 {
				extras = append(extras, fmt.Sprintf("Sugestão rápida: %s", sugs[0].Title))
			}
		}
	}
	if len(extras) == 0 {
		return base
	}
	return base + " " + strings.Join(extras, " ")
}

// Start inicia o loop de background do worker de resumos.
func (w *ExecutiveSummaryWorker) Start() {
	if !w.loop.Start(func() {
		if count, err := w.CheckAndDispatchSummaries(time.Now()); err != nil {
			log.Printf("[ExecutiveSummaryWorker] Erro ao despachar resumos: %v", err)
		} else if count > 0 {
			log.Printf("📊 [ExecutiveSummaryWorker] %d resumo(s) executivo(s) despachado(s).", count)
		}
	}) {
		return
	}
	log.Printf("📊 [ExecutiveSummaryWorker] Monitor de resumos diários/semanais/mensais iniciado (intervalo: %v).", w.checkInterval)
}

// Stop finaliza graciosamente a execução do worker.
func (w *ExecutiveSummaryWorker) Stop() {
	if !w.loop.IsRunning() {
		return
	}
	w.loop.Stop()
	log.Println("📊 [ExecutiveSummaryWorker] Encerrado.")
}
