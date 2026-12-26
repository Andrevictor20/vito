package tasks

import (
	"context"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/timeutil"
	"github.com/andrevmp/vito/backend/internal/platform/worker"
	"github.com/andrevmp/vito/backend/internal/service"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// TodoReminderWorker monitora tarefas pendentes com prazo iminente e despacha notificações push.
type TodoReminderWorker struct {
	todoRepo        domain.TodoRepository
	notifSvc        *service.NotificationService
	attentionBudget *service.AttentionBudgetService
	windowAhead     time.Duration
	checkInterval   time.Duration
	loop            *worker.PeriodicLoop
	mu              sync.Mutex
}

// SetAttentionBudget injeta o controlador de orçamento de atenção no worker de tarefas.
func (w *TodoReminderWorker) SetAttentionBudget(ab *service.AttentionBudgetService) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.attentionBudget = ab
}

func (w *TodoReminderWorker) getAttentionBudget() *service.AttentionBudgetService {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.attentionBudget
}

// NewTodoReminderWorker instancia o worker de lembretes para tarefas.
func NewTodoReminderWorker(
	todoRepo domain.TodoRepository,
	notifSvc *service.NotificationService,
	windowAhead time.Duration,
	checkInterval ...time.Duration,
) *TodoReminderWorker {
	interval := 1 * time.Minute
	if len(checkInterval) > 0 && checkInterval[0] > 0 {
		interval = checkInterval[0]
	}
	if windowAhead <= 0 {
		windowAhead = 15 * time.Minute
	}
	return &TodoReminderWorker{
		todoRepo:      todoRepo,
		notifSvc:      notifSvc,
		windowAhead:   windowAhead,
		checkInterval: interval,
		loop:          worker.NewPeriodicLoop(interval, true),
	}
}

