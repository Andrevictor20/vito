package restengine

// OperationKind define a política de segurança declarativa de cada operação REST.
type OperationKind string

const (
	KindRead      OperationKind = "read"
	KindWrite     OperationKind = "write"
	KindAlwaysAsk OperationKind = "always_ask"
)

// CredentialBinding descreve como o segredo do Vault é injetado na chamada HTTP.
type CredentialBinding struct {
	Type                string `json:"type"` // "bearer" | "header" | "query" | "query_pair" | "basic"
	SecretKey           string `json:"secret_key"`
	HeaderName          string `json:"header_name,omitempty"`
	QueryParam          string `json:"query_param,omitempty"`
	SecondarySecretKey  string `json:"secondary_secret_key,omitempty"`
	SecondaryQueryParam string `json:"secondary_query_param,omitempty"`
}

// OperationSpec descreve uma operação HTTP declarativa no manifesto JSON.
type OperationSpec struct {
	Name                string            `json:"name"`
	Description         string            `json:"description"`
	Method              string            `json:"method"`
	Path                string            `json:"path"`
	Kind                OperationKind     `json:"kind"`
	Headers             map[string]string `json:"headers,omitempty"`
	QueryParams         map[string]string `json:"query_params,omitempty"`
	BodyTemplate        string            `json:"body_template,omitempty"`
	JSONSchema          map[string]any    `json:"json_schema,omitempty"`
	ResponseExtractPath string            `json:"response_extract_path,omitempty"`
	BotActionKey        string            `json:"bot_action_key,omitempty"`
	BotLabel            string            `json:"bot_label,omitempty"`
}

// ConnectorManifest representa um arquivo JSON em backend/internal/catalog/connectors/*.json.
type ConnectorManifest struct {
	ProviderKey string            `json:"provider_key"`
	ToolsetName string            `json:"toolset_name"`
	DisplayName string            `json:"display_name"`
	BaseURL     string            `json:"base_url"`
	Headers     map[string]string `json:"headers,omitempty"`
	Auth        CredentialBinding `json:"auth"`
	Operations  []OperationSpec   `json:"operations"`
}
