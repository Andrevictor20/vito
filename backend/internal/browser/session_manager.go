package browser

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"
)

const (
	// DefaultMaxConcurrentSessions limita sessões simultâneas para proteger a RAM do Raspberry Pi 4.
	DefaultMaxConcurrentSessions = 2
	// DefaultActionTimeout define o timeout máximo por ação CDP.
	DefaultActionTimeout = 15 * time.Second
	// DefaultSessionTTL fecha sessões ociosas automaticamente após 3 minutos.
	DefaultSessionTTL = 3 * time.Minute
)

// BrowserSession representa uma sessão ativa de navegação vinculada a um usuário/thread.
type BrowserSession struct {
	Key        string
	Client     *CDPClient
	CurrentURL string
	Title      string
	Elements   map[string]InteractiveElement
	CreatedAt  time.Time
	LastUsedAt time.Time

	mu       sync.Mutex
	released bool
}

// SessionConfig parametriza limites e fábrica de conexões do SessionManager.
type SessionConfig struct {
	CDPURL                string
	CDPToken              string
	MaxConcurrentSessions int
	ActionTimeout         time.Duration
	SessionTTL            time.Duration
	CleanupInterval       time.Duration
	DialFunc              func(ctx context.Context) (*CDPClient, error)
}

// SessionManager gerencia sessões efêmeras de navegador por (userID, threadID).
type SessionManager struct {
	cfg      SessionConfig
	sem      chan struct{}
	mu       sync.Mutex
	sessions map[string]*BrowserSession
	stopCh   chan struct{}
	stopOnce sync.Once
}

// NewSessionManager instancia o gerenciador com semáforo, timeout e limpeza automática.
func NewSessionManager(cfg SessionConfig) *SessionManager {
	if cfg.MaxConcurrentSessions <= 0 {
		cfg.MaxConcurrentSessions = DefaultMaxConcurrentSessions
	}
	if cfg.ActionTimeout <= 0 {
		cfg.ActionTimeout = DefaultActionTimeout
	}
	if cfg.SessionTTL <= 0 {
		cfg.SessionTTL = DefaultSessionTTL
	}
	if cfg.CleanupInterval <= 0 {
		cfg.CleanupInterval = 30 * time.Second
	}
	if cfg.DialFunc == nil {
		cdpURL := strings.TrimSpace(cfg.CDPURL)
		cdpToken := strings.TrimSpace(cfg.CDPToken)
		cfg.DialFunc = func(ctx context.Context) (*CDPClient, error) {
			client := NewCDPClient(cdpURL, cdpToken)
			if err := client.Connect(ctx); err != nil {
				return nil, err
			}
			return client, nil
		}
	}

	m := &SessionManager{
		cfg:      cfg,
		sem:      make(chan struct{}, cfg.MaxConcurrentSessions),
		sessions: make(map[string]*BrowserSession),
		stopCh:   make(chan struct{}),
	}
	go m.reapLoop()
	return m
}

// Enabled informa se há um endpoint CDP configurado.
func (m *SessionManager) Enabled() bool {
	return m != nil && strings.TrimSpace(m.cfg.CDPURL) != ""
}

// ActionTimeout retorna o timeout configurado por operação.
func (m *SessionManager) ActionTimeout() time.Duration {
	if m == nil || m.cfg.ActionTimeout <= 0 {
		return DefaultActionTimeout
	}
	return m.cfg.ActionTimeout
}

// GetOrCreate retorna a sessão existente ou abre uma nova respeitando o semáforo global.
func (m *SessionManager) GetOrCreate(ctx context.Context, userID, threadID string) (*BrowserSession, error) {
	if !m.Enabled() {
		return nil, fmt.Errorf("navegador interativo desabilitado (BROWSER_CDP_URL não configurado)")
	}
	key := sessionKey(userID, threadID)

	m.mu.Lock()
	if sess, ok := m.sessions[key]; ok {
		sess.mu.Lock()
		sess.LastUsedAt = time.Now()
		sess.mu.Unlock()
		m.mu.Unlock()
		return sess, nil
	}
	m.mu.Unlock()

	select {
	case m.sem <- struct{}{}:
	case <-ctx.Done():
		return nil, fmt.Errorf("limite de sessões simultâneas atingido: %w", ctx.Err())
	}

	// Verifica novamente após adquirir o semáforo caso outra goroutine tenha criado antes.
	m.mu.Lock()
	if sess, ok := m.sessions[key]; ok {
		<-m.sem
		sess.mu.Lock()
		sess.LastUsedAt = time.Now()
		sess.mu.Unlock()
		m.mu.Unlock()
		return sess, nil
	}
	m.mu.Unlock()

	dialCtx, cancel := context.WithTimeout(ctx, m.ActionTimeout())
	defer cancel()
	client, err := m.cfg.DialFunc(dialCtx)
	if err != nil {
		<-m.sem
		return nil, err
	}

	now := time.Now()
	sess := &BrowserSession{
		Key:        key,
		Client:     client,
		Elements:   make(map[string]InteractiveElement),
		CreatedAt:  now,
		LastUsedAt: now,
	}

	m.mu.Lock()
	m.sessions[key] = sess
	m.mu.Unlock()
	return sess, nil
}

