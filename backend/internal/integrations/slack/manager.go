package slack

import (
	"context"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/service"
)

// SlackSocketManager gerencia conexões Socket Mode (wss://) em background para contas Slack com app_token.
type SlackSocketManager struct {
	vaultSvc *vault.VaultService
	mu       sync.Mutex
	engine   service.AssistantEngine
	cancel   context.CancelFunc
	active   map[string]context.CancelFunc
	wg       sync.WaitGroup
}

// NewSlackSocketManager cria o gerenciador de workers Socket Mode do Slack.
func NewSlackSocketManager(vaultSvc *vault.VaultService) *SlackSocketManager {
	return &SlackSocketManager{
		vaultSvc: vaultSvc,
		active:   make(map[string]context.CancelFunc),
	}
}

// SetAssistantEngine injeta o motor ADK v2 usado ao responder menções @vito.
func (m *SlackSocketManager) SetAssistantEngine(engine service.AssistantEngine) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.engine = engine
}

// Start inicia o loop de descoberta periódica de contas Slack com app_token ativo.
func (m *SlackSocketManager) Start() {
	m.mu.Lock()
	if m.cancel != nil {
		m.mu.Unlock()
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	m.cancel = cancel
	m.mu.Unlock()

	m.wg.Add(1)
	go func() {
		defer m.wg.Done()
		m.reconcile(ctx)
		ticker := time.NewTicker(60 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				m.reconcile(ctx)
			}
		}
	}()
}

// Stop encerra graciosamente todas as conexões Socket Mode ativas.
func (m *SlackSocketManager) Stop() {
	m.mu.Lock()
	cancel := m.cancel
	m.cancel = nil
	for uid, c := range m.active {
		c()
		delete(m.active, uid)
	}
	m.mu.Unlock()
	if cancel != nil {
		cancel()
	}
	m.wg.Wait()
}

func (m *SlackSocketManager) reconcile(rootCtx context.Context) {
	if m.vaultSvc == nil || rootCtx.Err() != nil {
		return
	}
	accounts, err := m.vaultSvc.ListActiveCredentialsByProvider(rootCtx, "slack")
	if err != nil {
		return
	}
	want := make(map[string]bool)
	for _, entry := range accounts {
		if strings.TrimSpace(entry.Secrets["bot_token"]) != "" && strings.TrimSpace(entry.Secrets["app_token"]) != "" {
			want[entry.UserID] = true
		}
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	for uid, c := range m.active {
		if !want[uid] {
			c()
			delete(m.active, uid)
		}
	}
	for uid := range want {
		if _, running := m.active[uid]; running {
			continue
		}
		userCtx, uCancel := context.WithCancel(rootCtx)
		m.active[uid] = uCancel
		eng := m.engine
		m.wg.Add(1)
		go m.runUserLoop(userCtx, uid, eng)
	}
}

func (m *SlackSocketManager) runUserLoop(ctx context.Context, userID string, eng service.AssistantEngine) {
	defer m.wg.Done()
	worker := NewSlackSocketWorker(m.vaultSvc, eng, nil)
	for {
		if ctx.Err() != nil {
			return
		}
		if err := worker.RunOnce(ctx, userID); err != nil && ctx.Err() == nil {
			log.Printf("⚠️ [SlackSocketMode] user=%s desconectado (%v); reconectando em 15s", userID, err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(15 * time.Second):
		}
	}
}
