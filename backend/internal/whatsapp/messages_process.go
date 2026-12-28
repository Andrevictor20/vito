package whatsapp

import (
	"context"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/textformat"
)

// pendingMessage carrega o que o processamento em background precisa.
type pendingMessage struct {
	ctx          context.Context
	integration  *domain.WhatsAppIntegration
	instanceName string
	msg          *inboundMessage
	chatKind     string
	text         string
	privateScope bool
	mediaPayload interface{}
	threadID     string
	startedAt    time.Time
}

// processPendingMessage monta o contexto, chama o assistente e responde.
func (s *WhatsAppService) processPendingMessage(pending *pendingMessage) error {
	ctx := pending.ctx
	integration := pending.integration
	instanceName := pending.instanceName
	msg := pending.msg
	rawText := pending.text
	chatKind := pending.chatKind
	privateScope := pending.privateScope

	// A imagem é baixada AQUI (depois das regras de gatilho): em grupo ou
	// conversa de terceiro sem menção, a mídia nem chega a ser baixada.
	var imageB64, imageMime string
	imageFailed := false
	if msg.IsImage {
		imageB64, imageMime = s.downloadImage(ctx, instanceName, pending.mediaPayload, msg.ImageMime)
		if imageB64 == "" {
			imageFailed = true
			log.Printf("⚠️ [WhatsAppService] não foi possível obter a imagem da mensagem %s", msg.MessageID)
		} else {
			log.Printf("🖼️ [WhatsAppContext] imagem recebida: mime=%s base64=%d bytes", imageMime, len(imageB64))
		}
	}
	switch {
	case imageFailed:
		// Sem a imagem, o Vito não pode descrever nada — melhor uma resposta
		// honesta do que uma descrição inventada.
		rawText = imageUnavailablePrompt
	case strings.TrimSpace(rawText) == "":
		rawText = imageAnalysisPrompt
	}

	// Enriquecimento SOB DEMANDA: a mídia da mensagem atual (ou da citada) que
	// ainda não foi lida é analisada agora, para o Vito responder com base no
	// que ela realmente diz.
	s.enrichOnDemand(ctx, integration.UserID, msg)
	quoted, window := s.buildContext(ctx, integration.UserID, msg, chatKind, rawText)

	// Métricas do contexto (SPEC §10.2 P7): permitem auditar no Pi o que o Vito
	// enxergou. O conteúdo (truncado) é essential para diagnosticar "não sei".
	log.Printf("🧠 [WhatsAppContext] kind=%s janela=%d cross_chat=%v citada=%v chats=%s msg_id=%s",
		chatKind, len(window), AllowsCrossChat(chatKind), quoted != "", describeWindowChats(window), msg.MessageID)
	if s.contextDebugLog {
		log.Printf("🧠 [WhatsAppContext] conteúdo da janela: %s", describeWindowContent(window))
	}

	ownerJID := ""
	if s.ownerCache != nil {
		ownerJID, _ = s.ownerCache.JID(instanceName)
	}

	var replyText, modelUsed string
	var err error

	var aiDuration time.Duration
	if s.agentLoop != nil {
		var quotedParts []string
		if strings.TrimSpace(quoted) != "" {
			quotedParts = append(quotedParts, "Mensagem citada: "+strings.TrimSpace(quoted))
		}
		if len(window) > 0 {
			var winLines []string
			for _, w := range window {
				winLines = append(winLines, fmt.Sprintf("[%s] %s: %s", w.Chat, w.Sender, w.Text))
			}
			quotedParts = append(quotedParts, "Janela recente do WhatsApp:\n"+strings.Join(winLines, "\n"))
		}
		aiStart := time.Now()
		adkResp, adkErr := s.agentLoop.Run(ctx, domain.UnifiedAssistantRequest{
			UserID:               integration.UserID,
			ThreadID:             pending.threadID,
			Channel:              "whatsapp",
			EffortOverride:       domain.EffortAuto,
			Message:              rawText,
			QuotedContext:        strings.Join(quotedParts, "\n\n"),
			WhatsAppPrivateScope: privateScope,
			ImageB64:             imageB64,
			ImageMime:            imageMime,
		})
		aiDuration = time.Since(aiStart)
		err = adkErr
		if adkResp != nil {
			replyText = adkResp.Reply
			if replyText == "" {
				replyText = adkResp.Text
			}
			if replyText == "" {
				replyText = adkResp.Message
			}
			modelUsed = adkResp.Telemetry.ProviderUsed
		}
	}
	if err != nil {
		log.Printf("⚠️ [WhatsAppService] Erro ao processar mensagem do WhatsApp: %v", err)
		assinatura := VitoSignature(ctx, s.contextSvc, integration.UserID, msg.RemoteJID, msg.PushName)
		fallbackReply := fmt.Sprintf("%s\n\nEstou com uma instabilidade temporária nos meus provedores de IA agora. Pode tentar novamente em alguns instantes?", assinatura)
		targetJID := s.resolveTargetJIDForMessage(ctx, instanceName, msg, chatKind, ownerJID, integration.Phone)
		canonicalOwnerJID := ResolveReplyJID(msg.RemoteJID, msg.RemoteJIDAlt, domain.WhatsAppChatKindSelf, ownerJID, integration.Phone)
		s.markOutboundReply(fallbackReply)
		if sendErr := s.sendWhatsAppReplyWithFallback(ctx, instanceName, targetJID, canonicalOwnerJID, chatKind, fallbackReply, msg); sendErr != nil {
			log.Printf("❌ [WhatsAppService] falha ao enviar fallback de erro para %s: %v", targetJID, sendErr)
		}
		return nil
	}

	if replyText == "" {
		return nil
	}

	if modelUsed == "" {
		modelUsed = "vito-assistant"
	}

	assinatura := VitoSignature(ctx, s.contextSvc, integration.UserID, msg.RemoteJID, msg.PushName)
	formattedReply := fmt.Sprintf("%s\n\n%s", assinatura, textformat.FormatWhatsApp(replyText))
	targetJID := s.resolveTargetJIDForMessage(ctx, instanceName, msg, chatKind, ownerJID, integration.Phone)
	canonicalOwnerJID := ResolveReplyJID(msg.RemoteJID, msg.RemoteJIDAlt, domain.WhatsAppChatKindSelf, ownerJID, integration.Phone)
	s.markOutboundReply(formattedReply)

	sendErr := s.sendWhatsAppReplyWithFallback(ctx, instanceName, targetJID, canonicalOwnerJID, chatKind, formattedReply, msg)
	if sendErr != nil {
		log.Printf("❌ [WhatsAppService] falha definitiva ao enviar resposta para %s: %v", targetJID, sendErr)
		return nil
	}

	log.Printf("📤 [WhatsAppService] resposta enviada para %s (%d bytes, total_ms=%d, ai_ms=%d)",
		targetJID, len(formattedReply), time.Since(pending.startedAt).Milliseconds(), aiDuration.Milliseconds())
	if s.agentLoop == nil {
		s.recordBridgeOutgoing(ctx, integration.UserID, pending.threadID, msg.RemoteJID, replyText, modelUsed)
	}
	s.notifyWhatsAppReplyIfAllowed(ctx, integration.UserID, chatKind, msg, replyText)

	return nil
}

