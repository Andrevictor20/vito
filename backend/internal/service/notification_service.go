package service

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
)

var (
	ErrTokenEmpty = errors.New("token não pode ser vazio")
)

// PushMessage define o payload enviado para o serviço Expo Push API.
type PushMessage struct {
	To         string                 `json:"to"`
	Title      string                 `json:"title"`
	Subtitle   string                 `json:"subtitle,omitempty"`
	Body       string                 `json:"body"`
	Data       map[string]interface{} `json:"data,omitempty"`
	Sound      string                 `json:"sound,omitempty"`
	ChannelID  string                 `json:"channelId,omitempty"`
	CategoryID string                 `json:"categoryId,omitempty"`
	Priority   string                 `json:"priority,omitempty"` // "default" | "normal" | "high"
}

// NotificationService gerencia registro de tokens e despacho de notificações.
type NotificationService struct {
	tokenRepo  domain.DeviceTokenRepository
	httpClient *http.Client
	expoAPIURL string
}

// NewNotificationService inicializa o serviço de notificações.
func NewNotificationService(tokenRepo domain.DeviceTokenRepository, httpClient ...*http.Client) *NotificationService {
	client := &http.Client{Timeout: 10 * time.Second}
	if len(httpClient) > 0 && httpClient[0] != nil {
		client = httpClient[0]
	}
	return &NotificationService{
		tokenRepo:  tokenRepo,
		httpClient: client,
		expoAPIURL: "https://exp.host/--/api/v2/push/send",
	}
}

// SetExpoAPIURL permite configurar a URL da API (útil para testes unitários com httptest).
func (s *NotificationService) SetExpoAPIURL(url string) {
	s.expoAPIURL = url
}

// RegisterDeviceToken salva ou atualiza o token de push do usuário.
func (s *NotificationService) RegisterDeviceToken(userID, token, platform string) (*domain.DeviceToken, error) {
	trimmedToken := strings.TrimSpace(token)
	if trimmedToken == "" {
		return nil, ErrTokenEmpty
	}

	if platform == "" {
		platform = "expo"
	}

	dt := &domain.DeviceToken{
		ID:        uuid.New().String(),
		UserID:    userID,
		Token:     trimmedToken,
		Platform:  platform,
		CreatedAt: time.Now().UTC(),
		UpdatedAt: time.Now().UTC(),
	}

	if err := s.tokenRepo.Save(dt); err != nil {
		return nil, fmt.Errorf("falha ao persistir token de dispositivo: %w", err)
	}

	return dt, nil
}

// GetUserTokens retorna os tokens associados ao usuário.
func (s *NotificationService) GetUserTokens(userID string) ([]domain.DeviceToken, error) {
	return s.tokenRepo.FindByUserID(userID)
}

// UnregisterDeviceToken remove o token de push do usuário no logout ou desativação.
func (s *NotificationService) UnregisterDeviceToken(userID, token string) error {
	trimmedToken := strings.TrimSpace(token)
	if trimmedToken == "" {
		return ErrTokenEmpty
	}
	return s.tokenRepo.Delete(userID, trimmedToken)
}

func sanitizeNotificationTitle(raw string) string {
	s := strings.TrimSpace(raw)
	for strings.HasPrefix(strings.ToUpper(s), "[TESTE]") {
		s = strings.TrimSpace(s[len("[TESTE]"):])
	}
	for _, prefix := range []string{"⚡", "⏰", "📌", "✓"} {
		s = strings.TrimSpace(strings.TrimPrefix(s, prefix))
	}
	if s == "" {
		return strings.TrimSpace(raw)
	}
	return s
}

