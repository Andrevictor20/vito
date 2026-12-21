package whatsapp_test

import (
	"context"
	"encoding/base64"
	"errors"
	"io"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waAdv"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	waLog "go.mau.fi/whatsmeow/util/log"
	"google.golang.org/protobuf/proto"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/whatsapp"
	"github.com/andrevmp/vito/backend/internal/whatsapp/meow"
)

type bridgeFakeWAClient struct {
	mu           sync.Mutex
	device       *store.Device
	handlers     []whatsmeow.EventHandler
	sendCalls    []struct {
		to  types.JID
		msg *waE2E.Message
	}
	mediaBytes   []byte
	groups       map[types.JID]*types.GroupInfo
	isOnWA       func(phones []string) ([]types.IsOnWhatsAppResponse, error)
	sendErrFn    func(to types.JID) error
}

func (f *bridgeFakeWAClient) Connect() error    { return nil }
func (f *bridgeFakeWAClient) Disconnect()       {}
func (f *bridgeFakeWAClient) IsConnected() bool { return true }
func (f *bridgeFakeWAClient) IsLoggedIn() bool  { return true }
func (f *bridgeFakeWAClient) Logout(context.Context) error {
	return nil
}
func (f *bridgeFakeWAClient) PairPhone(context.Context, string, bool, whatsmeow.PairClientType, string) (string, error) {
	return "12345678", nil
}
func (f *bridgeFakeWAClient) GetQRChannel(context.Context) (<-chan whatsmeow.QRChannelItem, error) {
	ch := make(chan whatsmeow.QRChannelItem)
	close(ch)
	return ch, nil
}
func (f *bridgeFakeWAClient) AddEventHandler(h whatsmeow.EventHandler) uint32 {
	f.mu.Lock()
	f.handlers = append(f.handlers, h)
	f.mu.Unlock()
	return uint32(len(f.handlers))
}
func (f *bridgeFakeWAClient) Device() *store.Device { return f.device }
func (f *bridgeFakeWAClient) SendMessage(_ context.Context, to types.JID, msg *waE2E.Message, _ ...whatsmeow.SendRequestExtra) (whatsmeow.SendResponse, error) {
	f.mu.Lock()
	f.sendCalls = append(f.sendCalls, struct {
		to  types.JID
		msg *waE2E.Message
	}{to: to, msg: msg})
	errFn := f.sendErrFn
	f.mu.Unlock()
	if errFn != nil {
		if err := errFn(to); err != nil {
			return whatsmeow.SendResponse{}, err
		}
	}
	return whatsmeow.SendResponse{ID: "OUT-MEOW-1"}, nil
}
func (f *bridgeFakeWAClient) BuildReaction(chat, sender types.JID, id types.MessageID, reaction string) *waE2E.Message {
	fromMe := sender.IsEmpty()
	c, i, r := chat.String(), string(id), reaction
	return &waE2E.Message{
		ReactionMessage: &waE2E.ReactionMessage{
			Key:  &waCommon.MessageKey{RemoteJID: &c, FromMe: &fromMe, ID: &i},
			Text: &r,
		},
	}
}
func (f *bridgeFakeWAClient) IsOnWhatsApp(_ context.Context, phones []string) ([]types.IsOnWhatsAppResponse, error) {
	if f.isOnWA != nil {
		return f.isOnWA(phones)
	}
	return nil, nil
}
func (f *bridgeFakeWAClient) GetJoinedGroups(context.Context) ([]*types.GroupInfo, error) {
	return nil, nil
}
func (f *bridgeFakeWAClient) GetGroupInfo(_ context.Context, jid types.JID) (*types.GroupInfo, error) {
	if f.groups != nil {
		if g, ok := f.groups[jid]; ok {
			return g, nil
		}
	}
	return nil, errors.New("not found")
}
func (f *bridgeFakeWAClient) GetProfilePictureInfo(context.Context, types.JID, *whatsmeow.GetProfilePictureParams) (*types.ProfilePictureInfo, error) {
	return nil, whatsmeow.ErrProfilePictureNotSet
}
func (f *bridgeFakeWAClient) Download(context.Context, whatsmeow.DownloadableMessage) ([]byte, error) {
	return f.mediaBytes, nil
}
func (f *bridgeFakeWAClient) DownloadAny(context.Context, *waE2E.Message) ([]byte, error) {
	return f.mediaBytes, nil
}
func (f *bridgeFakeWAClient) emit(evt interface{}) {
	f.mu.Lock()
	hs := append([]whatsmeow.EventHandler(nil), f.handlers...)
	f.mu.Unlock()
	for _, h := range hs {
		h(evt)
	}
}

type stubAudioTranscriber struct {
	text string
}

func (s *stubAudioTranscriber) Transcribe(context.Context, io.Reader, string) (string, error) {
	return s.text, nil
}