// CheckAndDispatchReminders busca tarefas elegíveis (antecedência e prazo imediato) e envia push.
func (w *TodoReminderWorker) CheckAndDispatchReminders(now time.Time) (int, error) {
	fromAdv := now.UTC()
	toAdv := now.Add(w.windowAhead).UTC()

	dispatchedCount := 0

	// 1. Lembretes de Antecedência para Tarefas ("Prazo às HH:MM")
	advTodos, err := w.todoRepo.ListUpcomingUnreminded(fromAdv, toAdv)
	if err != nil {
		log.Printf("[TodoReminderWorker] Erro ao listar tarefas para lembrete prévio: %v", err)
	} else {
		for _, todo := range advTodos {
			// Se a tarefa vence em menos de 2 minutos, pula antecedência para evitar notificação dupla
			if todo.DueDate != nil && todo.DueDate.Before(now.Add(2*time.Minute)) {
				continue
			}

			// Lembretes de hábito / intervalo curto só disparam na janela ativa diurna (08h às 22h BRT).
			if isHabitOutsideActiveHours(todo.Title, todo.RemindRepeat, now) {
				continue
			}

			emoji := service.GetNotificationContextEmoji(todo.Title, "todo")
			title := todo.Title
			if emoji != "" {
				title = fmt.Sprintf("%s %s", emoji, todo.Title)
			} else {
				title = fmt.Sprintf("✓ %s", todo.Title)
			}

			timeStr := ""
			if todo.DueDate != nil {
				timeStr = todo.DueDate.In(timeutil.SaoPauloLocation()).Format("15:04")
			}
			body := "Prazo se aproximando"
			if timeStr != "" {
				body = fmt.Sprintf("Prazo às %s", timeStr)
			}

			priority := "default"
			if todo.Priority == "high" {
				priority = "urgent"
			}

			data := map[string]interface{}{
				"todoId":    todo.ID,
				"type":      "todo_reminder",
				"title":     todo.Title,
				"priority":  priority,
				"channelId": "vito_todos",
			}

			cand := service.AttentionCandidate{
				UserID:       todo.UserID,
				SourceWorker: "todo_reminder_worker",
				Category:     "tarefas",
				Urgency:      "normal",
				DedupKey:     "todo_adv:" + todo.ID,
				Title:        title,
				Body:         body,
				Now:          now,
			}
			allowed, dec := w.getAttentionBudget().ShouldDeliver(context.Background(), cand)
			if dec != nil && dec.Status == service.AttentionStatusDeferred {
				continue
			}
			if allowed && w.notifSvc != nil {
				sent, pushErr := w.notifSvc.SendPushToUser(todo.UserID, title, body, priority, data)
				if pushErr != nil {
					log.Printf("[TodoReminderWorker] Erro ao enviar push para tarefa %s (user %s): %v", todo.ID, todo.UserID, pushErr)
				} else if sent > 0 {
					dispatchedCount++
				}
			}

			if markErr := w.todoRepo.MarkReminderSent(todo.ID, now); markErr != nil {
				log.Printf("[TodoReminderWorker] Erro ao marcar reminder_sent para tarefa %s: %v", todo.ID, markErr)
			}
		}
	}

	// 2. Alertas no Prazo Exato ("Prazo da tarefa atingido!")
	fromStart := now.Add(-2 * time.Minute).UTC()
	toStart := now.Add(1 * time.Minute).UTC()

	dueTodos, err := w.todoRepo.ListDueNowUnreminded(fromStart, toStart)
	if err != nil {
		log.Printf("[TodoReminderWorker] Erro ao listar tarefas com prazo atingido: %v", err)
	} else {
		for _, todo := range dueTodos {
			title := fmt.Sprintf("⏰ Prazo da Tarefa: %s", todo.Title)
			body := "O horário estipulado para esta tarefa chegou."

			data := map[string]interface{}{
				"todoId":    todo.ID,
				"type":      "todo_due",
				"title":     todo.Title,
				"priority":  "urgent",
				"channelId": "vito_todos",
			}

			cand := service.AttentionCandidate{
				UserID:       todo.UserID,
				SourceWorker: "todo_reminder_worker",
				Category:     "tarefas",
				Urgency:      "high",
				DedupKey:     "todo_due:" + todo.ID,
				Title:        title,
				Body:         body,
				Now:          now,
			}
			allowed, dec := w.getAttentionBudget().ShouldDeliver(context.Background(), cand)
			if dec != nil && dec.Status == service.AttentionStatusDeferred {
				continue
			}
			if allowed && w.notifSvc != nil {
				sent, pushErr := w.notifSvc.SendPushToUser(todo.UserID, title, body, "urgent", data)
				if pushErr != nil {
					log.Printf("[TodoReminderWorker] Erro ao enviar push de prazo para tarefa %s (user %s): %v", todo.ID, todo.UserID, pushErr)
				} else if sent > 0 {
					dispatchedCount++
				}
			}

			if markErr := w.todoRepo.MarkDueReminderSent(todo.ID, now); markErr != nil {
				log.Printf("[TodoReminderWorker] Erro ao marcar start_reminder_sent para tarefa %s: %v", todo.ID, markErr)
			}
		}
	}

	return dispatchedCount, nil
}

// Start inicia a rotina em background.
func (w *TodoReminderWorker) Start() {
	if !w.loop.Start(func() {
		if count, err := w.CheckAndDispatchReminders(time.Now()); err != nil {
			log.Printf("[TodoReminderWorker] Erro ao processar lembretes: %v", err)
		} else if count > 0 {
			log.Printf("✓ [TodoReminderWorker] %d lembrete(s) de tarefa despachado(s).", count)
		}
	}) {
		return
	}
	log.Printf("✓ [TodoReminderWorker] Monitoramento de tarefas iniciado (intervalo: %v, janela: %v).", w.checkInterval, w.windowAhead)
}

func isHabitOutsideActiveHours(title, remindRepeat string, now time.Time) bool {
	tl := strings.ToLower(strings.TrimSpace(title))
	rep := strings.ToLower(strings.TrimSpace(remindRepeat))
	isHabit := rep == "every_15m" || rep == "15m" || rep == "every_30m" || rep == "30m" ||
		rep == "hourly" || rep == "every_1h" || rep == "1h" ||
		strings.Contains(tl, "água") || strings.Contains(tl, "agua") ||
		strings.Contains(tl, "alongar") || strings.Contains(tl, "postura")
	if !isHabit {
		return false
	}
	hour := now.In(timeutil.SaoPauloLocation()).Hour()
	return hour < 8 || hour >= 22
}

// Stop finaliza graciosamente a execução do worker.
func (w *TodoReminderWorker) Stop() {
	if !w.loop.IsRunning() {
		return
	}
	w.loop.Stop()
	log.Println("✓ [TodoReminderWorker] Encerrado.")
}
