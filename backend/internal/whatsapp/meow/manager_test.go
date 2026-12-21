package meow_test

import (
	"context"
	"errors"
	"path/filepath"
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

	"github.com/andrevmp/vito/backend/internal/whatsapp/meow"
)

type recordedSendCall struct {
	To  types.JID
	Msg *waE2E.Message
}

type fakeWAClient struct {
	mu             sync.Mutex
	device         *store.Device
	connected      bool
	loggedIn       bool
	connectCalls   int
	connectErrs    []error
	disconnects    int
	logouts        int
	pairingCode    string
	pairErr        error
	pairedPhone    string
	qrItems        []whatsmeow.QRChannelItem
	handlers       []whatsmeow.EventHandler
	sendCalls      []recordedSendCall
	sendErrFn      func(to types.JID, msg *waE2E.Message) error
	isOnWhatsAppFn func(phones []string) ([]types.IsOnWhatsAppResponse, error)
	joinedGroups   []*types.GroupInfo
	groupInfoByJID map[types.JID]*types.GroupInfo
	profilePicFn   func(jid types.JID, params *whatsmeow.GetProfilePictureParams) (*types.ProfilePictureInfo, error)
	downloadBytes  []byte
	downloadErr    error
}

func (f *fakeWAClient) Connect() error {
	f.mu.Lock()
	f.connectCalls++
	var err error
	if len(f.connectErrs) > 0 {
		err = f.connectErrs[0]
		f.connectErrs = f.connectErrs[1:]
	}
	if err == nil {
		f.connected = true
	}
	f.mu.Unlock()
	return err
}

func (f *fakeWAClient) Disconnect() {
	f.mu.Lock()
	f.connected = false
	f.disconnects++
	f.mu.Unlock()
}

func (f *fakeWAClient) IsConnected() bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.connected
}

func (f *fakeWAClient) IsLoggedIn() bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.loggedIn
}

func (f *fakeWAClient) Logout(_ context.Context) error {
	f.mu.Lock()
	f.logouts++
	f.loggedIn = false
	f.connected = false
	f.mu.Unlock()
	return nil
}

func (f *fakeWAClient) PairPhone(_ context.Context, phone string, _ bool, _ whatsmeow.PairClientType, _ string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.pairedPhone = phone
	if f.pairErr != nil {
		return "", f.pairErr
	}
	if f.pairingCode == "" {
		return "ABCD1234", nil
	}
	return f.pairingCode, nil
}

func (f *fakeWAClient) GetQRChannel(_ context.Context) (<-chan whatsmeow.QRChannelItem, error) {
	ch := make(chan whatsmeow.QRChannelItem, len(f.qrItems)+1)
	for _, it := range f.qrItems {
		ch <- it
	}
	if len(f.qrItems) == 0 {
		ch <- whatsmeow.QRChannelItem{Event: "code", Code: "qr-code-stub"}
	}
	return ch, nil
}

func (f *fakeWAClient) AddEventHandler(handler whatsmeow.EventHandler) uint32 {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.handlers = append(f.handlers, handler)
	return uint32(len(f.handlers))
}

func (f *fakeWAClient) Device() *store.Device { return f.device }

func (f *fakeWAClient) SendMessage(_ context.Context, to types.JID, msg *waE2E.Message, _ ...whatsmeow.SendRequestExtra) (whatsmeow.SendResponse, error) {
	f.mu.Lock()
	f.sendCalls = append(f.sendCalls, recordedSendCall{To: to, Msg: msg})
	errFn := f.sendErrFn
	f.mu.Unlock()
	if errFn != nil {
		if err := errFn(to, msg); err != nil {
			return whatsmeow.SendResponse{}, err
		}
	}
	return whatsmeow.SendResponse{ID: "WA-MSG-1"}, nil
}

func (f *fakeWAClient) BuildReaction(chat, sender types.JID, id types.MessageID, reaction string) *waE2E.Message {
	fromMe := sender.IsEmpty()
	var participant *string
	if !fromMe && chat.Server == types.GroupServer {
		s := sender.ToNonAD().String()
		participant = &s
	}
	r := reaction
	chatStr := chat.String()
	idStr := string(id)
	return &waE2E.Message{
		ReactionMessage: &waE2E.ReactionMessage{
			Key: &waCommon.MessageKey{
				RemoteJID:   &chatStr,
				FromMe:      &fromMe,
				ID:          &idStr,
				Participant: participant,
			},
			Text: &r,
		},
	}
}

func (f *fakeWAClient) IsOnWhatsApp(_ context.Context, phones []string) ([]types.IsOnWhatsAppResponse, error) {
	f.mu.Lock()
	fn := f.isOnWhatsAppFn
	f.mu.Unlock()
	if fn != nil {
		return fn(phones)
	}
	return nil, nil
}

func (f *fakeWAClient) GetJoinedGroups(context.Context) ([]*types.GroupInfo, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.joinedGroups, nil
}

