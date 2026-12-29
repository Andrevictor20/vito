package adkengine

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"google.golang.org/adk/v2/model"
	"google.golang.org/adk/v2/plugin"
	"google.golang.org/adk/v2/plugin/retryandreflect"
	"google.golang.org/adk/v2/session"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
)

func isCompactionError(err error) bool {
	if err == nil {
		return false
	}
	return strings.Contains(strings.ToLower(err.Error()), "context compaction failed")
}

func isNonFatalADKRunnerError(err error) bool {
	if err == nil {
		return false
	}
	lower := strings.ToLower(err.Error())
	return strings.Contains(lower, "max number of llm calls exceeded") ||
		strings.Contains(lower, "context compaction failed")
}

func buildStandardADKPlugins(guardrail *GuardrailPlugin) ([]*plugin.Plugin, error) {
	var plugins []*plugin.Plugin
	if guardrail != nil {
		p, err := guardrail.BuildADKPlugin()
		if err != nil {
			return nil, err
		}
		if p != nil {
			plugins = append(plugins, p)
		}
	}
	rr, err := retryandreflect.New(
		retryandreflect.WithMaxRetries(2),
		retryandreflect.WithTrackingScope(retryandreflect.Invocation),
	)
	if err != nil {
		return nil, err
	}
	plugins = append(plugins, rr)
	return plugins, nil
}

func (f *ADKLoopFacade) resolveOrCreateThread(ctx context.Context, userID, rawThreadID, channel string) string {
	threadID := strings.TrimSpace(rawThreadID)
	if f.cfg.ConvRepo != nil {
		if threadID == "" {
			if thread, err := f.cfg.ConvRepo.GetOrCreateThread(ctx, userID, channel, ""); err == nil && thread != nil {
				threadID = thread.ID
			}
		} else {
			_, _ = f.cfg.ConvRepo.GetOrCreateThread(ctx, userID, channel, threadID)
		}
	}
	if threadID == "" {
		threadID = uuid.New().String()
	}
	return threadID
}

func (f *ADKLoopFacade) resolveActiveBotID(ctx context.Context, userID, threadID string, req domain.UnifiedAssistantRequest) string {
	if trimmed := strings.TrimSpace(req.BotID); trimmed != "" {
		return trimmed
	}
	if req.ResetHistory || req.IsNewSession || f.sessionService == nil {
		return ""
	}
	getResp, err := f.sessionService.Get(ctx, &session.GetRequest{
		AppName:   adkAppName,
		UserID:    userID,
		SessionID: threadID,
	})
	if err == nil && getResp != nil && getResp.Session != nil {
		if val, sErr := getResp.Session.State().Get("active_bot_id"); sErr == nil {
			if botID, ok := val.(string); ok {
				return strings.TrimSpace(botID)
			}
		}
	}
	return ""
}

// ProactiveContextProvider carrega o contexto de notificações proativas recentes (MLY-18).
type ProactiveContextProvider interface {
	GetRecentProactiveContext(ctx context.Context, userID, threadID string, within time.Duration) string
}