// Get retorna uma sessão ativa sem criar uma nova.
func (m *SessionManager) Get(userID, threadID string) (*BrowserSession, bool) {
	key := sessionKey(userID, threadID)
	m.mu.Lock()
	defer m.mu.Unlock()
	sess, ok := m.sessions[key]
	if ok {
		sess.mu.Lock()
		sess.LastUsedAt = time.Now()
		sess.mu.Unlock()
	}
	return sess, ok
}

// CloseSession encerra explicitamente a sessão e devolve a vaga ao semáforo.
func (m *SessionManager) CloseSession(userID, threadID string) {
	key := sessionKey(userID, threadID)
	m.mu.Lock()
	sess, ok := m.sessions[key]
	if ok {
		delete(m.sessions, key)
	}
	m.mu.Unlock()
	if ok {
		m.releaseSession(sess)
	}
}

// ReadPageSnapshot executa uma leitura efêmera de página (usada como Camada 2 do WebReader).
func (m *SessionManager) ReadPageSnapshot(ctx context.Context, targetURL string) (title, markdown, finalURL string, err error) {
	if !m.Enabled() {
		return "", "", "", fmt.Errorf("BROWSER_CDP_URL não configurado")
	}
	safeURL, err := ValidateBrowserURL(ctx, targetURL)
	if err != nil {
		return "", "", "", err
	}
	tempThread := fmt.Sprintf("webreader_%d", time.Now().UnixNano())
	sess, err := m.GetOrCreate(ctx, "system_webreader", tempThread)
	if err != nil {
		return "", "", "", err
	}
	defer m.CloseSession("system_webreader", tempThread)

	actCtx, cancel := context.WithTimeout(ctx, m.ActionTimeout())
	defer cancel()
	finalURL, title, err = sess.Client.Navigate(actCtx, safeURL)
	if err != nil {
		return "", "", "", err
	}
	if finalURL != "" {
		if _, vErr := ValidateBrowserURL(actCtx, finalURL); vErr != nil {
			return "", "", "", fmt.Errorf("redirect bloqueado por anti-SSRF: %w", vErr)
		}
	}
	md, err := sess.Client.ExtractMarkdown(actCtx)
	if err != nil {
		return "", "", "", err
	}
	return title, md, finalURL, nil
}

// ActiveCount retorna quantas sessões estão ativas no momento (útil para testes e métricas).
func (m *SessionManager) ActiveCount() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.sessions)
}

// Close encerra o reaper e todas as sessões abertas.
func (m *SessionManager) Close() {
	m.stopOnce.Do(func() {
		close(m.stopCh)
	})
	m.mu.Lock()
	list := make([]*BrowserSession, 0, len(m.sessions))
	for k, s := range m.sessions {
		list = append(list, s)
		delete(m.sessions, k)
	}
	m.mu.Unlock()
	for _, s := range list {
		m.releaseSession(s)
	}
}

func (m *SessionManager) reapLoop() {
	ticker := time.NewTicker(m.cfg.CleanupInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			m.reapExpired()
		case <-m.stopCh:
			return
		}
	}
}

func (m *SessionManager) reapExpired() {
	now := time.Now()
	var expired []*BrowserSession
	m.mu.Lock()
	for key, sess := range m.sessions {
		sess.mu.Lock()
		idle := now.Sub(sess.LastUsedAt)
		sess.mu.Unlock()
		if idle >= m.cfg.SessionTTL {
			expired = append(expired, sess)
			delete(m.sessions, key)
		}
	}
	m.mu.Unlock()
	for _, sess := range expired {
		m.releaseSession(sess)
	}
}

func (m *SessionManager) releaseSession(sess *BrowserSession) {
	if sess == nil {
		return
	}
	sess.mu.Lock()
	already := sess.released
	sess.released = true
	client := sess.Client
	sess.mu.Unlock()
	if client != nil {
		_ = client.Close()
	}
	if !already {
		select {
		case <-m.sem:
		default:
		}
	}
}

func sessionKey(userID, threadID string) string {
	u := strings.TrimSpace(userID)
	t := strings.TrimSpace(threadID)
	if u == "" {
		u = "anon"
	}
	if t == "" {
		t = "default"
	}
	return u + "::" + t
}
