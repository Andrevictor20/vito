package meow_test

import (
	"context"
	"testing"
	"time"

	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"

	"github.com/andrevmp/vito/backend/internal/whatsapp/meow"
)

func TestEventBridge_NormalizesLiveTextMediaLIDAndIgnoresHistorySync(t *testing.T) {
	fake := &fakeWAClient{}
	mgr, _, dev := setupSeededManager(t, "vito_inst", "559884097322", fake)

	var received []meow.InboundEventMessage
	bridge := meow.NewEventBridge(mgr, func(_ context.Context, _ string, msg meow.InboundEventMessage) {
		received = append(received, msg)
	})
	now := time.Now().UTC()
	bridge.SetBootTime(now)

	// 1. HistorySync inicial deve ser ignorado (WM-03).
	bridge.HandleEvent("vito_inst", &events.HistorySync{})
	if len(received) != 0 {
		t.Fatalf("WM-03 violado: HistorySync não deve acionar InboundMessageHandler, obteve %d", len(received))
	}

	// 2. Mensagem antiga anterior ao boot recebe UpsertType="append" (arquivamento silencioso).
	bridge.HandleEvent("vito_inst", &events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:     types.NewJID("559884097322", types.DefaultUserServer),
				Sender:   types.NewJID("559884097322", types.DefaultUserServer),
				IsFromMe: true,
			},
			ID:        "OLD-1",
			Timestamp: now.Add(-10 * time.Minute),
		},
		Message: &waE2E.Message{Conversation: proto.String("@vito antigo")},
	})
	if len(received) != 1 || received[0].UpsertType != "append" || received[0].Participant != "" {
		t.Fatalf("mensagem antiga mal normalizada: %+v", received)
	}

	// 3. Direct @lid com SenderAlt PN aprende LID->PN no Store e normaliza RemoteJID.
	lidChat := types.NewJID("777666555444", types.HiddenUserServer)
	pnAlt := types.NewJID("5511977776666", types.DefaultUserServer)
	bridge.HandleEvent("vito_inst", &events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:      lidChat,
				Sender:    lidChat,
				SenderAlt: pnAlt,
				IsFromMe:  false,
			},
			ID:        "LID-1",
			PushName:  "Ana",
			Timestamp: now,
		},
		Message: &waE2E.Message{
			ImageMessage: &waE2E.ImageMessage{
				Caption:  proto.String("@vito leia essa foto"),
				Mimetype: proto.String("image/jpeg"),
			},
		},
	})
	if len(received) != 2 || !received[1].IsImage || received[1].RemoteJID != pnAlt.String() || received[1].MediaPayload == "" {
		t.Fatalf("imagem @lid mal normalizada: %+v", received[1])
	}
	if mapped, err := dev.LIDs.GetPNForLID(context.Background(), lidChat); err != nil || mapped.User != "5511977776666" {
		t.Fatalf("LID->PN deveria ter sido salvo no sqlstore, obteve %v (err=%v)", mapped, err)
	}

	// 4. Grupo com citação preserva Participant e QuotedText.
	groupJID := types.NewJID("12036300112233", types.GroupServer)
	bridge.HandleEvent("vito_inst", &events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:     groupJID,
				Sender:   types.NewJID("559884097322", types.DefaultUserServer),
				IsFromMe: true,
				IsGroup:  true,
			},
			ID:        "GRP-1",
			Timestamp: now,
		},
		Message: &waE2E.Message{
			ExtendedTextMessage: &waE2E.ExtendedTextMessage{
				Text: proto.String("@vito resume"),
				ContextInfo: &waE2E.ContextInfo{
					StanzaID:      proto.String("Q-99"),
					QuotedMessage: &waE2E.Message{Conversation: proto.String("texto citado")},
				},
			},
		},
	})
	if len(received) != 3 || received[2].QuotedID != "Q-99" || received[2].QuotedText != "texto citado" || received[2].Participant == "" {
		t.Fatalf("mensagem de grupo mal normalizada: %+v", received[2])
	}

	// 5. ProtocolMessage sem edição deve ser ignorada silenciosamente; MESSAGE_EDIT deve ser desembrulhada.
	bridge.HandleEvent("vito_inst", &events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:     types.NewJID("559884097322", types.DefaultUserServer),
				IsFromMe: true,
			},
			ID:        "PROTO-SKIP-1",
			Timestamp: now,
		},
		Message: &waE2E.Message{
			ProtocolMessage: &waE2E.ProtocolMessage{
				Type: waE2E.ProtocolMessage_HISTORY_SYNC_NOTIFICATION.Enum(),
			},
		},
	})
	if len(received) != 3 {
		t.Fatalf("ProtocolMessage de sistema não deveria ser encaminhada, obteve %d", len(received))
	}

	bridge.HandleEvent("vito_inst", &events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:     types.NewJID("559884097322", types.DefaultUserServer),
				IsFromMe: true,
			},
			ID:        "EDIT-1",
			Timestamp: now,
		},
		Message: &waE2E.Message{
			DeviceSentMessage: &waE2E.DeviceSentMessage{
				DestinationJID: proto.String("559884097322@s.whatsapp.net"),
				Message: &waE2E.Message{
					ProtocolMessage: &waE2E.ProtocolMessage{
						Type: waE2E.ProtocolMessage_MESSAGE_EDIT.Enum(),
						EditedMessage: &waE2E.Message{
							ExtendedTextMessage: &waE2E.ExtendedTextMessage{
								Text: proto.String("@vito oi editado"),
							},
						},
					},
				},
			},
		},
	})
	if len(received) != 4 || received[3].Text != "@vito oi editado" {
		t.Fatalf("edição encapsulada em DeviceSentMessage deveria ser desembrulhada, obteve: %+v", received)
	}
}

