package config

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// Config armazena as configurações do ambiente do servidor Vito.
type Config struct {
	Port                         string
	Environment                  string
	DBPath                       string
	JWTSecret                    string
	DataEncryptionKey            string
	GeminiAPIKey                 string
	GeminiModel                  string
	GeminiFastModel              string
	GeminiReasoningModel         string
	OpenRouterAPIKey             string
	OpenRouterModel              string
	GroqAPIKey                   string
	GroqModel                    string
	FreeAIAPIKey                 string
	FreeAIModel                  string
	MistralAPIKey                string
	MistralModel                 string
	GoogleClientID               string
	GoogleClientSecret           string
	GoogleRedirectURL            string
	MicrosoftClientID            string
	MicrosoftClientSecret        string
	CloudflareShortenerURL       string
	CloudflareShortenerToken     string
	CloudflareAIGatewayURL       string
	CloudflareAIGatewayToken     string
	R2AccountID                  string
	R2Bucket                     string
	R2AccessKeyID                string
	R2SecretAccessKey            string
	ShortIoAPIKey                string
	ShortIoDomain                string
	TurnstileSecretKey           string
	TurnstileSiteKey             string
	PublicBaseURL                string
	CorsAllowedOrigins           string
	SMTPHost                     string
	SMTPPort                     int
	SMTPUser                     string
	SMTPPassword                 string
	SMTPFrom                     string
	WhatsmeowDBPath              string
	WhatsAppContextScope         string
	WhatsAppContextWindowSize    int
	WhatsAppContextRetentionDays int
	WhatsAppContextMaxAgeDays    int
	WhatsAppBackfillLookbackDays int
	WhatsAppBackfillMaxMessages  int
	WhatsAppContextDebugLog      bool
	WhatsAppBackfillEnabled      bool
	// Enriquecimento de mídia do histórico (áudio/imagem que já passaram).
	WhatsAppMediaEnrichEnabled     bool
	WhatsAppMediaEnrichPerCycle    int
	WhatsAppMediaEnrichIntervalMin int
	WhatsAppMediaMaxAgeDays        int
	WhatsAppMediaVisionModel       string
	// Síntese de fala neural (Edge-TTS pt-BR).
	TTSVoice    string
	TTSCacheDir string
	// Metabuscador SearXNG
	SearXNGURL string
	// Browser CDP agnóstico (Obscura, Lightpanda ou remoto BYOK)
	BrowserCDPURL   string
	BrowserCDPToken string
	// Segredo compartilhado opcional para autenticar webhooks inbound da Pluggy.
	PluggyWebhookSecret string
	// Composio (Integrações OAuth / MCP Tool Router)
	ComposioAPIKey        string
	ComposioWebhookSecret string
	// Mapas / Trânsito preditivo (chaves únicas do servidor)
	TomTomAPIKey     string
	GoogleMapsAPIKey string
}

