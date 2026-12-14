package vault

import "sync"

// ProviderRegistry mantém o catálogo declarativo de provedores suportados pelo Vito.
type ProviderRegistry struct {
	mu        sync.RWMutex
	order     []string
	providers map[string]ProviderSpec
}

// NewProviderRegistry inicializa o catálogo com os provedores canônicos do Plano 08/09.
func NewProviderRegistry() *ProviderRegistry {
	r := &ProviderRegistry{
		providers: make(map[string]ProviderSpec),
	}
	for _, spec := range defaultProviderSpecs() {
		r.Register(spec)
	}
	return r
}

// Register adiciona ou atualiza um provedor no catálogo.
func (r *ProviderRegistry) Register(spec ProviderSpec) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.providers[spec.ProviderKey]; !exists {
		r.order = append(r.order, spec.ProviderKey)
	}
	r.providers[spec.ProviderKey] = spec
}

// Get retorna o ProviderSpec pela chave.
func (r *ProviderRegistry) Get(providerKey string) (ProviderSpec, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	spec, ok := r.providers[providerKey]
	return spec, ok
}

// List retorna todos os provedores registrados na ordem declarada.
func (r *ProviderRegistry) List() []ProviderSpec {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]ProviderSpec, 0, len(r.order))
	for _, k := range r.order {
		if spec, ok := r.providers[k]; ok {
			out = append(out, spec)
		}
	}
	return out
}

func defaultProviderSpecs() []ProviderSpec {
	return []ProviderSpec{
		{
			ProviderKey: "telegram",
			DisplayName: "Telegram",
			Category:    "Mensagens",
			Description: "Bot oficial para texto e notas de voz sem risco de bloqueio.",
			AuthMethod:  AuthMethodSecrets,
			Available:   true,
			Fields: []ProviderFieldSpec{
				{Key: "bot_token", Label: "Bot Token (@BotFather)", Type: "password", Required: true, Placeholder: "123456:ABC-DEF...", Secret: true},
				{Key: "owner_chat_id", Label: "Seu Chat ID", Type: "text", Required: true, Placeholder: "Ex.: 987654321"},
				{Key: "webhook_secret", Label: "Webhook Secret (opcional)", Type: "password", Required: false, Placeholder: "Segredo aleatório para validar webhook", Secret: true},
			},
			Instructions: []string{
				"Abra o @BotFather no Telegram e execute /newbot.",
				"Cole o token gerado acima, informe seu owner_chat_id (use @userinfobot) e opcionalmente um webhook_secret.",
			},
		},
		{
			ProviderKey: "notion",
			DisplayName: "Notion",
			Category:    "Projetos",
			Description: "Wikis, bases de conhecimento e atas de reunião.",
			AuthMethod:  AuthMethodSecrets,
			Available:   true,
			MCPPresetURL: "https://mcp.notion.com/mcp",
			HealthCheckURL: "https://api.notion.com/v1/users/me",
			Fields: []ProviderFieldSpec{
				{Key: "api_token", Label: "Internal Integration Secret", Type: "password", Required: true, Placeholder: "secret_...", Secret: true},
			},
			Instructions: []string{
				"Acesse notion.so/my-integrations e crie uma integração interna.",
				"Compartilhe as páginas desejadas com a integração e cole o token.",
			},
		},
		{
			ProviderKey:  "linear",
			DisplayName:  "Linear",
			Category:     "Projetos",
			Description:  "Issues e backlog técnico via servidor MCP oficial.",
			AuthMethod:   AuthMethodSecrets,
			Available:    true,
			MCPPresetURL: "https://mcp.linear.app/mcp",
			Fields: []ProviderFieldSpec{
				{Key: "api_key", Label: "Linear API Key", Type: "password", Required: true, Placeholder: "lin_api_...", Secret: true},
				{Key: "default_team_id", Label: "Team ID padrão (opcional)", Type: "text", Required: false, Placeholder: "ENG"},
			},
			Instructions: []string{
				"Gere uma Personal API Key em Settings › Security & access no Linear.",
			},
		},
		{
			ProviderKey: "slack",
			DisplayName: "Slack",
			Category:    "Mensagens",
			Description: "Menções em tempo real via Socket Mode e Web API.",
			AuthMethod:  AuthMethodSecrets,
			Available:   true,
			HealthCheckURL: "https://slack.com/api/auth.test",
			Fields: []ProviderFieldSpec{
				{Key: "bot_token", Label: "Bot User OAuth Token", Type: "password", Required: true, Placeholder: "xoxb-...", Secret: true},
				{Key: "app_token", Label: "App-Level Token (Socket Mode)", Type: "password", Required: false, Placeholder: "xapp-...", Secret: true},
			},
			Instructions: []string{
				"Crie um Slack App com Socket Mode ativo e copie os tokens xoxb- e xapp-.",
			},
		},
		{
			ProviderKey: "google_maps",
			DisplayName: "Google Maps",
			Category:    "Mapas",
			Description: "Tempo de deslocamento em tempo real e alertas de saída.",
			AuthMethod:  AuthMethodSecrets,
			Available:   true,
			Fields: []ProviderFieldSpec{
				{Key: "api_key", Label: "Google Maps Routes API Key", Type: "password", Required: true, Placeholder: "AIza...", Secret: true},
				{Key: "home_address", Label: "Endereço Casa (opcional)", Type: "text", Required: false, Placeholder: "Av. Paulista, 1000"},
				{Key: "work_address", Label: "Endereço Trabalho (opcional)", Type: "text", Required: false, Placeholder: "Rua Funchal, 200"},
			},
		},
		{
			ProviderKey:   "microsoft",
			DisplayName:   "Microsoft 365 (Outlook)",
			Category:      "Agenda",
			Description:   "Calendário corporativo e e-mails via Microsoft Graph.",
			AuthMethod:    AuthMethodOAuth2,
			Available:     true,
			OAuthAuthURL:  "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
			OAuthTokenURL: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
			OAuthScopes:   []string{"Calendars.ReadWrite", "Mail.Read", "offline_access"},
		},
		{
			ProviderKey: "trello",
			DisplayName: "Trello",
			Category:    "Projetos",
			Description: "Quadros, listas e cartões Kanban.",
			AuthMethod:  AuthMethodSecrets,
			Available:   true,
			HealthCheckURL: "https://api.trello.com/1/members/me",
			Fields: []ProviderFieldSpec{
				{Key: "api_key", Label: "Trello API Key", Type: "password", Required: true, Placeholder: "32 chars", Secret: true},
				{Key: "api_token", Label: "Trello Token", Type: "password", Required: true, Placeholder: "ATTA...", Secret: true},
			},
		},
		{
			ProviderKey: "mcp_custom",
			DisplayName: "Servidor MCP Remoto",
			Category:    "Projetos",
			Description: "Conecte qualquer servidor MCP compatível via HTTPS.",
			AuthMethod:  AuthMethodMCPRemote,
			Available:   true,
			Fields: []ProviderFieldSpec{
				{Key: "display_name", Label: "Nome de exibição", Type: "text", Required: true, Placeholder: "Ex.: GitHub MCP"},
				{Key: "url", Label: "URL do servidor MCP", Type: "url", Required: true, Placeholder: "https://mcp.exemplo.com/mcp"},
				{Key: "auth_header", Label: "Authorization Header (opcional)", Type: "password", Required: false, Placeholder: "Bearer ...", Secret: true},
			},
		},
	}
}