func TestMeowBridge_EndToEndAudioDirectPrivateScopeAndHistorySync(t *testing.T) {
	ctx := context.Background()
	st, err := meow.OpenStore(ctx, filepath.Join(t.TempDir(), "whatsmeow.db"), nil)
	if err != nil {
		t.Fatalf("OpenStore falhou: %v", err)
	}
	defer st.Close()

	ownerPhone := "559884097322"
	dev := st.Container().NewDevice()
	ownerJID := types.NewADJID(ownerPhone, 0, 1)
	dev.ID = &ownerJID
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
		InstanceName: "vito_inst",
		UserID:       "user-1",
		DeviceJID:    ownerJID.String(),
	}); err != nil {
		t.Fatalf("SaveMapping falhou: %v", err)
	}

	fake := &bridgeFakeWAClient{
		mediaBytes: []byte(base64.StdEncoding.EncodeToString([]byte("raw-ogg-audio"))),
	}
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
	defer mgr.Close()

	repo := newDeliveryTestRepo("vito_inst", ownerPhone)
	waSvc := whatsapp.NewWhatsAppService(whatsapp.WhatsAppServiceConfig{}, repo, mgr)
	waSvc.SetAsyncRunner(func(fn func()) { fn() })
	engine := &spyAgentEngine{reply: "Áudio entendido!"}
	waSvc.SetAgentLoop(engine)
	waSvc.SetAudioTranscriber(&stubAudioTranscriber{text: "@vito agenda dentista amanhã"})
	ownerCache := whatsapp.NewWhatsAppOwnerCache(mgr, time.Hour)
	ownerCache.Set("vito_inst", ownerPhone+"@s.whatsapp.net")
	waSvc.SetOwnerCache(ownerCache)

	bridge := whatsapp.BindMeowManager(waSvc, mgr)
	bridge.SetBootTime(time.Now().UTC())

	// 1. HistorySync não dispara AI.
	fake.emit(&events.HistorySync{})
	engine.mu.Lock()
	if engine.calls != 0 {
		t.Fatalf("HistorySync não deve chamar AI, obteve %d", engine.calls)
	}
	engine.mu.Unlock()

	// 2. Áudio no self-chat transcreve via Whisper, reage 👀 e responde com privateScope=true.
	fake.emit(&events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:     types.NewJID(ownerPhone, types.DefaultUserServer),
				Sender:   types.NewJID(ownerPhone, types.DefaultUserServer),
				IsFromMe: true,
			},
			ID:        "AUD-1",
			Timestamp: time.Now().UTC(),
		},
		Message: &waE2E.Message{
			AudioMessage: &waE2E.AudioMessage{
				Mimetype:   proto.String("audio/ogg; codecs=opus"),
				FileLength: proto.Uint64(512),
			},
		},
	})

	// 3. Direct de terceiro com @vito não aciona AI (bloqueado, resposta educativa para o contato).
	thirdPN := types.NewJID("5511966665555", types.DefaultUserServer)
	fake.emit(&events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:     thirdPN,
				Sender:   thirdPN,
				IsFromMe: false,
			},
			ID:        "DIR-THIRD-1",
			Timestamp: time.Now().UTC(),
		},
		Message: &waE2E.Message{
			Conversation: proto.String("@vito cria evento"),
		},
	})

	// 4. Direct enviado pelo dono no chat de terceiro aciona AI com WhatsAppPrivateScope=false.
	fake.emit(&events.Message{
		Info: types.MessageInfo{
			MessageSource: types.MessageSource{
				Chat:     thirdPN,
				Sender:   ownerJID.ToNonAD(),
				IsFromMe: true,
			},
			ID:        "DIR-OWNER-1",
			Timestamp: time.Now().UTC(),
		},
		Message: &waE2E.Message{
			Conversation: proto.String("@vito resume"),
		},
	})

	engine.mu.Lock()
	reqs := append([]domain.UnifiedAssistantRequest(nil), engine.requests...)
	engine.mu.Unlock()
	if len(reqs) != 2 {
		t.Fatalf("esperava 2 execuções de IA (self áudio + direct dono), obteve %d", len(reqs))
	}
	if !reqs[0].WhatsAppPrivateScope || reqs[0].Message != "agenda dentista amanhã" {
		t.Fatalf("requisição 0 (self áudio) inesperada: %+v", reqs[0])
	}
	if reqs[1].WhatsAppPrivateScope {
		t.Fatalf("WM-05 violado: WhatsAppPrivateScope deve ser false em direct de terceiro")
	}

	fake.mu.Lock()
	defer fake.mu.Unlock()
	if len(fake.sendCalls) < 4 {
		t.Fatalf("esperava reações + respostas enviadas via whatsmeow, obteve %d", len(fake.sendCalls))
	}
	hasReplyToThird := false
	for _, sc := range fake.sendCalls {
		if sc.to.User == "5511966665555" && strings.Contains(sc.msg.GetConversation(), "Áudio entendido!") {
			hasReplyToThird = true
		}
	}
	if !hasReplyToThird {
		t.Fatal("esperava envio da resposta do Vito para o chat direct do terceiro via whatsmeow")
	}
}
