package meow

import (
	"context"
	"fmt"
	"log"
	"math/rand/v2"
	"strings"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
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

// CreateInstance prepara (ou reutiliza) a sessão de uma instância sem iniciar pareamento ainda.
func (m *Manager) CreateInstance(ctx context.Context, instanceName, phone string) error {
	if strings.TrimSpace(instanceName) == "" {
		return fmt.Errorf("instanceName obrigatório")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return fmt.Errorf("manager whatsmeow encerrado")
	}
	if existing, ok := m.sessions[instanceName]; ok && existing.client != nil {
		if phone != "" {
			existing.phone = phone
		}
		return nil
	}

	dev, err := m.loadOrCreateDeviceLocked(ctx, instanceName)
	if err != nil {
		return err
	}
	cli := m.clientFactory(dev, m.log)
	m.attachEventHandler(instanceName, cli)
	m.sessions[instanceName] = &sessionEntry{
		instanceName: instanceName,
		phone:        phone,
		device:       dev,
		client:       cli,
	}
	return nil
}

func (m *Manager) loadOrCreateDeviceLocked(ctx context.Context, instanceName string) (*store.Device, error) {
	if m.store == nil || m.store.Container() == nil {
		return nil, fmt.Errorf("store whatsmeow não inicializado")
	}
	mp, err := m.store.GetMapping(ctx, instanceName)
	if err == nil && mp != nil && mp.DeviceJID != "" {
		if jid, parseErr := types.ParseJID(mp.DeviceJID); parseErr == nil {
			if dev, devErr := m.store.Container().GetDevice(ctx, jid); devErr == nil && dev != nil {
				return dev, nil
			}
		}
	}
	return m.store.Container().NewDevice(), nil
}

// GetConnectionState devolve "open", "connecting" ou "close" no contrato legado de WhatsAppService.
func (m *Manager) GetConnectionState(_ context.Context, instanceName string) (string, error) {
	m.mu.RLock()
	entry := m.sessions[instanceName]
	m.mu.RUnlock()

	if entry == nil || entry.client == nil {
		return "close", nil
	}
	if entry.client.IsLoggedIn() && entry.client.IsConnected() {
		return "open", nil
	}
	if entry.connecting || entry.client.IsConnected() {
		return "connecting", nil
	}
	return "close", nil
}

// DeleteInstance desconecta e remove os dados locais da instância sem deslogar remotamente.
func (m *Manager) DeleteInstance(ctx context.Context, instanceName string) error {
	m.mu.Lock()
	entry := m.sessions[instanceName]
	delete(m.sessions, instanceName)
	m.mu.Unlock()

	if entry != nil && entry.client != nil {
		entry.client.Disconnect()
		if entry.device != nil && entry.device.ID != nil {
			_ = entry.device.Delete(ctx)
		}
	}
	if m.store != nil {
		return m.store.DeleteMapping(ctx, instanceName)
	}
	return nil
}

// Logout desvincula o dispositivo pareado do WhatsApp e limpa o mapeamento local.
func (m *Manager) Logout(ctx context.Context, instanceName string) error {
	m.mu.Lock()
	entry := m.sessions[instanceName]
	delete(m.sessions, instanceName)
	m.mu.Unlock()

	var logoutErr error
	if entry != nil && entry.client != nil {
		if entry.client.IsLoggedIn() {
			logoutErr = entry.client.Logout(ctx)
		}
		entry.client.Disconnect()
		if entry.device != nil && entry.device.ID != nil {
			_ = entry.device.Delete(ctx)
		}
	}
	if m.store != nil {
		_ = m.store.DeleteMapping(ctx, instanceName)
	}
	return logoutErr
}

// FindOwnerJID retorna o JID canônico (sem sufixo AD de dispositivo) do dono da instância.
func (m *Manager) FindOwnerJID(_ context.Context, instanceName string) (string, error) {
	m.mu.RLock()
	entry := m.sessions[instanceName]
	m.mu.RUnlock()
	if entry == nil || entry.client == nil {
		return "", fmt.Errorf("sessão whatsmeow %s não encontrada", instanceName)
	}
	dev := entry.client.Device()
	if dev == nil || dev.ID == nil || dev.ID.IsEmpty() {
		return "", fmt.Errorf("instância %s ainda não pareada", instanceName)
	}
	return dev.ID.ToNonAD().String(), nil
}

// SessionClient retorna o cliente ativo de uma instância (helper interno).
func (m *Manager) SessionClient(instanceName string) WAClient {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if e := m.sessions[instanceName]; e != nil {
		return e.client
	}
	return nil
}

func (m *Manager) attachEventHandler(instanceName string, client WAClient) {
	if client == nil {
		return
	}
	client.AddEventHandler(func(rawEvt interface{}) {
		switch evt := rawEvt.(type) {
		case *events.PairSuccess:
			deviceJID := evt.ID.String()
			log.Printf("✅ [Whatsmeow] Pareamento concluído (instance=%s, jid=%s, lid=%s)", instanceName, deviceJID, evt.LID.ToNonAD().String())
			if m.store != nil {
				_ = m.store.SaveMapping(context.Background(), InstanceMapping{
					InstanceName: instanceName,
					DeviceJID:    deviceJID,
				})
			}
			m.mu.Lock()
			if e, ok := m.sessions[instanceName]; ok && e.client == client {
				// Mantém connecting=true durante o restart 515 pós-pareamento até *events.Connected.
				e.connecting = true
			}
			m.mu.Unlock()
			m.notifyConnState(instanceName, "open", evt.ID.ToNonAD().String())
		case *events.Connected:
			ownerJID := ""
			if dev := client.Device(); dev != nil && dev.ID != nil {
				ownerJID = dev.ID.ToNonAD().String()
				if m.store != nil {
					_ = m.store.SaveMapping(context.Background(), InstanceMapping{
						InstanceName: instanceName,
						DeviceJID:    dev.ID.String(),
					})
				}
			}
			m.mu.Lock()
			if e, ok := m.sessions[instanceName]; ok && e.client == client {
				e.connecting = false
			}
			m.mu.Unlock()
			log.Printf("✅ [Whatsmeow] Sessão conectada (instance=%s, owner=%s)", instanceName, ownerJID)
			m.notifyConnState(instanceName, "open", ownerJID)
		case *events.Disconnected:
			m.mu.RLock()
			e := m.sessions[instanceName]
			reconnecting := e != nil && e.client == client && e.connecting
			m.mu.RUnlock()
			log.Printf("⚠️ [Whatsmeow] Sessão desconectada (instance=%s, reconnecting=%v)", instanceName, reconnecting)
			if !reconnecting {
				m.notifyConnState(instanceName, "close", "")
			}
		case *events.LoggedOut:
			log.Printf("🚪 [Whatsmeow] Sessão deslogada pelo WhatsApp (instance=%s, reason=%v)", instanceName, evt.Reason)
			if m.store != nil {
				_ = m.store.DeleteMapping(context.Background(), instanceName)
			}
			m.mu.Lock()
			delete(m.sessions, instanceName)
			m.mu.Unlock()
			m.notifyConnState(instanceName, "close", "")
		}

		m.mu.RLock()
		cb := m.onEvent
		m.mu.RUnlock()
		if cb != nil {
			cb(instanceName, rawEvt)
		}
	})
}

func (m *Manager) notifyConnState(instanceName, state, ownerJID string) {
	m.mu.RLock()
	cb := m.onConnState
	m.mu.RUnlock()
	if cb != nil {
		cb(instanceName, state, ownerJID)
	}
}