func (f *ADKLoopFacade) buildVolatileTurnContext(
	ctx context.Context,
	req domain.UnifiedAssistantRequest,
	userID string,
	threadID string,
	activeBotID string,
	startTime time.Time,
	autonomyMode domain.AutonomyMode,
	autoFocusBlocks bool,
) string {
	volatileParts := []string{ai.BuildVolatileTurnContextHeader(startTime)}
	if autonomyMode == domain.AutonomyModeProactive {
		volatileParts = append(volatileParts, "### MODO DE AUTONOMIA: PROATIVO\nVocê está operando em modo PROATIVO. Ao lidar com agenda, tarefas, links de agendamento ou organização da rotina, aja com iniciativa e execute diretamente ações seguras usando suas ferramentas, propondo e aplicando ajustes objetivos para conflitos e relatando o que foi feito. Envios externos (WhatsApp, e-mail) e exclusões continuam exigindo confirmação explícita.")
	} else {
		volatileParts = append(volatileParts, "### MODO DE AUTONOMIA: ASSISTIDO\nVocê está operando em modo ASSISTIDO. Seja consultivo antes de alterar a agenda ou executar modificações de rotina: apresente claramente a ação proposta e aguarde confirmação explícita antes de gravar mudanças ou enviar mensagens.")
	}
	if autoFocusBlocks {
		volatileParts = append(volatileParts, "### BLOCOS DE FOCO AUTOMÁTICOS: ATIVADOS\nAo organizar ou revisar a agenda do usuário, proteja janelas contínuas de concentração profunda (60 a 90 minutos), evitando fragmentar intervalos livres e sugerindo ou reservando blocos de foco quando solicitado.")
	}
	if f.routineContext != nil && activeBotID != "" && userID != "" {
		if routineCtx, rErr := f.routineContext.BuildRoutineChatContext(ctx, userID, activeBotID); rErr == nil && strings.TrimSpace(routineCtx) != "" {
			volatileParts = append(volatileParts, strings.TrimSpace(routineCtx))
		}
	}
	if f.integrationsContext != nil && userID != "" {
		if intCtx := strings.TrimSpace(f.integrationsContext.BuildConnectedIntegrationsContext(ctx, userID)); intCtx != "" {
			volatileParts = append(volatileParts, intCtx)
		}
	}
	if f.memoryService != nil && userID != "" {
		if core := f.memoryService.GetCoreMemoryBlock(userID); core != "" {
			volatileParts = append(volatileParts, "### MEMÓRIA ESSENCIAL DO USUÁRIO\n"+core)
		}
	}
	if f.contextEnricher != nil && userID != "" {
		if lvl1 := f.contextEnricher.BuildLevel1Context(ctx, userID, req.Message, startTime); lvl1 != "" {
			volatileParts = append(volatileParts, lvl1)
		}
	}
	if f.sessionService != nil && threadID != "" {
		if summary := f.sessionService.GetRollingSummary(ctx, userID, threadID); summary != "" {
			volatileParts = append(volatileParts, "### RESUMO ROLANTE DA CONVERSA\n"+summary)
		}
	}
	if f.proactiveBridge != nil && userID != "" {
		if nudgeCtx := f.proactiveBridge.GetRecentProactiveContext(ctx, userID, threadID, 6*time.Hour); nudgeCtx != "" {
			volatileParts = append(volatileParts, nudgeCtx)
		}
	}
	if strings.TrimSpace(req.QuotedContext) != "" {
		volatileParts = append(volatileParts, "### CONTEXTO CITADO / TELA\n"+strings.TrimSpace(req.QuotedContext))
	}
	if req.UserLocation != nil && (req.UserLocation.Lat != 0 || req.UserLocation.Lng != 0) {
		coords := fmt.Sprintf("%.6f,%.6f", req.UserLocation.Lat, req.UserLocation.Lng)
		volatileParts = append(volatileParts, "### LOCALIZAÇÃO ATUAL DO USUÁRIO\nCoordenadas GPS atuais: "+coords+". Se o usuário perguntar sobre rotas saindo 'daqui', sem origem explícita, ou lugares próximos, use \""+coords+"\" como origin em maps_check_route / maps_leave_alert e responda com dados reais da ferramenta.")
	}
	if req.Channel == "whatsapp" && !req.WhatsAppPrivateScope {
		volatileParts = append(volatileParts, "### ESCOPO DE PRIVACIDADE WHATSAPP\nConversa visível para terceiros: NUNCA revele dados privados de outros chats, pendências pessoais ou informações confidenciais do dono.")
	}
	return strings.Join(volatileParts, "\n\n")
}

func (f *ADKLoopFacade) seedClientHistoryIfPresent(ctx context.Context, userID, threadID string, history []domain.ConversationHistoryItem, resetHistory bool) {
	if (len(history) == 0 && !resetHistory) || f.sessionService == nil {
		return
	}
	_, _ = f.sessionService.Get(ctx, &session.GetRequest{
		AppName:   adkAppName,
		UserID:    userID,
		SessionID: threadID,
	})
	startIdx := 0
	if len(history) > 8 {
		startIdx = len(history) - 8
	}
	seed := make([]struct{ Role, Content string }, 0, len(history)-startIdx)
	for _, h := range history[startIdx:] {
		seed = append(seed, struct{ Role, Content string }{Role: h.Role, Content: h.Content})
	}
	f.sessionService.SeedClientHistoryWithReset(adkAppName, userID, threadID, seed, resetHistory)
}