// Load carrega a configuração a partir de variáveis de ambiente com fallbacks seguros.
func Load() *Config {
	loadEnvFile(".env", "../.env", "./backend/.env")

	port := os.Getenv("PORT")
	if port == "" {
		port = "8180"
	}

	env := os.Getenv("APP_ENV")
	if env == "" {
		env = "development"
	}

	dbPath := os.Getenv("DB_PATH")
	if dbPath == "" {
		dbPath = "./data/vito.db"
	}

	jwtSecret := os.Getenv("JWT_SECRET")
	if jwtSecret == "" {
		jwtSecret = "vito-development-secret-change-in-production-12345"
	}

	geminiKey := os.Getenv("GEMINI_API_KEY")
	if geminiKey == "" {
		geminiKey = os.Getenv("GOOGLE_AI_API_KEY")
	}

	geminiModel := os.Getenv("GEMINI_MODEL")
	if geminiModel == "" {
		geminiModel = "gemini-3.5-flash-lite"
	}
	geminiFastModel := os.Getenv("GEMINI_FAST_MODEL")
	if geminiFastModel == "" {
		geminiFastModel = geminiModel
	}
	geminiReasoningModel := os.Getenv("GEMINI_REASONING_MODEL")
	if geminiReasoningModel == "" {
		geminiReasoningModel = "gemini-3.5-flash-lite"
	}

	// Modelos de fallback via env (bug §8.7/8): sem IDs hardcoded inválidos.
	// Default Groq: qwen/qwen3.8-27b (alta capacidade em JSON, multilingue pt-BR e tier livre).
	groqModel := os.Getenv("GROQ_MODEL")
	if groqModel == "" {
		groqModel = "llama-3.3-70b-versatile"
	}
	openRouterModel := os.Getenv("OPENROUTER_MODEL")
	if openRouterModel == "" {
		openRouterModel = "meta-llama/llama-3.3-70b-instruct:free"
	}
	freeAIModel := os.Getenv("FREEAI_MODEL")
	if freeAIModel == "" {
		freeAIModel = "auto/chat:free"
	}
	mistralModel := os.Getenv("MISTRAL_MODEL")
	if mistralModel == "" {
		mistralModel = "ministral-8b-latest"
	}

	dataKey := os.Getenv("DATA_ENCRYPTION_KEY")
	if dataKey == "" {
		dataKey = jwtSecret
	}

	googleRedirectURL := os.Getenv("GOOGLE_REDIRECT_URL")
	if googleRedirectURL == "" {
		googleRedirectURL = "https://vito.rasppi.cloud/api/v1/auth/google/callback"
	}

	shortIoKey := os.Getenv("SHORTIO_API_KEY")
	if shortIoKey == "" {
		shortIoKey = os.Getenv("SHORT_IO_API_KEY")
	}

	shortIoDomain := os.Getenv("SHORTIO_DOMAIN")
	if shortIoDomain == "" {
		shortIoDomain = os.Getenv("SHORT_IO_DOMAIN")
	}

	smtpPort := 587
	if pStr := os.Getenv("SMTP_PORT"); pStr != "" {
		if pVal, err := strconv.Atoi(pStr); err == nil && pVal > 0 {
			smtpPort = pVal
		}
	}
	smtpPass := strings.ReplaceAll(os.Getenv("SMTP_PASS"), " ", "")
	smtpFrom := os.Getenv("SMTP_FROM")
	if smtpFrom == "" && os.Getenv("SMTP_USER") != "" {
		smtpFrom = fmt.Sprintf("Vito Assistente <%s>", os.Getenv("SMTP_USER"))
	}

	return &Config{
		Port:                         port,
		Environment:                  env,
		DBPath:                       dbPath,
		JWTSecret:                    jwtSecret,
		DataEncryptionKey:            dataKey,
		GeminiAPIKey:                 geminiKey,
		GeminiModel:                  geminiModel,
		GeminiFastModel:              geminiFastModel,
		GeminiReasoningModel:         geminiReasoningModel,
		OpenRouterAPIKey:             os.Getenv("OPENROUTER_API_KEY"),
		OpenRouterModel:              openRouterModel,
		GroqAPIKey:                   os.Getenv("GROQ_API_KEY"),
		GroqModel:                    groqModel,
		FreeAIAPIKey:                 os.Getenv("FREEAI_API_KEY"),
		FreeAIModel:                  freeAIModel,
		MistralAPIKey:                os.Getenv("MISTRAL_API_KEY"),
		MistralModel:                 mistralModel,
		GoogleClientID:               os.Getenv("GOOGLE_CLIENT_ID"),
		GoogleClientSecret:           os.Getenv("GOOGLE_CLIENT_SECRET"),
		GoogleRedirectURL:            googleRedirectURL,
		MicrosoftClientID:            os.Getenv("MICROSOFT_CLIENT_ID"),
		MicrosoftClientSecret:        os.Getenv("MICROSOFT_CLIENT_SECRET"),
		CloudflareShortenerURL:       strings.TrimSpace(os.Getenv("CLOUDFLARE_SHORTENER_URL")),
		CloudflareShortenerToken:     strings.TrimSpace(os.Getenv("CLOUDFLARE_SHORTENER_TOKEN")),
		CloudflareAIGatewayURL:       strings.TrimRight(strings.TrimSpace(os.Getenv("CLOUDFLARE_AI_GATEWAY_URL")), "/"),
		CloudflareAIGatewayToken:     strings.TrimSpace(os.Getenv("CLOUDFLARE_AI_GATEWAY_TOKEN")),
		R2AccountID:                  strings.TrimSpace(os.Getenv("R2_ACCOUNT_ID")),
		R2Bucket:                     getEnvOrDefault("R2_BUCKET", "vito-backups"),
		R2AccessKeyID:                strings.TrimSpace(os.Getenv("R2_ACCESS_KEY_ID")),
		R2SecretAccessKey:            strings.TrimSpace(os.Getenv("R2_SECRET_ACCESS_KEY")),
		ShortIoAPIKey:                shortIoKey,
		ShortIoDomain:                shortIoDomain,
		TurnstileSecretKey:           os.Getenv("CLOUDFLARE_TURNSTILE_SECRET_KEY"),
		TurnstileSiteKey:             strings.TrimSpace(os.Getenv("CLOUDFLARE_TURNSTILE_SITE_KEY")),
		PublicBaseURL:                getEnvOrDefault("PUBLIC_BASE_URL", "https://vito.rasppi.cloud"),
		CorsAllowedOrigins:           os.Getenv("CORS_ALLOWED_ORIGINS"),
		SMTPHost:                     os.Getenv("SMTP_HOST"),
		SMTPPort:                     smtpPort,
		SMTPUser:                     os.Getenv("SMTP_USER"),
		SMTPPassword:                 smtpPass,
		SMTPFrom:                     smtpFrom,
		WhatsmeowDBPath:              resolveWhatsmeowDBPath(dbPath, os.Getenv("WHATSMEOW_DB_PATH")),
		WhatsAppContextScope:         getEnvOrDefault("WHATSAPP_CONTEXT_SCOPE_DEFAULT", "all"),
		WhatsAppContextWindowSize:    getEnvIntDefault("WHATSAPP_CONTEXT_WINDOW_DEFAULT", 12),
		WhatsAppContextRetentionDays: getEnvIntDefault("WHATSAPP_CONTEXT_RETENTION_DAYS", 90),
		// A janela de contexto precisa enxergar pelo menos o mesmo período que o
		// backfill importa (30 dias); senão o histórico importado é filtrado
		// fora e o Vito "não sabe" de nada.
		WhatsAppContextMaxAgeDays: getEnvIntDefault("WHATSAPP_CONTEXT_MAX_AGE_DAYS", 90),
		// O backfill busca as mensagens MAIS RECENTES (ordem desc). Com 90 dias de
		// histórico, 300 mensagens não cobririam o período: precisa paginar fundo.
		WhatsAppBackfillLookbackDays: getEnvIntDefault("WHATSAPP_BACKFILL_LOOKBACK_DAYS", 90),
		WhatsAppBackfillMaxMessages:  getEnvIntDefault("WHATSAPP_BACKFILL_MAX_MESSAGES", 2000),
		// O conteúdo da janela pode conter dados sensíveis: o log é opt-in.
		WhatsAppContextDebugLog: getEnvBoolDefault("WHATSAPP_CONTEXT_DEBUG_LOG", false),
		WhatsAppBackfillEnabled: getEnvBoolDefault("WHATSAPP_BACKFILL_ENABLED", true),
		// Enriquecimento de mídia: o Vito passa a ler áudio e imagem das
		// mensagens que JÁ PASSARAM. O teto por ciclo é o que segura o custo
		// (a visão consome cota do provedor).
		WhatsAppMediaEnrichEnabled:     getEnvBoolDefault("WHATSAPP_MEDIA_ENRICH_ENABLED", true),
		WhatsAppMediaEnrichPerCycle:    getEnvIntDefault("WHATSAPP_MEDIA_ENRICH_PER_CYCLE", 3),
		WhatsAppMediaEnrichIntervalMin: getEnvIntDefault("WHATSAPP_MEDIA_ENRICH_INTERVAL_MIN", 15),
		WhatsAppMediaMaxAgeDays:        getEnvIntDefault("WHATSAPP_MEDIA_MAX_AGE_DAYS", 90),
		// Visão via OpenRouter: cota separada da do Google AI Studio (que é
		// compartilhada por todos os modelos do Gemini e é o gargalo do chat).
		WhatsAppMediaVisionModel: getEnvOrDefault("WHATSAPP_MEDIA_VISION_MODEL", "google/gemini-3.5-flash-lite"),
		// Síntese de fala neural (Gemini TTS com voz nativa Puck por padrão).
		TTSVoice:              getEnvOrDefault("TTS_VOICE", "Puck"),
		TTSCacheDir:           getEnvOrDefault("TTS_CACHE_DIR", "./data/tts_cache"),
		SearXNGURL:            getEnvOrDefault("SEARXNG_URL", "http://127.0.0.1:8185"),
		BrowserCDPURL:         strings.TrimSpace(os.Getenv("BROWSER_CDP_URL")),
		BrowserCDPToken:       strings.TrimSpace(os.Getenv("BROWSER_CDP_TOKEN")),
		PluggyWebhookSecret:   strings.TrimSpace(os.Getenv("PLUGGY_WEBHOOK_SECRET")),
		ComposioAPIKey:        strings.TrimSpace(os.Getenv("COMPOSIO_API_KEY")),
		ComposioWebhookSecret: strings.TrimSpace(os.Getenv("COMPOSIO_WEBHOOK_SECRET")),
		TomTomAPIKey:          strings.TrimSpace(os.Getenv("TOMTOM_API_KEY")),
		GoogleMapsAPIKey:      strings.TrimSpace(os.Getenv("GOOGLE_MAPS_API_KEY")),
	}
}