// classifyChat classifica a conversa e agenda a atualização do cache de participantes.
//
// A referência para reconhecer o chat "Você" é o **JID do owner** da instância
// (o número realmente pareado), e não o telefone cadastrado na conta Vito — que
// pode ser outro número. Sem o owner, o fallback é o telefone cadastrado.
func (s *WhatsAppService) classifyChat(ctx context.Context, instanceName string, integration *domain.WhatsAppIntegration, remoteJID string) string {
	participants, fresh := 0, false
	if strings.HasSuffix(remoteJID, "@g.us") && s.groupMeta != nil {
		participants, fresh = s.groupMeta.ParticipantsCount(remoteJID)
		if !fresh {
			if fetchedCount, ok := s.groupMeta.FetchParticipants(ctx, instanceName, remoteJID); ok {
				participants, fresh = fetchedCount, true
			} else {
				s.groupMeta.EnsureParticipants(ctx, instanceName, remoteJID)
			}
		}
	}

	ownerLID := ""
	selfReference := integration.Phone
	if s.ownerCache != nil {
		ownerLID = s.ownerCache.LID(instanceName)
		if ownerLID != "" && strings.EqualFold(strings.TrimSpace(remoteJID), ownerLID) {
			return domain.WhatsAppChatKindSelf
		}
		ownerJID, ownerFresh := s.ownerCache.JID(instanceName)
		if ownerJID == "" {
			fetchCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
			if fetched, err := s.ownerCache.Fetch(fetchCtx, instanceName); err == nil && fetched != "" {
				ownerJID = fetched
				ownerFresh = true
			}
			cancel()
		}
		if ownerJID != "" {
			selfReference = ownerJID
		}
		if !ownerFresh {
			s.ownerCache.Ensure(ctx, instanceName)
		}
	}
	return ClassifyChat(remoteJID, selfReference, participants, fresh, ownerLID)
}