func (f *ADKLoopFacade) resolveInitialEffort(ctx context.Context, userID, threadID, botID, channel string) string {
	if f.cfg.ModelResolver == nil {
		return ""
	}
	resolved, err := f.cfg.ModelResolver.Resolve(ctx, service.ModelResolveRequest{
		UserID:   userID,
		ThreadID: threadID,
		BotID:    botID,
		Channel:  channel,
	})
	if err == nil && resolved != nil {
		return resolved.Effort
	}
	return ""
}

func (f *ADKLoopFacade) resolveUserPersonaAndAutonomy(req domain.UnifiedAssistantRequest, userID string) (string, ai.PersonaStyle, string, domain.AutonomyMode, bool) {
	userName := "você"
	personaStyle := ai.StyleBalanced
	autonomyLevel := ""
	autonomyMode := domain.AutonomyModeAssisted
	autoFocusBlocks := false

	if f.userRepo != nil && userID != "" {
		if u, err := f.userRepo.GetByID(userID); err == nil && u != nil && u.Name != "" {
			fields := strings.Fields(u.Name)
			if len(fields) > 0 {
				userName = fields[0]
			}
		}
	}

	isExplicitConfirm := service.IsExplicitSendConfirmationText(req.Message)
	if isExplicitConfirm {
		autonomyLevel = "confirmed"
	}

	needsSettings := req.StyleOverride == "" || !isExplicitConfirm
	var settings *domain.AISettings
	if needsSettings && f.aiSettingsRepo != nil && userID != "" {
		if s, err := f.aiSettingsRepo.GetSettings(userID); err == nil && s != nil {
			settings = s
		}
	}

	if req.StyleOverride != "" {
		personaStyle = ai.PersonaStyle(req.StyleOverride)
	} else if settings != nil && settings.PersonaStyle != "" {
		personaStyle = ai.PersonaStyle(settings.PersonaStyle)
	}

	if settings != nil {
		if settings.AutonomyMode == domain.AutonomyModeProactive {
			autonomyMode = domain.AutonomyModeProactive
		}
		autoFocusBlocks = settings.AutoFocusBlocks
	}

	if !isExplicitConfirm && autonomyMode == domain.AutonomyModeProactive {
		autonomyLevel = "autonomous_write"
	}

	return userName, personaStyle, autonomyLevel, autonomyMode, autoFocusBlocks
}