func getEnvIntDefault(key string, fallback int) int {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return parsed
}

func getEnvBoolDefault(key string, fallback bool) bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(key))) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}

func getEnvOrDefault(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func resolveWhatsmeowDBPath(dbPath, explicit string) string {
	if v := strings.TrimSpace(explicit); v != "" {
		return v
	}
	if strings.TrimSpace(dbPath) == ":memory:" {
		return ":memory:"
	}
	dir := filepath.Dir(strings.TrimSpace(dbPath))
	if dir == "" || dir == "." {
		return "./data/whatsmeow.db"
	}
	return filepath.Join(dir, "whatsmeow.db")
}

// AllowedOrigins resolve as origens CORS: env explícito, PublicBaseURL em produção, * em development.
func (c *Config) AllowedOrigins() []string {
	if strings.TrimSpace(c.CorsAllowedOrigins) != "" {
		var out []string
		for _, o := range strings.Split(c.CorsAllowedOrigins, ",") {
			if trimmed := strings.TrimSpace(o); trimmed != "" {
				out = append(out, trimmed)
			}
		}
		if len(out) > 0 {
			return out
		}
	}
	if !strings.EqualFold(c.Environment, "production") {
		return []string{"*"}
	}
	if strings.TrimSpace(c.PublicBaseURL) != "" {
		return []string{strings.TrimSpace(c.PublicBaseURL)}
	}
	return []string{}
}

// Validate verifica a integridade de segurança da configuração, impedindo que segredos fracos sejam usados em produção.
func (c *Config) Validate() error {
	if strings.EqualFold(c.Environment, "production") {
		if c.JWTSecret == "vito-development-secret-change-in-production-12345" || len(c.JWTSecret) < 32 {
			return errors.New("em ambiente de produção (APP_ENV=production), JWT_SECRET deve ser configurado com no mínimo 32 caracteres seguros")
		}
		if strings.TrimSpace(c.DataEncryptionKey) == "" || len(c.DataEncryptionKey) < 32 {
			return errors.New("em ambiente de produção (APP_ENV=production), DATA_ENCRYPTION_KEY deve ser configurado com no mínimo 32 caracteres seguros")
		}
	}
	return nil
}

func loadEnvFile(paths ...string) {
	for _, p := range paths {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		lines := strings.Split(string(data), "\n")
		for _, line := range lines {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			parts := strings.SplitN(line, "=", 2)
			if len(parts) == 2 {
				key := strings.TrimSpace(parts[0])
				val := strings.TrimSpace(parts[1])
				val = strings.Trim(val, `"'`)
				if os.Getenv(key) == "" {
					_ = os.Setenv(key, val)
				}
			}
		}
		break
	}
}
