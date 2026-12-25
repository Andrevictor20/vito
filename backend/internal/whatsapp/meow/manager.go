package meow

import (
	"context"
	"fmt"
	"log"
	"math/rand/v2"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/types"
	waLog "go.mau.fi/whatsmeow/util/log"
)

// WAClient abstrai *whatsmeow.Client para permitir testes unitários determinísticos sem rede.
type WAClient interface {
	Connect() error
	Disconnect()
	IsConnected() bool
	IsLoggedIn() bool
	Logout(ctx context.Context) error
	PairPhone(ctx context.Context, phone string, showPushNotification bool, clientType whatsmeow.PairClientType, clientDisplayName string) (string, error)
	GetQRChannel(ctx context.Context) (<-chan whatsmeow.QRChannelItem, error)
	AddEventHandler(handler whatsmeow.EventHandler) uint32
	Device() *store.Device
	SendMessage(ctx context.Context, to types.JID, message *waE2E.Message, extra ...whatsmeow.SendRequestExtra) (whatsmeow.SendResponse, error)
	BuildReaction(chat, sender types.JID, id types.MessageID, reaction string) *waE2E.Message
	IsOnWhatsApp(ctx context.Context, phones []string) ([]types.IsOnWhatsAppResponse, error)
	GetJoinedGroups(ctx context.Context) ([]*types.GroupInfo, error)
	GetGroupInfo(ctx context.Context, jid types.JID) (*types.GroupInfo, error)
	GetProfilePictureInfo(ctx context.Context, jid types.JID, params *whatsmeow.GetProfilePictureParams) (*types.ProfilePictureInfo, error)
	Download(ctx context.Context, msg whatsmeow.DownloadableMessage) ([]byte, error)
	DownloadAny(ctx context.Context, msg *waE2E.Message) ([]byte, error)
}

type liveClient struct {
	*whatsmeow.Client
}

func (l *liveClient) Device() *store.Device {
	if l == nil || l.Client == nil {
		return nil
	}
	return l.Client.Store
}

// ClientFactory instancia um WAClient a partir de um store.Device.
type ClientFactory func(device *store.Device, logger waLog.Logger) WAClient

// EventCallback recebe eventos crus do whatsmeow associados ao instanceName.
type EventCallback func(instanceName string, evt interface{})

// ConnectionStateCallback notifica transições de conexão (ex: "open", "close").
type ConnectionStateCallback func(instanceName, state, ownerJID string)

type sessionEntry struct {
	instanceName string
	phone        string
	device       *store.Device
	client       WAClient
	connecting   bool
}

// Manager gerencia múltiplas sessões whatsmeow (1 por instância/usuário) sobre um único whatsmeow.db.
type Manager struct {
	store          *Store
	log            waLog.Logger
	clientFactory  ClientFactory
	qrWaitTimeout  time.Duration
	reconnectDelay time.Duration

	mu          sync.RWMutex
	sessions    map[string]*sessionEntry
	onEvent     EventCallback
	onConnState ConnectionStateCallback
	closed      bool

	stopCtx    context.Context
	stopCancel context.CancelFunc
	wg         sync.WaitGroup
}

// ManagerOption configura dependências opcionais do Manager.
type ManagerOption func(*Manager)

// WithClientFactory substitui o construtor de cliente whatsmeow (usado em testes).
func WithClientFactory(factory ClientFactory) ManagerOption {
	return func(m *Manager) {
		if factory != nil {
			m.clientFactory = factory
		}
	}
}

// WithLogger injeta o logger do whatsmeow.
func WithLogger(logger waLog.Logger) ManagerOption {
	return func(m *Manager) {
		if logger != nil {
			m.log = logger
		}
	}
}

// WithReconnectBaseDelay define o delay base de reconexão automática no boot.
func WithReconnectBaseDelay(d time.Duration) ManagerOption {
	return func(m *Manager) {
		if d > 0 {
			m.reconnectDelay = d
		}
	}
}

// WithQRWaitTimeout define o tempo máximo de espera pelo primeiro evento WS antes de PairPhone.
func WithQRWaitTimeout(d time.Duration) ManagerOption {
	return func(m *Manager) {
		if d > 0 {
			m.qrWaitTimeout = d
		}
	}
}

