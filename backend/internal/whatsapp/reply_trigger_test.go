package whatsapp_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func buildQuotedPayload(jid, msgID, text, quotedID, quotedText string, fromMe bool) []byte {
	ci := map[string]interface{}{
		"stanzaId": quotedID,
	}
	if quotedText != "" {
		ci["quotedMessage"] = map[string]interface{}{
			"conversation": quotedText,
		}
	}
	payload := map[string]interface{}{
		"event":    "messages.upsert",
		"instance": "vito_ctx_user",
		"data": map[string]interface{}{
			"key": map[string]interface{}{
				"remoteJid": jid,
				"fromMe":    fromMe,
				"id":        msgID,
			},
			"messageType": "extendedTextMessage",
			"message": map[string]interface{}{
				"extendedTextMessage": map[string]interface{}{
					"text":        text,
					"contextInfo": ci,
				},
			},
		},
	}
	b, _ := json.Marshal(payload)
	return b
}

func TestWhatsApp_ReplyToVito_ActivatesWithoutMention(t *testing.T) {
	fx := setupContextualWhatsApp(t)
	ctx := context.Background()

	// 1. Reply direto a mensagem do Vito via assinatura no quotedMessage (sem @vito/@v)
	// Reproduz exatamente o cenário da imagem no chat "Você".
	payload := buildQuotedPayload(
		selfJID(),
		"msg-reply-sig-1",
		"deveria responder mensagem encadeada",
		"msg-vito-orig-1",
		"💼 Vito:\n\nOlá, André! Tudo bem? Como posso te ajudar agora?",
		true,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payload); err != nil {
		t.Fatalf("HandleWebhook falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 1 {
		t.Fatalf("esperava 1 resposta ao citar mensagem do Vito, obteve %d", len(fx.client.sentMessages))
	}
	if got := fx.gateway.lastInput().Text; got != "deveria responder mensagem encadeada" {
		t.Errorf("mensagem enviada à IA: obteve %q, esperava %q", got, "deveria responder mensagem encadeada")
	}
	if len(fx.client.sentReactions) != 1 || fx.client.sentReactions[0].Reaction != "👀" {
		t.Errorf("esperava reação 👀 na resposta encadeada ao Vito")
	}

	// 2. Reply identificado apenas pelo stanzaId no shadow inbox (kind="vito", sem assinatura no quotedMessage)
	fx.client.sentMessages = nil
	fx.client.sentReactions = nil
	if err := fx.contextSvc.Archive(ctx, &domain.WhatsAppConversationMessage{
		ID:               "msg-vito-archived-2",
		UserID:           "user-ctx-1",
		InstanceName:     "vito_ctx_user",
		ChatJID:          selfJID(),
		ChatKind:         domain.WhatsAppChatKindSelf,
		ChatLabel:        "Você",
		SenderJID:        selfJID(),
		FromMe:           true,
		Kind:             "vito",
		Text:             "Posso agendar sua reunião às 15h?",
		MessageTimestamp: time.Now().UTC(),
		CreatedAt:        time.Now().UTC(),
	}); err != nil {
		t.Fatalf("falha ao arquivar mensagem do Vito: %v", err)
	}
	payloadByID := buildQuotedPayload(
		selfJID(),
		"msg-reply-id-2",
		"sim, pode agendar",
		"msg-vito-archived-2",
		"Posso agendar sua reunião às 15h?",
		true,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payloadByID); err != nil {
		t.Fatalf("HandleWebhook (por ID) falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 1 {
		t.Fatalf("esperava 1 resposta ao citar mensagem do Vito arquivada (kind=vito), obteve %d", len(fx.client.sentMessages))
	}
	if got := fx.gateway.lastInput().Text; got != "sim, pode agendar" {
		t.Errorf("mensagem enviada à IA (por ID): obteve %q, esperava %q", got, "sim, pode agendar")
	}

	// 3. Reply em grupo consigo mesmo (self_group) sem @vito -> ativa
	fx.client.sentMessages = nil
	fx.client.sentReactions = nil
	selfGroupJID := "12036388888888@g.us"
	fx.groupMeta.SetParticipants(selfGroupJID, 1)
	payloadSelfGroup := buildQuotedPayload(
		selfGroupJID,
		"msg-reply-sg-3",
		"e amanhã de manhã?",
		"msg-vito-sg-3",
		"💼 Vito:\n\nHoje você tem 2 eventos.",
		true,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payloadSelfGroup); err != nil {
		t.Fatalf("HandleWebhook (self_group) falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 1 {
		t.Fatalf("esperava 1 resposta no self_group ao citar Vito, obteve %d", len(fx.client.sentMessages))
	}

	// 4. Reply em grupo com terceiros feito pelo DONO (fromMe=true) -> ativa
	fx.client.sentMessages = nil
	fx.client.sentReactions = nil
	groupJID := "12036377777777@g.us"
	fx.groupMeta.SetParticipants(groupJID, 4)
	payloadGroupOwner := buildQuotedPayload(
		groupJID,
		"msg-reply-grp-owner-4",
		"adiciona a Maria nessa lista",
		"msg-vito-grp-4",
		"💼 Vito:\n\nLista atual: João e Pedro.",
		true,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payloadGroupOwner); err != nil {
		t.Fatalf("HandleWebhook (group owner) falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 1 {
		t.Fatalf("esperava 1 resposta no grupo quando dono cita Vito, obteve %d", len(fx.client.sentMessages))
	}

	// 5. Reply em mensagem do Vito feita por TERCEIRO (fromMe=false) -> bloqueado (não responde nem reage)
	fx.client.sentMessages = nil
	fx.client.sentReactions = nil
	payloadGroupThird := buildQuotedPayload(
		groupJID,
		"msg-reply-grp-third-5",
		"cancela tudo",
		"msg-vito-grp-4",
		"💼 Vito:\n\nLista atual: João e Pedro.",
		false,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payloadGroupThird); err != nil {
		t.Fatalf("HandleWebhook (group third) falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 0 {
		t.Fatalf("terceiro citando Vito em grupo NÃO deveria receber resposta, obteve %d", len(fx.client.sentMessages))
	}

	// 6. Reply em mensagem do Vito em DM de terceiro (fromMe=false) sem @vito -> bloqueado silenciosamente
	fx.client.sentMessages = nil
	fx.client.sentReactions = nil
	payloadDirectThird := buildQuotedPayload(
		"5511977776666@s.whatsapp.net",
		"msg-reply-dm-third-6",
		"ok valeu",
		"msg-vito-dm-6",
		"💼 Vito:\n\nAviso enviado.",
		false,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payloadDirectThird); err != nil {
		t.Fatalf("HandleWebhook (dm third) falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 0 {
		t.Fatalf("terceiro citando Vito em DM sem @vito NÃO deveria receber resposta, obteve %d", len(fx.client.sentMessages))
	}

	// 7. Reply em mensagem COMUM (não é do Vito) sem @vito -> arquivada silenciosamente
	fx.client.sentMessages = nil
	fx.client.sentReactions = nil
	payloadNonVito := buildQuotedPayload(
		selfJID(),
		"msg-reply-nonvito-7",
		"anotação pessoal sobre isso",
		"msg-comum-7",
		"Comprar café amanhã",
		true,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payloadNonVito); err != nil {
		t.Fatalf("HandleWebhook (non-vito) falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 0 {
		t.Fatalf("reply em mensagem comum sem @vito NÃO deveria acionar o Vito, obteve %d", len(fx.client.sentMessages))
	}
	if len(fx.client.sentReactions) != 0 {
		t.Fatalf("reply em mensagem comum sem @vito NÃO deveria reagir")
	}

	// 8. Reply em mensagem do Vito COM @vito explícito -> limpa o @vito do texto enviado à IA
	fx.client.sentMessages = nil
	fx.client.sentReactions = nil
	payloadWithMention := buildQuotedPayload(
		selfJID(),
		"msg-reply-mention-8",
		"@vito resume melhor",
		"msg-vito-orig-1",
		"💼 Vito:\n\nOlá, André! Tudo bem? Como posso te ajudar agora?",
		true,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payloadWithMention); err != nil {
		t.Fatalf("HandleWebhook (com menção) falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 1 {
		t.Fatalf("esperava 1 resposta ao citar Vito com @vito, obteve %d", len(fx.client.sentMessages))
	}
	if got := fx.gateway.lastInput().Text; got != "resume melhor" {
		t.Errorf("esperava @vito removido ao citar Vito: obteve %q, esperava %q", got, "resume melhor")
	}

	// 9. Mensagem do próprio Vito citando outra mensagem do Vito -> anti-loop descarta
	fx.client.sentMessages = nil
	fx.client.sentReactions = nil
	payloadSelfLoop := buildQuotedPayload(
		selfJID(),
		"msg-reply-loop-9",
		"💼 Vito:\n\nResposta automática.",
		"msg-vito-orig-1",
		"💼 Vito:\n\nOlá, André!",
		true,
	)
	if err := fx.svc.HandleWebhook(ctx, "messages.upsert", payloadSelfLoop); err != nil {
		t.Fatalf("HandleWebhook (anti-loop) falhou: %v", err)
	}
	if len(fx.client.sentMessages) != 0 {
		t.Fatalf("mensagem do próprio Vito NÃO deveria acionar loop, obteve %d", len(fx.client.sentMessages))
	}
}