func (f *ADKLoopFacade) synthesizeFallbackAnswer(
	ctx context.Context,
	req domain.UnifiedAssistantRequest,
	threadID, staticPrompt, volatileContext string,
	executedTools []domain.ExecutedTool,
) string {
	var toolSummaries []string
	var turnUserSummaries []string
	if col, ok := ctx.Value(collectorContextKey{}).(*TurnCollector); ok && col != nil {
		col.Mu.Lock()
		toolSummaries = append(toolSummaries, col.ToolSummaries...)
		turnUserSummaries = append(turnUserSummaries, col.ToolUserSummaries...)
		col.Mu.Unlock()
	}
	if len(toolSummaries) == 0 && f.sessionService != nil {
		if sessResp, err := f.sessionService.Get(ctx, &session.GetRequest{
			AppName:   adkAppName,
			UserID:    req.UserID,
			SessionID: threadID,
		}); err == nil && sessResp != nil && sessResp.Session != nil {
			for ev := range sessResp.Session.Events().All() {
				if ev == nil || ev.Content == nil {
					continue
				}
				if ev.Content.Role == genai.RoleUser {
					// Reseta para coletar somente resultados de ferramentas após o último turno do usuário.
					hasText := false
					for _, p := range ev.Content.Parts {
						if p != nil && strings.TrimSpace(p.Text) != "" {
							hasText = true
							break
						}
					}
					if hasText {
						toolSummaries = nil
						turnUserSummaries = nil
					}
					continue
				}
				for _, p := range ev.Content.Parts {
					if p != nil && p.FunctionResponse != nil && p.FunctionResponse.Response != nil {
						if s, ok := p.FunctionResponse.Response["summary_for_llm"].(string); ok && strings.TrimSpace(s) != "" {
							toolSummaries = append(toolSummaries, strings.TrimSpace(s))
						}
						if su, ok := p.FunctionResponse.Response["summary_for_user"].(string); ok && strings.TrimSpace(su) != "" {
							turnUserSummaries = append(turnUserSummaries, strings.TrimSpace(su))
						}
					}
				}
			}
		}
	}

	if len(executedTools) > 0 && f.routedLLM != nil {
		sysPrompt := staticPrompt + "\n\n" + volatileContext + "\n\nDIRETRIZ MANDATÓRIA: Sintetize os dados factuais obtidos pelas ferramentas acima diretamente para o usuário em texto claro, objetivo e em português. NUNCA exponha JSON cru, cabeçalhos técnicos, tags internas de memória (ex.: [price_tracking], [app_features], [user_routine], [reminder_request]), UUIDs ou saída bruta de ferramentas."
		synthReq := &model.LLMRequest{
			Config: &genai.GenerateContentConfig{
				SystemInstruction: genai.NewContentFromText(sysPrompt, "system"),
			},
			Contents: []*genai.Content{
				genai.NewContentFromText(req.Message, genai.RoleUser),
				genai.NewContentFromText("Dados obtidos pelas ferramentas neste turno:\n"+strings.Join(toolSummaries, "\n\n"), genai.RoleUser),
			},
		}
		meta := &TurnExecutionMeta{
			UserID:   req.UserID,
			ThreadID: threadID,
			Channel:  req.Channel,
			BotID:    f.resolveActiveBotID(ctx, req.UserID, threadID, req),
		}
		synthCtx := WithTurnExecutionMeta(ctx, meta)
		var synthParts []string
		for resp, err := range f.routedLLM.GenerateContent(synthCtx, synthReq, false) {
			if err != nil || resp == nil || resp.Content == nil {
				continue
			}
			for _, p := range resp.Content.Parts {
				if p != nil && !p.Thought && strings.TrimSpace(p.Text) != "" {
					synthParts = append(synthParts, strings.TrimSpace(p.Text))
				}
			}
		}
		if len(synthParts) > 0 {
			return strings.Join(synthParts, "\n")
		}
	}

	if len(turnUserSummaries) > 0 {
		return domain.SanitizeUserFacingText(strings.Join(turnUserSummaries, "\n\n"))
	}
	if len(executedTools) > 0 {
		return "Consultei os dados solicitados, mas tive uma instabilidade para resumir o resultado agora. Pode tentar novamente?"
	}
	return "Não consegui obter uma resposta para essa solicitação no momento. Por favor, tente novamente."
}

// extractMessageCards extrai metadados de cards de WhatsApp e Gmail produzidos em ferramentas.
func extractMessageCards(cards []domain.ChatCard) (*domain.ChatWhatsAppMessage, *domain.ChatGmailMessage) {
	var waMsg *domain.ChatWhatsAppMessage
	var gmailMsg *domain.ChatGmailMessage
	now := time.Now().Format(time.RFC3339)
	for _, c := range cards {
		switch c.Type {
		case "whatsapp":
			var phone, photo string
			if c.Data != nil {
				if p, ok := c.Data["recipient_phone"].(string); ok {
					phone = strings.TrimSpace(p)
				}
				if u, ok := c.Data["recipient_photo"].(string); ok {
					photo = strings.TrimSpace(u)
				}
			}
			waMsg = &domain.ChatWhatsAppMessage{
				ID:             c.ID,
				RecipientName:  c.Title,
				RecipientPhone: phone,
				RecipientPhoto: photo,
				Message:        c.Subtitle,
				Status:         "sent",
				SentAt:         now,
			}
		case "gmail":
			gmailMsg = &domain.ChatGmailMessage{
				ID:             c.ID,
				RecipientEmail: c.Subtitle,
				Subject:        c.Title,
				Status:         "sent",
				SentAt:         now,
			}
		}
	}
	return waMsg, gmailMsg
}

// ToolsetBridge expõe o bridge compilado do facade para reuso sem duplicação no wiring.
func (f *ADKLoopFacade) ToolsetBridge() *ToolsetBridge {
	if f == nil {
		return nil
	}
	return f.bridge
}

// GuardrailPlugin expõe o plugin de guardrails compartilhado pelo facade.
func (f *ADKLoopFacade) GuardrailPlugin() *GuardrailPlugin {
	if f == nil {
		return nil
	}
	return f.guardrail
}
