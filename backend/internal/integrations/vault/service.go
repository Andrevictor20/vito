package vault

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"net/http"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/search"
	"github.com/andrevmp/vito/backend/internal/platform/crypto"
	"github.com/google/uuid"
)

var (
	ErrProviderNotFound  = errors.New("provedor de integração não encontrado")
	ErrInvalidOAuthState = errors.New("state OAuth inválido ou expirado")
)

// ProviderHealthChecker executa validação real de saúde de credenciais de um provedor.
type ProviderHealthChecker func(ctx context.Context, userID string, creds map[string]string) error

// BeforeDeleteHook executa limpeza best-effort antes de excluir uma conta do cofre.
type BeforeDeleteHook func(ctx context.Context, userID string, creds map[string]string)

// VaultService gerencia contas cifradas, fluxo OAuth genérico, health check e servidores MCP.
type VaultService struct {
	repo              *VaultRepository
	registry          *ProviderRegistry
	encryptionKey     string
	httpClient        *http.Client
	oauthClients      map[string]OAuthClientCredentials
	healthCheckers    map[string]ProviderHealthChecker
	beforeDeleteHooks map[string]BeforeDeleteHook
}

// NewVaultService cria o serviço de cofre de integrações.
func NewVaultService(repo *VaultRepository, registry *ProviderRegistry, encryptionKey string) *VaultService {
	if registry == nil {
		registry = NewProviderRegistry()
	}
	return &VaultService{
		repo:              repo,
		registry:          registry,
		encryptionKey:     encryptionKey,
		httpClient:        httpx.ClientWithTimeout(10 * time.Second),
		oauthClients:      make(map[string]OAuthClientCredentials),
		healthCheckers:    make(map[string]ProviderHealthChecker),
		beforeDeleteHooks: make(map[string]BeforeDeleteHook),
	}
}

// SetProviderHealthChecker registra um validador customizado de saúde para o provedor.
func (s *VaultService) SetProviderHealthChecker(providerKey string, fn ProviderHealthChecker) {
	if strings.TrimSpace(providerKey) == "" || fn == nil {
		return
	}
	s.healthCheckers[strings.TrimSpace(providerKey)] = fn
}

// SetBeforeDeleteHook registra um hook de limpeza best-effort antes da exclusão de uma conta.
func (s *VaultService) SetBeforeDeleteHook(providerKey string, fn BeforeDeleteHook) {
	if strings.TrimSpace(providerKey) == "" || fn == nil {
		return
	}
	s.beforeDeleteHooks[strings.TrimSpace(providerKey)] = fn
}

// ListProvidersWithStatus retorna o catálogo enriquecido com o status de conexão do usuário.
func (s *VaultService) ListProvidersWithStatus(ctx context.Context, userID string) ([]ProviderStatusView, error) {
	specs := s.registry.List()
	accounts, err := s.repo.ListAccounts(ctx, userID)
	if err != nil {
		return nil, err
	}
	byProvider := make(map[string]AccountRecord, len(accounts))
	for _, a := range accounts {
		if _, exists := byProvider[a.ProviderKey]; !exists {
			byProvider[a.ProviderKey] = a
		}
	}

	out := make([]ProviderStatusView, 0, len(specs))
	for _, spec := range specs {
		view := ProviderStatusView{ProviderSpec: spec}
		if acc, ok := byProvider[spec.ProviderKey]; ok {
			view.Connected = true
			view.AccountID = acc.ID
			view.AccountLabel = acc.Label
			view.HealthStatus = acc.HealthStatus
			view.Metadata = acc.Metadata
		}
		out = append(out, view)
	}
	return out, nil
}

// ListAccounts lista as contas ativas do usuário sem expor segredos.
func (s *VaultService) ListAccounts(ctx context.Context, userID string) ([]AccountRecord, error) {
	return s.repo.ListAccounts(ctx, userID)
}

