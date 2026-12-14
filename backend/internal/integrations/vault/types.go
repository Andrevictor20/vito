package vault

import "time"

// AuthMethod define o mecanismo de autenticação suportado por um provedor no cofre.
type AuthMethod string

const (
	AuthMethodOAuth2    AuthMethod = "oauth2"
	AuthMethodSecrets   AuthMethod = "secrets"
	AuthMethodMCPOAuth  AuthMethod = "mcp_oauth"
	AuthMethodMCPRemote AuthMethod = "mcp_remote"
)

// ProviderFieldSpec descreve um campo renderizado dinamicamente pelo GenericConnectSheet.
type ProviderFieldSpec struct {
	Key         string   `json:"key"`
	Label       string   `json:"label"`
	Type        string   `json:"type"` // "text" | "password" | "url" | "select"
	Required    bool     `json:"required"`
	Placeholder string   `json:"placeholder,omitempty"`
	Help        string   `json:"help,omitempty"`
	Secret      bool     `json:"secret,omitempty"`
	Options     []string `json:"options,omitempty"`
}

// ProviderSpec descreve um provedor de integração registrável no cofre.
type ProviderSpec struct {
	ProviderKey    string              `json:"provider_key"`
	DisplayName    string              `json:"display_name"`
	Category       string              `json:"category"`
	Description    string              `json:"description"`
	AuthMethod     AuthMethod          `json:"auth_method"`
	Fields         []ProviderFieldSpec `json:"fields,omitempty"`
	Instructions   []string            `json:"instructions,omitempty"`
	OAuthAuthURL   string              `json:"oauth_auth_url,omitempty"`
	OAuthTokenURL  string              `json:"oauth_token_url,omitempty"`
	OAuthScopes    []string            `json:"oauth_scopes,omitempty"`
	MCPPresetURL   string              `json:"mcp_preset_url,omitempty"`
	HealthCheckURL string              `json:"health_check_url,omitempty"`
	Available      bool                `json:"available"`
}

// ProviderStatusView combina o ProviderSpec com o estado de conexão do usuário autenticado.
type ProviderStatusView struct {
	ProviderSpec
	Connected    bool           `json:"connected"`
	AccountID    string         `json:"account_id,omitempty"`
	AccountLabel string         `json:"account_label,omitempty"`
	HealthStatus string         `json:"health_status,omitempty"`
	Metadata     map[string]any `json:"metadata,omitempty"`
}

// AccountRecord representa uma conta conectada em integration_accounts.
// CredentialsEnc nunca é serializado em respostas JSON.
type AccountRecord struct {
	ID             string         `json:"id"`
	UserID         string         `json:"user_id"`
	ProviderKey    string         `json:"provider_key"`
	AuthMethod     AuthMethod     `json:"auth_method"`
	Label          string         `json:"label"`
	CredentialsEnc string         `json:"-"`
	MetadataJSON   string         `json:"-"`
	Metadata       map[string]any `json:"metadata,omitempty"`
	ExpiresAt      *time.Time     `json:"expires_at,omitempty"`
	HealthStatus   string         `json:"health_status"`
	LastCheckedAt  *time.Time     `json:"last_checked_at,omitempty"`
	IsActive       bool           `json:"is_active"`
	CreatedAt      time.Time      `json:"created_at"`
	UpdatedAt      time.Time      `json:"updated_at"`
}

// SaveSecretAccountInput encapsula o cadastro/atualização de credenciais secretas.
type SaveSecretAccountInput struct {
	ProviderKey string            `json:"provider_key"`
	AuthMethod  AuthMethod        `json:"auth_method,omitempty"`
	Label       string            `json:"label"`
	Secrets     map[string]string `json:"secrets"`
	Metadata    map[string]any    `json:"metadata,omitempty"`
	ExpiresAt   *time.Time        `json:"expires_at,omitempty"`
}

// MCPServerRecord representa um servidor MCP remoto cadastrado pelo usuário.
type MCPServerRecord struct {
	ID              string    `json:"id"`
	UserID          string    `json:"user_id"`
	Slug            string    `json:"slug"`
	DisplayName     string    `json:"display_name"`
	URL             string    `json:"url"`
	AccountID       string    `json:"account_id,omitempty"`
	CachedToolsJSON string    `json:"cached_tools_json"`
	IsActive        bool      `json:"is_active"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

// RegisterMCPServerInput encapsula o payload de cadastro de servidor MCP remoto.
type RegisterMCPServerInput struct {
	Slug        string `json:"slug"`
	DisplayName string `json:"display_name"`
	URL         string `json:"url"`
	AccountID   string `json:"account_id,omitempty"`
	AuthHeader  string `json:"auth_header,omitempty"`
}