func TestEventBridge_IgnoresNewsletterAndBroadcast(t *testing.T) {
	var received []meow.InboundEventMessage
	bridge := meow.NewEventBridge(nil, func(_ context.Context, _ string, msg meow.InboundEventMessage) {
		received = append(received, msg)
	})

	ignoredChats := []types.JID{
		types.NewJID("120363123456789", types.NewsletterServer),
		types.NewJID("status", types.BroadcastServer),
		types.NewJID("123456789", types.BroadcastServer),
	}

	for _, chat := range ignoredChats {
		bridge.HandleEvent("vito_inst", &events.Message{
			Info: types.MessageInfo{
				MessageSource: types.MessageSource{
					Chat:     chat,
					Sender:   types.NewJID("559884097322", types.DefaultUserServer),
					IsFromMe: false,
				},
				ID:        "IGNORED-" + chat.User,
				Timestamp: time.Now().UTC(),
			},
			Message: &waE2E.Message{Conversation: proto.String("deve ser ignorado")},
		})
	}

	if len(received) != 0 {
		t.Fatalf("mensagens @newsletter e @broadcast não devem disparar onMessage, obteve %d: %+v", len(received), received)
	}
}

func TestManager_DropsNewsletterAndBroadcastBeforeOnEvent(t *testing.T) {
	fake := &fakeWAClient{}
	mgr, _, _ := setupSeededManager(t, "vito_drop", "559884097322", fake)

	var seen []interface{}
	mgr.SetEventCallback(func(_ string, rawEvt interface{}) {
		seen = append(seen, rawEvt)
	})

	fake.emit(&events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:   types.NewJID("120363123456789", types.NewsletterServer),
				Sender: types.NewJID("559884097322", types.DefaultUserServer),
			},
			ID: "NL-1",
		},
		Message: &waE2E.Message{Conversation: proto.String("newsletter")},
	})
	fake.emit(&events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:   types.NewJID("status", types.BroadcastServer),
				Sender: types.NewJID("559884097322", types.DefaultUserServer),
			},
			ID: "BC-1",
		},
		Message: &waE2E.Message{Conversation: proto.String("broadcast")},
	})

	if len(seen) != 0 {
		t.Fatalf("manager_events deve descartar @newsletter e @broadcast antes de onEvent, obteve %d", len(seen))
	}

	fake.emit(&events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:   types.NewJID("5511999998888", types.DefaultUserServer),
				Sender: types.NewJID("5511999998888", types.DefaultUserServer),
			},
			ID: "OK-1",
		},
		Message: &waE2E.Message{Conversation: proto.String("normal")},
	})
	if len(seen) != 1 {
		t.Fatalf("mensagem normal deveria chegar a onEvent, obteve %d", len(seen))
	}
}
