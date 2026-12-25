package whatsapp

import (
	"context"
	"log"
	"regexp"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// reVitoTrigger detecta comandos ou menções explícitas ao Vito nas mensagens (@vito, /vito, !vito).
var reVitoTrigger = regexp.MustCompile(`(?i)(?:^|[\s([{\n\r])[@!/]vito\b[:,!-]?\s*`)

// buildAliasTriggerRegex compila a regex para detectar @alias, /alias ou !alias mantendo @vito como fallback.
func buildAliasTriggerRegex(customAlias string) *regexp.Regexp {
	normalized, err := domain.NormalizeWhatsAppTriggerAlias(customAlias)
	if err != nil || normalized == "" || normalized == "vito" {
		return reVitoTrigger
	}
	pattern := `(?i)(?:^|[\s([{\n\r])[@!/](?:` + regexp.QuoteMeta(normalized) + `|vito)\b[:,!-]?\s*`
	compiled, err := regexp.Compile(pattern)
	if err != nil {
		return reVitoTrigger
	}
	return compiled
}

// hasVitoCall verifica se a mensagem chama explicitamente o Vito (@vito, /vito, !vito).
func hasVitoCall(text string) (bool, string) {
	return hasVitoCallWithAlias(text, "vito")
}

// hasVitoCallWithAlias verifica se a mensagem chama explicitamente o alias personalizado ou @vito (fallback).
func hasVitoCallWithAlias(text, customAlias string) (bool, string) {
	trimmed := strings.TrimSpace(text)
	if trimmed == "" {
		return false, ""
	}
	re := buildAliasTriggerRegex(customAlias)
	if re.MatchString(trimmed) {
		clean := strings.TrimSpace(re.ReplaceAllString(trimmed, " "))
		return true, clean
	}
	return false, trimmed
}

// imageAnalysisPrompt é o pedido padrão quando a imagem chega sem legenda.
const imageAnalysisPrompt = "Analise esta imagem e me diga o que ela contém. Se for um documento, recibo, comprovante ou evento, extraia os dados (datas, valores, títulos) e sugira a ação correspondente."

// imageUnavailablePrompt é usado quando a mídia não pôde ser baixada: o Vito
// avisa em vez de inventar o conteúdo da imagem.
const imageUnavailablePrompt = "Não consegui baixar a imagem desta mensagem. Responda ao usuário, de forma breve, que não foi possível ler a imagem e sugira reenviá-la."

// processNormalizedInbound normaliza, deduplica, filtra replays antigos e executa o fluxo
// conversacional de uma mensagem dentro do worker assíncrono.
func (s *WhatsAppService) processNormalizedInbound(ctx context.Context, instanceName, upsertType string, msg *inboundMessage) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	startedAt := time.Now()

	if msg == nil {
		return nil
	}

	if msg.IsReaction || strings.EqualFold(msg.MessageType, "reactionMessage") || strings.TrimSpace(msg.Text) == "👀" {
		log.Printf("ℹ️ [WhatsAppInbound] reação descartada para acionamento conversacional (remoteJid=%s)", msg.RemoteJID)
		return nil
	}

	if msg.MessageID != "" {
		if !s.claimMessageID(msg.MessageID) {
			log.Printf("ℹ️ [WhatsAppInbound] MessageID %s duplicado ignorado", msg.MessageID)
			return nil
		}
	}

	if s.inboundCoord != nil {
		unlock := s.inboundCoord.lockChat(instanceName, msg.RemoteJID)
		defer unlock()
	}

	integration, err := s.repo.GetByInstanceName(ctx, instanceName)
	if err != nil || integration == nil {
		if connInteg, connErr := s.repo.FindConnectedInstance(ctx); connErr == nil && connInteg != nil {
			integration = connInteg
			if integration.InstanceName != "" {
				instanceName = integration.InstanceName
			}
		} else {
			log.Printf("⚠️ [WhatsAppInbound] integração não encontrada para instância %q: %v", instanceName, err)
			return nil
		}
	}

	s.learnOwnerAndLIDFromMessage(instanceName, integration, msg)

	// Blindagem pós-queda/reinício: mensagens já arquivadas no banco ou antigas/append
	// NÃO devem disparar Whisper, reação 👀 nem fila de IA.
	alreadyHandled, cachedMediaText := checkShadowInboxDuplicate(ctx, s.contextSvc, integration.UserID, msg, upsertType)
	if alreadyHandled {
		log.Printf("ℹ️ [WhatsAppInbound] MessageID %s já arquivado/tratado no shadow inbox; replay ignorado", msg.MessageID)
		return nil
	}
	if isStaleOrAppendReplay(upsertType, msg.Timestamp, s.maxInboundAge) {
		log.Printf("ℹ️ [WhatsAppInbound] replay antigo/append (%s, ts=%s) arquivado silenciosamente sem Whisper/IA",
			msg.MessageID, msg.Timestamp.Format(time.RFC3339))
		s.archiveStaleMessage(ctx, integration, instanceName, msg)
		return nil
	}

	rawText := strings.TrimSpace(msg.Text)
	if rawText == "" && msg.IsAudio {
		if strings.TrimSpace(cachedMediaText) != "" {
			rawText = strings.TrimSpace(cachedMediaText)
		} else if s.audioTranscriber != nil {
			rawText = s.transcribeAudio(ctx, instanceName, msg.MediaPayload)
		}
	}

	// Imagem sem legenda é uma mensagem válida: o Vito precisa "enxergar" o arquivo.
	if rawText == "" && !msg.IsImage {
		log.Printf("ℹ️ [WhatsAppInbound] mensagem sem texto nem imagem ignorada (msgType=%s, remoteJid=%s)", msg.MessageType, msg.RemoteJID)
		return nil
	}

	chatKind := s.classifyChat(ctx, instanceName, integration, msg.RemoteJID)
	if strings.HasSuffix(msg.RemoteJID, "@g.us") && s.groupMeta != nil {
		// Nomes dos grupos são buscados em background (1 chamada de avatar por grupo).
		s.groupMeta.EnsureLabels(ctx, instanceName)
	}

	// Diagnóstico de entrada: expõe o JID, o telefone da integração e o tipo de chat
	// classificado (essencial para auditar a classificação do chat "Você").
	// O `fromMe` é o que separa o DONO de um terceiro — é a base da blindagem
	// (só o dono dá comandos ao Vito).
	log.Printf("🧭 [WhatsAppContext] instance=%s jid=%s phone=%s kind=%s tipo=%s texto=%d citada=%v fromMe=%v participant=%s",
		instanceName, msg.RemoteJID, integration.Phone, chatKind, msg.MessageType, len(rawText), msg.QuotedText != "", msg.FromMe, msg.Participant)

	// Mensagem gerada pelo próprio Vito: arquiva (faz parte do contexto) e encerra (anti-loop).
	if IsVitoMessage(rawText) || s.isOutboundReply(rawText) {
		clean, _ := StripVitoSignature(rawText)
		s.archiveMessage(ctx, integration.UserID, instanceName, msg, chatKind, clean, "vito")
		return nil
	}

	calledVito, cleanText := hasVitoCallWithAlias(rawText, integration.TriggerAlias)
	repliedToVito := !calledVito && s.isReplyToVitoMessage(ctx, integration.UserID, msg)
	triggeredVito := calledVito || repliedToVito
	if repliedToVito {
		log.Printf("↩️ [WhatsAppInbound] ativação por resposta direta a mensagem do Vito (kind=%s jid=%s quotedID=%s)", chatKind, msg.RemoteJID, msg.QuotedID)
	}

	// Regra 1: Captura de tela / Imagem (msg.IsImage)
	// O Vito só responde a prints/fotos com marcação explícita (@vito, /vito, !vito)
	// ou em resposta direta (reply) a uma mensagem do próprio Vito.
	if msg.IsImage {
		if !triggeredVito {
			s.archiveMessage(ctx, integration.UserID, instanceName, msg, chatKind, rawText, "user")
			log.Printf("ℹ️ [WhatsAppInbound] imagem sem menção explícita arquivada silenciosamente (jid=%s)", msg.RemoteJID)
			return nil
		}
		rawText = cleanText
		if rawText == "" {
			rawText = imageAnalysisPrompt
		}
	}

	// Regra 2: Áudio (msg.IsAudio)
	// O áudio é transcrito e arquivado no shadow inbox. Porém, o Vito só responde
	// com marcação explícita (@vito, /vito, !vito) ou em resposta direta ao Vito.
	if msg.IsAudio {
		if !triggeredVito {
			s.archiveMessage(ctx, integration.UserID, instanceName, msg, chatKind, rawText, "user")
			log.Printf("ℹ️ [WhatsAppInbound] áudio sem menção explícita arquivado silenciosamente (jid=%s)", msg.RemoteJID)
			return nil
		}
		rawText = cleanText
		if rawText == "" {
			rawText = "olá"
		}
	}

	// Regra 3: Texto comum (não imagem, não áudio)
	// O Vito é ativado por marcação explícita (@vito, /vito, !vito, @alias) OU
	// quando o usuário responde diretamente (reply/citação) a uma mensagem do Vito.
	if !msg.IsImage && !msg.IsAudio {
		if !triggeredVito {
			s.archiveMessage(ctx, integration.UserID, instanceName, msg, chatKind, rawText, "user")
			log.Printf("ℹ️ [WhatsAppInbound] texto sem marcação explícita arquivado silenciosamente (kind=%s jid=%s)", chatKind, msg.RemoteJID)
			return nil
		}
		rawText = cleanText
		if rawText == "" {
			rawText = "olá"
		}
	}

	// Blindagem: só o DONO da instância dá comandos ao Vito. Uma mensagem de
	// terceiro é arquivada (o Vito continua enxergando a conversa) mas NÃO aciona
	// a IA — nem executa agenda/tarefa, nem responde pelo WhatsApp do dono.
	// O remetente é reconhecido como o dono se:
	//  1) CanActOnMessage devolver true (fromMe=true ou chat pessoal self/self_group)
	//  2) msg.Participant ou msg.RemoteJID corresponder ao número pareado/cadastrado
	ownerJID := ""
	ownerLID := ""
	if s.ownerCache != nil {
		ownerJID, _ = s.ownerCache.JID(instanceName)
		ownerLID = s.ownerCache.LID(instanceName)
	}
	isOwner := CanActOnMessage(chatKind, msg.FromMe) ||
		IsOwnerSender(msg.Participant, integration.Phone, ownerJID) ||
		IsOwnerSender(msg.RemoteJID, integration.Phone, ownerJID) ||
		(ownerLID != "" && (strings.EqualFold(msg.Participant, ownerLID) || strings.EqualFold(msg.RemoteJID, ownerLID)))

	if !isOwner {
		s.archiveMessage(ctx, integration.UserID, instanceName, msg, chatKind, rawText, "user")
		log.Printf("🛡️ [WhatsAppContext] comando de terceiro bloqueado (kind=%s jid=%s participant=%s fromMe=%v)", chatKind, msg.RemoteJID, msg.Participant, msg.FromMe)
		// Em grupo, um terceiro (fromMe=false) que chama @vito não recebe a
		// recusa educada: como cada participante tem o seu próprio Vito
		// instalado, isso evitaria duplicar a resposta e poluir o chat.
		// O Vito continua arquivando a mensagem e enxergando a conversa.
		isGroup := strings.HasSuffix(msg.RemoteJID, "@g.us")
		if calledVito && !isGroup {
			s.replyOnlyOwnerCanCommand(ctx, instanceName, msg, chatKind)
		}
		return nil
	}

	s.archiveMessage(ctx, integration.UserID, instanceName, msg, chatKind, rawText, "user")
	var threadID string
	if s.agentLoop != nil {
		if s.convBridge != nil {
			if thread, tErr := s.convBridge.GetOrCreateThread(ctx, integration.UserID, msg.RemoteJID); tErr == nil && thread != nil {
				threadID = thread.ID
			}
		}
	} else {
		threadID = s.recordBridgeIncoming(ctx, integration.UserID, msg.RemoteJID, rawText)
	}

	if s.agentLoop == nil {
		return nil
	}

	// Feedback visual imediato em paralelo: não bloqueia a chamada de IA aguardando
	// rede/FindContacts da reação 👀. Em testes com AsyncRunner síncrono, roda inline.
	if msg.MessageID != "" && msg.RemoteJID != "" {
		sendReaction := func() {
			reactCtx, reactCancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer reactCancel()
			reactTarget := s.resolveTargetJIDForMessage(reactCtx, instanceName, msg, chatKind, ownerJID, integration.Phone)
			var reactErr error
			if senderAware, ok := s.client.(domain.SenderAwareReactionTransport); ok {
				reactErr = senderAware.SendReactionWithSender(reactCtx, instanceName, reactTarget, msg.Participant, msg.MessageID, "👀", msg.FromMe)
			} else {
				reactErr = s.client.SendReaction(reactCtx, instanceName, reactTarget, msg.MessageID, "👀", msg.FromMe)
			}
			if reactErr != nil {
				log.Printf("⚠️ [WhatsAppService] falha ao enviar reação 👀 para %s: %v", reactTarget, reactErr)
			}
		}
		if s.runAsync != nil {
			s.runAsync(sendReaction)
		} else {
			go sendReaction()
		}
	}

	// O diretório de contatos e as pendências só podem entrar no prompt quando a
	// resposta fica visível apenas para o usuário (chat "Você" ou grupo só dele).
	// Em conversa com terceiro, isso revelaria "a Ana te espera" para o João.
	privateScope := chatKind == domain.WhatsAppChatKindSelf || chatKind == domain.WhatsAppChatKindSelfGroup

	pending := &pendingMessage{
		ctx:          ctx,
		integration:  integration,
		instanceName: instanceName,
		msg:          msg,
		chatKind:     chatKind,
		text:         rawText,
		privateScope: privateScope,
		mediaPayload: msg.MediaPayload,
		threadID:     threadID,
		startedAt:    startedAt,
	}
	return s.processPendingMessage(pending)
}
