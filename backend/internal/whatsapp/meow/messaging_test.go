package meow_test

import (
	"context"
	"encoding/base64"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"go.mau.fi/whatsmeow/proto/waAdv"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/types"
	waLog "go.mau.fi/whatsmeow/util/log"
	"google.golang.org/protobuf/proto"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/whatsapp/meow"
)

func setupSeededManager(t *testing.T, instanceName string, ownerPhone string, fake *fakeWAClient) (*meow.Manager, *meow.Store, *store.Device) {
	t.Helper()
	ctx := context.Background()
	st, err := meow.OpenStore(ctx, filepath.Join(t.TempDir(), "whatsmeow.db"), nil)
	if err != nil {
		t.Fatalf("OpenStore falhou: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	dev := st.Container().NewDevice()
	jid := types.NewADJID(ownerPhone, 0, 1)
	dev.ID = &jid
	dev.Account = &waAdv.ADVSignedDeviceIdentity{
		Details:             []byte("details"),
		AccountSignature:    make([]byte, 64),
		AccountSignatureKey: make([]byte, 32),
		DeviceSignature:     make([]byte, 64),
	}
	if err := dev.Save(ctx); err != nil {
		t.Fatalf("dev.Save falhou: %v", err)
	}
	if err := st.SaveMapping(ctx, meow.InstanceMapping{
		InstanceName: instanceName,
		UserID:       "user-1",
		DeviceJID:    jid.String(),
	}); err != nil {
		t.Fatalf("SaveMapping falhou: %v", err)
	}

	fake.device = dev
	fake.loggedIn = true
	fake.connected = true

	mgr := meow.NewManager(
		st,
		meow.WithReconnectBaseDelay(5*time.Millisecond),
		meow.WithClientFactory(func(d *store.Device, _ waLog.Logger) meow.WAClient {
			fake.device = d
			return fake
		}),
	)
	if err := mgr.Start(ctx); err != nil {
		t.Fatalf("mgr.Start falhou: %v", err)
	}
	t.Cleanup(func() { _ = mgr.Close() })
	return mgr, st, dev
}

func TestMessaging_SendQuotedLIDAndBrazil9thDigitFallback(t *testing.T) {
	ctx := context.Background()
	fake := &fakeWAClient{}
	mgr, _, dev := setupSeededManager(t, "vito_inst", "559884097322", fake)

	// 1. Registra mapeamento @lid -> PN no Store.LIDs do whatsmeow.db.
	lid := types.NewJID("999888777666", types.HiddenUserServer)
	pn := types.NewJID("5511988887777", types.DefaultUserServer)
	if err := dev.LIDs.PutLIDMapping(ctx, lid, pn); err != nil {
		t.Fatalf("PutLIDMapping falhou: %v", err)
	}

	// 2. @lid não mapeado deve ser bloqueado (paridade Plano 03).
	if err := mgr.SendText(ctx, "vito_inst", "111222333444@lid", "oi"); err == nil {
		t.Fatal("esperava erro ao enviar para @lid não resolvido")
	}

	// 3. @lid mapeado resolve para PN e envia via Conversation.
	if err := mgr.SendText(ctx, "vito_inst", "999888777666@lid", "olá via lid"); err != nil {
		t.Fatalf("SendText @lid mapeado falhou: %v", err)
	}

	// 4. Envio com citação completa usa ExtendedTextMessage + ContextInfo.
	groupJID := "12036300112233@g.us"
	err := mgr.SendTextWithQuotedRef(ctx, "vito_inst", groupJID, "resposta citada", domain.QuotedMessageRef{
		ID:        "QUOTED-1",
		RemoteJID: groupJID,
		FromMe:    true,
		Text:      "pergunta original",
	})
	if err != nil {
		t.Fatalf("SendTextWithQuotedRef falhou: %v", err)
	}

	// 5. Fallback BR 12<->13 dígitos validado com IsOnWhatsApp.
	fake.mu.Lock()
	fake.sendErrFn = func(to types.JID, _ *waE2E.Message) error {
		if to.User == "559884097322" {
			return errors.New("not on whatsapp")
		}
		return nil
	}
	fake.isOnWhatsAppFn = func(phones []string) ([]types.IsOnWhatsAppResponse, error) {
		if len(phones) == 1 && phones[0] == "+5598984097322" {
			return []types.IsOnWhatsAppResponse{{
				Query: "+5598984097322",
				IsIn:  true,
				JID:   types.NewJID("5598984097322", types.DefaultUserServer),
			}}, nil
		}
		return nil, nil
	}
	fake.mu.Unlock()

	if err := mgr.SendText(ctx, "vito_inst", "559884097322@s.whatsapp.net", "teste 9o digito"); err != nil {
		t.Fatalf("SendText com fallback 9º dígito falhou: %v", err)
	}

	fake.mu.Lock()
	calls := append([]recordedSendCall(nil), fake.sendCalls...)
	fake.mu.Unlock()

	if len(calls) != 4 {
		t.Fatalf("esperava 4 chamadas SendMessage (1 lid->pn, 1 quoted, 1 tentativa 12d, 1 retry 13d), obteve %d", len(calls))
	}
	if calls[0].To.String() != "5511988887777@s.whatsapp.net" || calls[0].Msg.GetConversation() != "olá via lid" {
		t.Fatalf("chamada 0 inesperada: to=%s text=%q", calls[0].To, calls[0].Msg.GetConversation())
	}
	ext := calls[1].Msg.GetExtendedTextMessage()
	if ext == nil || ext.GetContextInfo().GetStanzaID() != "QUOTED-1" || ext.GetContextInfo().GetQuotedMessage().GetConversation() != "pergunta original" {
		t.Fatalf("chamada 1 (quoted) inesperada: %+v", ext)
	}
	if calls[2].To.User != "559884097322" || calls[3].To.User != "5598984097322" {
		t.Fatalf("fallback 9º dígito inesperado: %s -> %s", calls[2].To.User, calls[3].To.User)
	}
}

func TestMessaging_ReactionContactsGroupsAndMediaCap(t *testing.T) {
	ctx := context.Background()
	groupJID := types.NewJID("12036300112233", types.GroupServer)
	memberPN := types.NewJID("5511977776666", types.DefaultUserServer)
	memberLID := types.NewJID("888777666555", types.HiddenUserServer)

	fake := &fakeWAClient{
		joinedGroups: []*types.GroupInfo{{
			JID:              groupJID,
			GroupName:        types.GroupName{Name: "Família"},
			ParticipantCount: 2,
		}},
		groupInfoByJID: map[types.JID]*types.GroupInfo{
			groupJID: {
				JID: groupJID,
				Participants: []types.GroupParticipant{
					{JID: types.NewJID("559884097322", types.DefaultUserServer)},
					{JID: memberLID, PhoneNumber: memberPN},
				},
			},
		},
		downloadBytes: []byte("audio-ogg-bytes"),
	}
	mgr, _, dev := setupSeededManager(t, "vito_inst", "559884097322", fake)

	// Reação com fromMe=true e fromMe=false
	if err := mgr.SendReaction(ctx, "vito_inst", groupJID.String(), "M-1", "👀", true); err != nil {
		t.Fatalf("SendReaction fromMe=true falhou: %v", err)
	}
	if err := mgr.SendReactionWithSender(ctx, "vito_inst", groupJID.String(), memberPN.String(), "M-2", "👀", false); err != nil {
		t.Fatalf("SendReactionWithSender fromMe=false falhou: %v", err)
	}
	fake.mu.Lock()
	r1 := fake.sendCalls[0].Msg.GetReactionMessage().GetKey()
	r2 := fake.sendCalls[1].Msg.GetReactionMessage().GetKey()
	fake.mu.Unlock()
	if !r1.GetFromMe() || r2.GetFromMe() || r2.GetParticipant() != memberPN.String() {
		t.Fatalf("chaves de reação inesperadas: r1=%+v r2=%+v", r1, r2)
	}

	// Contatos no sqlstore ContactStore + resolução @lid
	if err := dev.Contacts.PutContactName(ctx, memberLID, "Ana", "Ana Maria"); err != nil {
		t.Fatalf("PutContactName falhou: %v", err)
	}
	if _, _, err := dev.Contacts.PutPushName(ctx, memberLID, "Ana Push"); err != nil {
		t.Fatalf("PutPushName falhou: %v", err)
	}
	if err := dev.LIDs.PutLIDMapping(ctx, memberLID, memberPN); err != nil {
		t.Fatalf("PutLIDMapping falhou: %v", err)
	}

	contacts, err := mgr.FindContacts(ctx, "vito_inst")
	if err != nil || len(contacts) != 1 {
		t.Fatalf("FindContacts inesperado: %+v (err=%v)", contacts, err)
	}
	if contacts[0].Name != "Ana Maria" || contacts[0].PushName != "Ana Push" || contacts[0].Number != "5511977776666" {
		t.Fatalf("contato mapeado inesperado: %+v", contacts[0])
	}

	byID, err := mgr.FindContactsByID(ctx, "vito_inst", memberLID.String())
	if err != nil || len(byID) != 1 || byID[0].Number != "5511977776666" {
		t.Fatalf("FindContactsByID inesperado: %+v (err=%v)", byID, err)
	}

	// Grupos e participantes
	groups, err := mgr.FindGroups(ctx, "vito_inst")
	if err != nil || len(groups) != 1 || groups[0].Subject != "Família" || groups[0].Size != 2 {
		t.Fatalf("FindGroups inesperado: %+v (err=%v)", groups, err)
	}
	parts, err := mgr.FindParticipants(ctx, "vito_inst", groupJID.String())
	if err != nil || len(parts) != 2 || parts[1] != memberPN.String() {
		t.Fatalf("FindParticipants inesperado: %v (err=%v)", parts, err)
	}

	// Mídia: roundtrip protojson + teto 15 MB
	waAudio := &waE2E.Message{
		AudioMessage: &waE2E.AudioMessage{
			Mimetype:   proto.String("audio/ogg; codecs=opus"),
			FileLength: proto.Uint64(1024),
		},
	}
	encodedPayload := meow.MarshalMediaPayload(waAudio)
	b64, err := mgr.GetMediaBase64(ctx, "vito_inst", encodedPayload)
	if err != nil {
		t.Fatalf("GetMediaBase64 falhou: %v", err)
	}
	decoded, _ := base64.StdEncoding.DecodeString(b64)
	if string(decoded) != "audio-ogg-bytes" {
		t.Fatalf("bytes de mídia inesperados: %q", string(decoded))
	}

	tooBig := &waE2E.Message{
		ImageMessage: &waE2E.ImageMessage{
			FileLength: proto.Uint64(meow.MaxMediaDownloadBytes + 1),
		},
	}
	if _, err := mgr.DownloadMediaBytes(ctx, "vito_inst", tooBig); err == nil || !strings.Contains(err.Error(), "limite") {
		t.Fatalf("esperava recusa por limite de 15 MB, obteve: %v", err)
	}
}