// SaveSecretAccount cifra e persiste uma conta baseada em segredos/tokens.
func (s *VaultService) SaveSecretAccount(ctx context.Context, userID string, in SaveSecretAccountInput) (*AccountRecord, error) {
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(in.ProviderKey) == "" {
		return nil, fmt.Errorf("user_id e provider_key são obrigatórios")
	}
	if len(in.Secrets) == 0 {
		return nil, fmt.Errorf("ao menos uma credencial é obrigatória")
	}

	rawSecrets, err := json.Marshal(in.Secrets)
	if err != nil {
		return nil, err
	}
	enc, err := crypto.Encrypt(string(rawSecrets), s.encryptionKey)
	if err != nil {
		return nil, fmt.Errorf("falha ao cifrar credenciais: %w", err)
	}

	method := in.AuthMethod
	if method == "" {
		method = AuthMethodSecrets
	}
	metaJSON := "{}"
	if len(in.Metadata) > 0 {
		b, _ := json.Marshal(in.Metadata)
		metaJSON = string(b)
	}

	rec := &AccountRecord{
		ID:             uuid.NewString(),
		UserID:         userID,
		ProviderKey:    strings.TrimSpace(in.ProviderKey),
		AuthMethod:     method,
		Label:          strings.TrimSpace(in.Label),
		CredentialsEnc: enc,
		MetadataJSON:   metaJSON,
		Metadata:       in.Metadata,
		ExpiresAt:      in.ExpiresAt,
		HealthStatus:   "active",
		IsActive:       true,
	}
	if err := s.repo.UpsertAccount(ctx, rec); err != nil {
		return nil, err
	}
	return rec, nil
}

// GetDecryptedCredentials retorna os segredos em memória exclusivamente para uso interno dos conectores,
// renovando automaticamente tokens OAuth2 próximos do vencimento quando houver refresh_token.
func (s *VaultService) GetDecryptedCredentials(ctx context.Context, userID, providerKey string) (map[string]string, error) {
	acc, err := s.repo.GetActiveAccountByProvider(ctx, userID, providerKey)
	if err != nil {
		return nil, err
	}
	creds, err := s.decryptAccountCredentials(acc)
	if err != nil {
		return nil, err
	}
	return s.ensureValidOAuthToken(ctx, acc, creds)
}

// GetDecryptedCredentialsByAccountID retorna credenciais decifradas de uma conta específica garantindo isolamento por userID.
func (s *VaultService) GetDecryptedCredentialsByAccountID(ctx context.Context, accountID, userID string) (map[string]string, error) {
	acc, err := s.repo.GetAccountByID(ctx, accountID, userID)
	if err != nil {
		return nil, err
	}
	creds, err := s.decryptAccountCredentials(acc)
	if err != nil {
		return nil, err
	}
	return s.ensureValidOAuthToken(ctx, acc, creds)
}

// ActiveProviderCredentials carrega credenciais decifradas de todas as contas ativas de um provedor (uso interno de listeners inbound).
type ActiveProviderCredentials struct {
	UserID  string
	Account AccountRecord
	Secrets map[string]string
}

// ListActiveCredentialsByProvider lista contas ativas e seus segredos decifrados exclusivamente em memória para listeners inbound.
func (s *VaultService) ListActiveCredentialsByProvider(ctx context.Context, providerKey string) ([]ActiveProviderCredentials, error) {
	accounts, err := s.repo.ListActiveAccountsByProvider(ctx, providerKey)
	if err != nil {
		return nil, err
	}
	out := make([]ActiveProviderCredentials, 0, len(accounts))
	for _, acc := range accounts {
		creds, decErr := s.decryptAccountCredentials(&acc)
		if decErr != nil {
			continue
		}
		out = append(out, ActiveProviderCredentials{
			UserID:  acc.UserID,
			Account: acc,
			Secrets: creds,
		})
	}
	return out, nil
}

func (s *VaultService) decryptAccountCredentials(acc *AccountRecord) (map[string]string, error) {
	plain, err := crypto.Decrypt(acc.CredentialsEnc, s.encryptionKey)
	if err != nil {
		return nil, fmt.Errorf("falha ao decifrar credenciais do cofre: %w", err)
	}
	var creds map[string]string
	if err := json.Unmarshal([]byte(plain), &creds); err != nil {
		return nil, fmt.Errorf("formato de credenciais inválido no cofre: %w", err)
	}
	return creds, nil
}

// DeleteAccount executa limpeza prévia (se registrada) e remove uma conta pertencente ao usuário.
func (s *VaultService) DeleteAccount(ctx context.Context, accountID, userID string) error {
	if len(s.beforeDeleteHooks) > 0 {
		if acc, err := s.repo.GetAccountByID(ctx, accountID, userID); err == nil && acc != nil {
			if hook, ok := s.beforeDeleteHooks[acc.ProviderKey]; ok && hook != nil {
				if creds, decErr := s.decryptAccountCredentials(acc); decErr == nil {
					hook(ctx, userID, creds)
				}
			}
		}
	}
	return s.repo.DeleteAccount(ctx, accountID, userID)
}