// NewManager cria o gerenciador de sessões whatsmeow.
func NewManager(st *Store, opts ...ManagerOption) *Manager {
	ctx, cancel := context.WithCancel(context.Background())
	m := &Manager{
		store:          st,
		log:            waLog.Noop,
		qrWaitTimeout:  5 * time.Second,
		reconnectDelay: 2 * time.Second,
		sessions:       make(map[string]*sessionEntry),
		stopCtx:        ctx,
		stopCancel:     cancel,
		clientFactory: func(device *store.Device, logger waLog.Logger) WAClient {
			cli := whatsmeow.NewClient(device, logger)
			cli.EnableAutoReconnect = true
			cli.InitialAutoReconnect = true
			cli.AutoTrustIdentity = true
			return &liveClient{Client: cli}
		},
	}
	for _, opt := range opts {
		opt(m)
	}
	return m
}

// SetEventCallback registra o callback que receberá eventos de mensagem/conexão (Onda W3).
func (m *Manager) SetEventCallback(cb EventCallback) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.onEvent = cb
}

// SetConnectionStateCallback registra o callback para mudanças de estado de sessão.
func (m *Manager) SetConnectionStateCallback(cb ConnectionStateCallback) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.onConnState = cb
}

// Start carrega os dispositivos pareados do whatsmeow.db e reconecta em background.
func (m *Manager) Start(ctx context.Context) error {
	if m == nil || m.store == nil || m.store.Container() == nil {
		return fmt.Errorf("store whatsmeow não inicializado")
	}

	mappings, err := m.store.ListMappings(ctx)
	if err != nil {
		return fmt.Errorf("falha ao listar instâncias whatsmeow: %w", err)
	}
	devices, err := m.store.Container().GetAllDevices(ctx)
	if err != nil {
		return fmt.Errorf("falha ao carregar devices whatsmeow: %w", err)
	}

	byJID := make(map[string]*store.Device, len(devices))
	for _, dev := range devices {
		if dev != nil && dev.ID != nil {
			byJID[dev.ID.String()] = dev
		}
	}

	loaded := 0
	for _, mp := range mappings {
		if mp.DeviceJID == "" {
			log.Printf("ℹ️ [Whatsmeow] instância %s sem device_jid pareado; aguardando pareamento", mp.InstanceName)
			continue
		}
		dev, ok := byJID[mp.DeviceJID]
		if !ok || dev == nil {
			log.Printf("⚠️ [Whatsmeow] device %s da instância %s não encontrado no sqlstore", mp.DeviceJID, mp.InstanceName)
			continue
		}
		client := m.clientFactory(dev, m.log)
		entry := &sessionEntry{
			instanceName: mp.InstanceName,
			device:       dev,
			client:       client,
			connecting:   true,
		}
		m.attachEventHandler(mp.InstanceName, client)

		m.mu.Lock()
		m.sessions[mp.InstanceName] = entry
		m.mu.Unlock()

		loaded++
		m.connectAsyncWithBackoff(mp.InstanceName, client)
	}
	log.Printf("📱 [Whatsmeow] Start concluído: %d sessão(ões) agendada(s) (mappings=%d, devices=%d)", loaded, len(mappings), len(devices))
	return nil
}

func (m *Manager) connectAsyncWithBackoff(instanceName string, client WAClient) {
	m.wg.Add(1)
	go func() {
		defer m.wg.Done()
		delay := m.reconnectDelay
		const maxAttempts = 5
		for attempt := 0; attempt < maxAttempts; attempt++ {
			if m.stopCtx.Err() != nil {
				return
			}
			if err := client.Connect(); err == nil {
				m.mu.Lock()
				if e, ok := m.sessions[instanceName]; ok && e.client == client {
					e.connecting = false
				}
				m.mu.Unlock()
				return
			} else {
				log.Printf("⚠️ [Whatsmeow] tentativa %d/%d de conectar %s falhou: %v", attempt+1, maxAttempts, instanceName, err)
			}
			jitter := time.Duration(rand.Int64N(int64(delay/2 + 1)))
			select {
			case <-m.stopCtx.Done():
				return
			case <-time.After(delay + jitter):
			}
			if delay < 30*time.Second {
				delay *= 2
			}
		}
		m.mu.Lock()
		if e, ok := m.sessions[instanceName]; ok && e.client == client {
			e.connecting = false
		}
		m.mu.Unlock()
	}()
}

// Close encerra graciosamente todas as sessões e fecha o whatsmeow.db.
func (m *Manager) Close() error {
	if m == nil {
		return nil
	}
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return nil
	}
	m.closed = true
	clients := make([]WAClient, 0, len(m.sessions))
	for _, s := range m.sessions {
		if s.client != nil {
			clients = append(clients, s.client)
		}
	}
	m.sessions = make(map[string]*sessionEntry)
	m.mu.Unlock()

	m.stopCancel()
	for _, cli := range clients {
		cli.Disconnect()
	}
	m.wg.Wait()

	if m.store != nil {
		return m.store.Close()
	}
	return nil
}