func (f *fakeWAClient) GetGroupInfo(_ context.Context, jid types.JID) (*types.GroupInfo, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.groupInfoByJID != nil {
		if info, ok := f.groupInfoByJID[jid]; ok {
			return info, nil
		}
	}
	return nil, errors.New("grupo não encontrado")
}

func (f *fakeWAClient) GetProfilePictureInfo(_ context.Context, jid types.JID, params *whatsmeow.GetProfilePictureParams) (*types.ProfilePictureInfo, error) {
	f.mu.Lock()
	fn := f.profilePicFn
	f.mu.Unlock()
	if fn != nil {
		return fn(jid, params)
	}
	return nil, whatsmeow.ErrProfilePictureNotSet
}

func (f *fakeWAClient) Download(context.Context, whatsmeow.DownloadableMessage) ([]byte, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.downloadBytes, f.downloadErr
}

func (f *fakeWAClient) DownloadAny(context.Context, *waE2E.Message) ([]byte, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.downloadBytes, f.downloadErr
}

func (f *fakeWAClient) emit(evt interface{}) {
	f.mu.Lock()
	hs := append([]whatsmeow.EventHandler(nil), f.handlers...)
	f.mu.Unlock()
	for _, h := range hs {
		h(evt)
	}
}

func TestManager_PairingCodeQRAndLifecycle(t *testing.T) {
	ctx := context.Background()
	st, err := meow.OpenStore(ctx, filepath.Join(t.TempDir(), "whatsmeow.db"), nil)
	if err != nil {
		t.Fatalf("OpenStore falhou: %v", err)
	}

	var mu sync.Mutex
	created := make([]*fakeWAClient, 0)
	mgr := meow.NewManager(
		st,
		meow.WithReconnectBaseDelay(10*time.Millisecond),
		meow.WithQRWaitTimeout(200*time.Millisecond),
		meow.WithClientFactory(func(dev *store.Device, _ waLog.Logger) meow.WAClient {
			cli := &fakeWAClient{
				device:      dev,
				pairingCode: "VITO9876",
				qrItems:     []whatsmeow.QRChannelItem{{Event: "code", Code: "qr-1"}},
			}
			mu.Lock()
			created = append(created, cli)
			mu.Unlock()
			return cli
		}),
	)
	defer mgr.Close()

	stateChanges := make(chan string, 4)
	mgr.SetConnectionStateCallback(func(instanceName, state, ownerJID string) {
		stateChanges <- instanceName + ":" + state + ":" + ownerJID
	})

	code, err := mgr.GetPairingCode(ctx, "vito_user_1", "+55 (11) 99999-8888")
	if err != nil {
		t.Fatalf("GetPairingCode falhou: %v", err)
	}
	if code != "VITO9876" {
		t.Fatalf("código esperado VITO9876, veio %q", code)
	}

	mu.Lock()
	cli := created[len(created)-1]
	mu.Unlock()
	if cli.pairedPhone != "5511999998888" {
		t.Fatalf("PairPhone deveria receber apenas dígitos E.164, recebeu %q", cli.pairedPhone)
	}

	state, _ := mgr.GetConnectionState(ctx, "vito_user_1")
	if state != "connecting" {
		t.Fatalf("estado esperado 'connecting' antes do PairSuccess, veio %q", state)
	}

	// Simula conclusão do pareamento emitida pelo whatsmeow.
	pairedJID := types.NewADJID("5511999998888", 0, 12)
	cli.mu.Lock()
	cli.device.ID = &pairedJID
	cli.loggedIn = true
	cli.connected = true
	cli.mu.Unlock()
	cli.emit(&events.PairSuccess{ID: pairedJID})

	select {
	case sc := <-stateChanges:
		if sc != "vito_user_1:open:5511999998888@s.whatsapp.net" {
			t.Fatalf("transição de conexão inesperada: %q", sc)
		}
	case <-time.After(time.Second):
		t.Fatal("timeout esperando callback de PairSuccess")
	}

	state, _ = mgr.GetConnectionState(ctx, "vito_user_1")
	if state != "open" {
		t.Fatalf("estado esperado 'open' após PairSuccess, veio %q", state)
	}
	ownerJID, err := mgr.FindOwnerJID(ctx, "vito_user_1")
	if err != nil || ownerJID != "5511999998888@s.whatsapp.net" {
		t.Fatalf("FindOwnerJID inesperado: %q (err=%v)", ownerJID, err)
	}

	// QR Code flow também deve retornar código inicial.
	qr, err := mgr.GetFirstQRCode(ctx, "vito_user_qr")
	if err != nil || qr != "qr-1" {
		t.Fatalf("GetFirstQRCode inesperado: %q (err=%v)", qr, err)
	}

	// Logout limpa sessão e mapeamento.
	if err := mgr.Logout(ctx, "vito_user_1"); err != nil {
		t.Fatalf("Logout falhou: %v", err)
	}
	state, _ = mgr.GetConnectionState(ctx, "vito_user_1")
	if state != "close" {
		t.Fatalf("estado esperado 'close' após Logout, veio %q", state)
	}
	if mp, _ := st.GetMapping(ctx, "vito_user_1"); mp != nil {
		t.Fatalf("mapeamento deveria ter sido removido após Logout, veio %+v", mp)
	}
}

