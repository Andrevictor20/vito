package telegram

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// TelegramToolset expõe o bot do Telegram para o ADK e para os Bots proativos.
type TelegramToolset struct {
	svc *TelegramBotService
}

// NewTelegramToolset cria o DomainToolset + BotCapableToolset do Telegram.
func NewTelegramToolset(svc *TelegramBotService) *TelegramToolset {
	return &TelegramToolset{svc: svc}
}

func (t *TelegramToolset) Name() domain.ToolsetName {
	return domain.ToolsetTelegram
}

func (t *TelegramToolset) Description() string {
	return "Envia alertas, briefings ao proprietário e mensagens via Bot oficial do Telegram."
}

// IsWriteOperation aplica aprovação por parâmetro: envio para o dono é permitido; envio a terceiros exige ALWAYS ask.
func (t *TelegramToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	var params map[string]any
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}
	preview := map[string]any{
		"provider":  "telegram",
		"operation": operation,
	}
	if len(params) > 0 {
		preview["params"] = params
	}

	if operation == "send_owner_briefing" {
		return false, false, preview
	}

	target := strings.TrimSpace(fmt.Sprint(params["target_chat_id"]))
	owner := strings.TrimSpace(fmt.Sprint(params["owner_chat_id"]))
	if target == "" || target == "<nil>" || (owner != "" && owner != "<nil>" && target == owner) {
		return false, false, preview
	}

	preview["always_ask"] = true
	return true, true, preview
}

// BotActions declara as capacidades do Telegram disponíveis nos cards de Bots.
func (t *TelegramToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "telegram",
			ActionKey:   "tg:notify",
			Label:       "Notificar dono no Telegram",
			Description: "Envia alertas ou resumos diretamente para o owner_chat_id autorizado.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"send_owner_briefing"},
		},
		{
			AppKey:      "telegram",
			ActionKey:   "tg:send",
			Label:       "Enviar mensagem no Telegram",
			Description: "Envia mensagem para um chat_id específico (exige confirmação para terceiros).",
			IsWrite:     true,
			AlwaysAsk:   true,
			Operations:  []string{"send_message"},
		},
	}
}

// Execute executa a operação solicitada pelo agente/bot respeitando o isolamento do owner_chat_id.
func (t *TelegramToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
		return nil, fmt.Errorf("user_id obrigatório no telegram_bot")
	}
	if t.svc == nil {
		return nil, fmt.Errorf("serviço Telegram não inicializado")
	}

	var params struct {
		TargetChatID string `json:"target_chat_id"`
		Text         string `json:"text"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}
	text := strings.TrimSpace(params.Text)
	if text == "" {
		return nil, fmt.Errorf("parâmetro 'text' obrigatório")
	}

	cfg, err := t.svc.GetAccountConfig(ctx, execCtx.UserID)
	if err != nil {
		return nil, err
	}

	target := strings.TrimSpace(params.TargetChatID)
	if operation == "send_owner_briefing" || target == "" {
		target = cfg.OwnerChatID
	} else if target != cfg.OwnerChatID && execCtx.AutonomyLevel != "confirmed" {
		return nil, fmt.Errorf("envio para chat externo (%s) requer confirmação explícita do usuário", target)
	}

	if err := t.svc.SendMessageForUser(ctx, execCtx.UserID, target, text); err != nil {
		return nil, err
	}
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		SummaryForLLM: fmt.Sprintf("Mensagem enviada no Telegram para chat_id %s.", target),
		Data: map[string]any{
			"chat_id": target,
			"sent":    true,
		},
	}, nil
}