// SendPushToUser despacha uma notificação push para todos os dispositivos registrados do usuário.
func (s *NotificationService) SendPushToUser(userID, title, body, priority string, data map[string]interface{}) (int, error) {
	tokens, err := s.tokenRepo.FindByUserID(userID)
	if err != nil {
		return 0, fmt.Errorf("falha ao buscar tokens do usuário: %w", err)
	}

	if len(tokens) == 0 {
		log.Printf("[NotificationService] Push não despachado: usuário %s não possui tokens registrados (título: %q)", userID, title)
		return 0, nil
	}

	channelID := "vito_default"
	subtitle := "Vito"
	categoryID := ""
	expoPriority := "high"
	sound := "default"

	// Permite override explícito via data["channelId"]
	if ch, ok := data["channelId"].(string); ok && ch != "" {
		channelID = ch
	} else if dataType, ok := data["type"].(string); ok {
		switch dataType {
		case "event_reminder", "event_advance", "event_start":
			channelID = "vito_events"
		case "todo_reminder", "todo_due", "pending_nudge", "pending_reminder":
			channelID = "vito_todos"
		case "bot_run", "bot_alert", "bot_approval", "bot_report":
			channelID = "vito_bots"
		case "trigger_report", "RADAR_TRIGGERED":
			channelID = "vito_bots"
		case "finance_alert", "finance_sync", "bill_due", "budget_alert":
			channelID = "vito_finance"
		case "booking_appointment", "meeting_vote", "meeting_confirmed":
			channelID = "vito_booking"
		case "executive_summary", "daily_summary", "weekly_summary", "monthly_summary":
			channelID = "vito_summaries"
		}
	}

	switch priority {
	case "urgent":
		channelID = "vito_urgent"
		expoPriority = "high"
	case "silent":
		channelID = "vito_silent"
		sound = ""
		expoPriority = "normal"
	}

	switch channelID {
	case "vito_events":
		subtitle = "Agenda"
		categoryID = "vito_event"
	case "vito_todos":
		subtitle = "Tarefas"
		categoryID = "vito_todo"
	case "vito_bots", "vito_radar":
		subtitle = "Rotinas"
		categoryID = "vito_bot"
	case "vito_finance":
		subtitle = "Finanças"
		categoryID = "vito_finance"
	case "vito_booking":
		subtitle = "Agendamentos"
	case "vito_summaries":
		subtitle = "Resumo"
	case "vito_urgent":
		subtitle = "Agora"
	case "vito_silent":
		subtitle = "Silencioso"
	}
	if customSub, ok := data["subtitle"].(string); ok && strings.TrimSpace(customSub) != "" {
		subtitle = strings.TrimSpace(customSub)
	}

	cleanTitle := sanitizeNotificationTitle(title)
	var messages []PushMessage
	seenTokens := make(map[string]struct{}, len(tokens))
	for _, t := range tokens {
		tok := strings.TrimSpace(t.Token)
		if tok == "" {
			continue
		}
		if _, dup := seenTokens[tok]; dup {
			continue
		}
		seenTokens[tok] = struct{}{}
		messages = append(messages, PushMessage{
			To:         tok,
			Title:      cleanTitle,
			Subtitle:   subtitle,
			Body:       body,
			Data:       data,
			Sound:      sound,
			ChannelID:  channelID,
			CategoryID: categoryID,
			Priority:   expoPriority,
		})
	}

	log.Printf("[NotificationService] Despachando push para user=%s (%d dispositivo(s), canal=%s, prioridade=%s): %q", userID, len(messages), channelID, expoPriority, title)

	payloadBytes, err := json.Marshal(messages)
	if err != nil {
		return 0, fmt.Errorf("falha ao serializar mensagens push: %w", err)
	}

	req, err := http.NewRequest(http.MethodPost, s.expoAPIURL, bytes.NewReader(payloadBytes))
	if err != nil {
		return 0, fmt.Errorf("falha ao criar requisição push: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return 0, fmt.Errorf("falha na conexão com Expo Push API: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return 0, fmt.Errorf("expo push API retornou status de erro: %d", resp.StatusCode)
	}

	// Inspeciona resposta individual de cada ticket da Expo para auto-cura e telemetria
	type expoTicketResponse struct {
		Data []struct {
			Status  string                 `json:"status"`
			ID      string                 `json:"id,omitempty"`
			Message string                 `json:"message,omitempty"`
			Details map[string]interface{} `json:"details,omitempty"`
		} `json:"data"`
	}

	var expoResp expoTicketResponse
	if err := json.NewDecoder(resp.Body).Decode(&expoResp); err == nil {
		for i, ticket := range expoResp.Data {
			if ticket.Status == "error" && i < len(tokens) {
				tokenVal := tokens[i].Token
				errDetail := ""
				if ticket.Details != nil {
					if d, ok := ticket.Details["error"].(string); ok {
						errDetail = d
					}
				}
				log.Printf("[NotificationService] Ticket de erro no push para user=%s token=%s: %s (detalhe=%s)", userID, tokenVal, ticket.Message, errDetail)
				if errDetail == "DeviceNotRegistered" {
					_ = s.tokenRepo.Delete(userID, tokenVal)
					log.Printf("[NotificationService] Token inválido/desregistrado removido automaticamente para user=%s: %s", userID, tokenVal)
				}
			}
		}
	}

	return len(messages), nil
}