func TestManager_StartReconnectsExistingDeviceWithBackoff(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "whatsmeow.db")
	st, err := meow.OpenStore(ctx, dbPath, nil)
	if err != nil {
		t.Fatalf("OpenStore falhou: %v", err)
	}

	// Prepara um device válido salvo no sqlstore (simulando restart do backend).
	dev := st.Container().NewDevice()
	jid := types.NewADJID("5511988887777", 0, 3)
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
		InstanceName: "vito_user_restart",
		UserID:       "user-restart",
		DeviceJID:    jid.String(),
	}); err != nil {
		t.Fatalf("SaveMapping falhou: %v", err)
	}

	connectedCh := make(chan struct{}, 1)
	var fake *fakeWAClient
	mgr := meow.NewManager(
		st,
		meow.WithReconnectBaseDelay(5*time.Millisecond),
		meow.WithClientFactory(func(d *store.Device, _ waLog.Logger) meow.WAClient {
			fake = &fakeWAClient{
				device:      d,
				loggedIn:    true,
				connectErrs: []error{errors.New("transient dns error")},
			}
			return fake
		}),
	)
	mgr.SetConnectionStateCallback(func(instanceName, state, _ string) {
		if instanceName == "vito_user_restart" && state == "open" {
			select {
			case connectedCh <- struct{}{}:
			default:
			}
		}
	})

	if err := mgr.Start(ctx); err != nil {
		t.Fatalf("Start falhou: %v", err)
	}

	deadline := time.After(2 * time.Second)
	for {
		if fake != nil && fake.IsConnected() {
			break
		}
		select {
		case <-deadline:
			t.Fatal("timeout esperando reconexão automática com backoff após falha transitória")
		case <-time.After(10 * time.Millisecond):
		}
	}

	fake.emit(&events.Connected{})
	select {
	case <-connectedCh:
	case <-time.After(time.Second):
		t.Fatal("esperava callback open após events.Connected")
	}

	if err := mgr.Close(); err != nil {
		t.Fatalf("Close falhou: %v", err)
	}
	if fake.disconnects == 0 {
		t.Fatal("esperava Disconnect() no GracefulShutdown (Close)")
	}
}

func TestManager_CreateInstanceReusedInPairingAndTransientDisconnectDoesNotClose(t *testing.T) {
	ctx := context.Background()
	st, err := meow.OpenStore(ctx, filepath.Join(t.TempDir(), "whatsmeow.db"), nil)
	if err != nil {
		t.Fatalf("OpenStore falhou: %v", err)
	}

	var clientCount int
	var lastClient *fakeWAClient
	mgr := meow.NewManager(
		st,
		meow.WithQRWaitTimeout(200*time.Millisecond),
		meow.WithClientFactory(func(dev *store.Device, _ waLog.Logger) meow.WAClient {
			clientCount++
			lastClient = &fakeWAClient{
				device:      dev,
				pairingCode: "FAST1234",
				qrItems:     []whatsmeow.QRChannelItem{{Event: "code", Code: "qr-fast"}},
			}
			return lastClient
		}),
	)
	defer mgr.Close()

	var states []string
	var statesMu sync.Mutex
	mgr.SetConnectionStateCallback(func(_ string, state, _ string) {
		statesMu.Lock()
		states = append(states, state)
		statesMu.Unlock()
	})

	if err := mgr.CreateInstance(ctx, "vito_fast", "5511999998888"); err != nil {
		t.Fatalf("CreateInstance falhou: %v", err)
	}
	code, err := mgr.GetPairingCode(ctx, "vito_fast", "5511999998888")
	if err != nil || code != "FAST1234" {
		t.Fatalf("GetPairingCode inesperado: code=%q err=%v", code, err)
	}
	if clientCount != 1 {
		t.Fatalf("esperava reuso da sessão criada por CreateInstance (1 client), criou %d", clientCount)
	}

	pairedJID := types.NewADJID("5511999998888", 0, 4)
	lastClient.mu.Lock()
	lastClient.device.ID = &pairedJID
	lastClient.loggedIn = true
	lastClient.connected = true
	lastClient.mu.Unlock()
	lastClient.emit(&events.PairSuccess{ID: pairedJID})
	// Simula desconexão transitória do restart 515 pós-pareamento antes de *events.Connected.
	lastClient.emit(&events.Disconnected{})
	lastClient.emit(&events.Connected{})

	statesMu.Lock()
	defer statesMu.Unlock()
	for _, stVal := range states {
		if stVal == "close" {
			t.Fatalf("desconexão transitória pós-PairSuccess não deveria emitir 'close', obteve %v", states)
		}
	}
	if len(states) < 2 {
		t.Fatalf("esperava ao menos 2 eventos 'open' (PairSuccess + Connected), obteve %v", states)
	}
}