// TestAccountHealth verifica conectividade da conta (ou valida presença de credenciais quando não há endpoint de ping).
func (s *VaultService) TestAccountHealth(ctx context.Context, accountID, userID string) (string, error) {
	acc, err := s.repo.GetAccountByID(ctx, accountID, userID)
	if err != nil {
		return "", err
	}
	creds, err := s.decryptAccountCredentials(acc)
	if err != nil || len(creds) == 0 {
		_ = s.repo.UpdateHealthStatus(ctx, accountID, userID, "error")
		return "error", fmt.Errorf("credenciais inválidas ou vazias")
	}

	if checker, ok := s.healthCheckers[acc.ProviderKey]; ok && checker != nil {
		if checkErr := checker(ctx, userID, creds); checkErr != nil {
			_ = s.repo.UpdateHealthStatus(ctx, accountID, userID, "error")
			return "error", checkErr
		}
		_ = s.repo.UpdateHealthStatus(ctx, accountID, userID, "active")
		return "active", nil
	}

	spec, hasSpec := s.registry.Get(acc.ProviderKey)
	if hasSpec && spec.HealthCheckURL != "" {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, spec.HealthCheckURL, nil)
		if err == nil {
			if tok := creds["api_token"]; tok != "" {
				req.Header.Set("Authorization", "Bearer "+tok)
			} else if botTok := creds["bot_token"]; botTok != "" {
				req.Header.Set("Authorization", "Bearer "+botTok)
			}
			if acc.ProviderKey == "notion" {
				req.Header.Set("Notion-Version", "2022-06-28")
			}
			resp, doErr := s.httpClient.Do(req)
			if doErr != nil || resp.StatusCode >= 400 {
				if resp != nil {
					_ = resp.Body.Close()
				}
				_ = s.repo.UpdateHealthStatus(ctx, accountID, userID, "error")
				return "error", fmt.Errorf("health check retornou falha para %s", acc.ProviderKey)
			}
			_ = resp.Body.Close()
		}
	}

	_ = s.repo.UpdateHealthStatus(ctx, accountID, userID, "active")
	return "active", nil
}

// RegisterMCPServer valida a URL contra SSRF (ValidateSafeURL) e registra o servidor MCP no SQLite.
func (s *VaultService) RegisterMCPServer(ctx context.Context, userID string, in RegisterMCPServerInput) (*MCPServerRecord, error) {
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(in.Slug) == "" || strings.TrimSpace(in.URL) == "" {
		return nil, fmt.Errorf("slug e url são obrigatórios")
	}
	if _, err := search.ValidateSafeURL(in.URL); err != nil {
		return nil, fmt.Errorf("url MCP recusada pela proteção anti-SSRF: %w", err)
	}

	accountID := strings.TrimSpace(in.AccountID)
	if strings.TrimSpace(in.AuthHeader) != "" && accountID == "" {
		acc, err := s.SaveSecretAccount(ctx, userID, SaveSecretAccountInput{
			ProviderKey: "mcp:" + strings.TrimSpace(in.Slug),
			AuthMethod:  AuthMethodMCPRemote,
			Label:       strings.TrimSpace(in.DisplayName),
			Secrets:     map[string]string{"auth_header": strings.TrimSpace(in.AuthHeader)},
		})
		if err != nil {
			return nil, err
		}
		accountID = acc.ID
	}

	rec := &MCPServerRecord{
		ID:              uuid.NewString(),
		UserID:          userID,
		Slug:            strings.TrimSpace(in.Slug),
		DisplayName:     strings.TrimSpace(in.DisplayName),
		URL:             strings.TrimSpace(in.URL),
		AccountID:       accountID,
		CachedToolsJSON: "[]",
		IsActive:        true,
	}
	if rec.DisplayName == "" {
		rec.DisplayName = rec.Slug
	}
	if err := s.repo.UpsertMCPServer(ctx, rec); err != nil {
		return nil, err
	}
	return rec, nil
}

// ListMCPServers lista os servidores MCP cadastrados para o usuário.
func (s *VaultService) ListMCPServers(ctx context.Context, userID string) ([]MCPServerRecord, error) {
	return s.repo.ListMCPServers(ctx, userID)
}

// DeleteMCPServer remove um servidor MCP pertencente ao usuário.
func (s *VaultService) DeleteMCPServer(ctx context.Context, id, userID string) error {
	return s.repo.DeleteMCPServer(ctx, id, userID)
}
