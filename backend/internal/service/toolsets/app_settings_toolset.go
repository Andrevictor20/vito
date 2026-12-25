package toolsets

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/google/uuid"
)

// AppSettingsToolset expõe configurações internas do aplicativo controláveis pelo chat.
// Ações de servidor (alias do WhatsApp, preferências de IA) são persistidas diretamente;
// ações visuais/OAuth (tema, conectar/desconectar apps, abrir tela) retornam cards de ação segura.
// NotificationPreferencesRepo define o contrato mínimo para ler/gravar categorias de notificação.
type NotificationPreferencesRepo interface {
	GetPreferences(ctx context.Context, userID string) (*domain.NotificationPreferences, error)
	UpsertPreferences(ctx context.Context, p *domain.NotificationPreferences) error
}

type AppSettingsToolset struct {
	aiSettingsRepo domain.AISettingsRepository
	waRepo         domain.WhatsAppRepository
	notifRepo      NotificationPreferencesRepo
	complianceRepo domain.StoreComplianceRepository
}

// NewAppSettingsToolset cria uma instância do toolset de configurações internas do app.
func NewAppSettingsToolset(aiSettingsRepo domain.AISettingsRepository, waRepo domain.WhatsAppRepository) *AppSettingsToolset {
	return &AppSettingsToolset{
		aiSettingsRepo: aiSettingsRepo,
		waRepo:         waRepo,
	}
}

// SetNotificationRepo injeta o repositório de preferências de notificação.
func (t *AppSettingsToolset) SetNotificationRepo(repo NotificationPreferencesRepo) {
	t.notifRepo = repo
}

// SetComplianceRepo injeta o repositório de privacidade e conformidade LGPD.
func (t *AppSettingsToolset) SetComplianceRepo(repo domain.StoreComplianceRepository) {
	t.complianceRepo = repo
}

func (t *AppSettingsToolset) Name() domain.ToolsetName {
	return domain.ToolsetAppSettings
}

func (t *AppSettingsToolset) Description() string {
	return "Controla configurações internas do Vito pelo chat: mudar tema, alterar @alias do WhatsApp, preferências de IA (autonomia, tamanho, emojis, estilo, voz), categorias de notificação, chaves de privacidade, exportação de dados LGPD, conectar/desconectar integrações e abrir telas."
}

func (t *AppSettingsToolset) IsWriteOperation(op string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	preview := make(map[string]any)
	_ = json.Unmarshal(rawParams, &preview)
	switch op {
	case "disconnect_integration":
		return true, true, preview
	case "set_whatsapp_alias", "set_ai_settings", "set_notification_pref", "set_privacy_setting":
		return true, false, preview
	default:
		return false, false, preview
	}
}

func (t *AppSettingsToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, op string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var params struct {
		Theme  string `json:"theme"`
		Alias  string `json:"alias"`
		AppID  string `json:"app_id"`
		Screen string `json:"screen"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	if res, err := t.executeExtra(ctx, execCtx, op, rawParams); res != nil || err != nil {
		return res, err
	}

	switch op {
	case "set_theme":
		mode := strings.ToLower(strings.TrimSpace(params.Theme))
		switch mode {
		case "claro", "light":
			mode = "light"
		case "escuro", "dark":
			mode = "dark"
		default:
			mode = "system"
		}
		label := map[string]string{"light": "Claro", "dark": "Escuro", "system": "Sistema"}[mode]
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Card de ação gerado para mudar o tema do app para %s.", label),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       fmt.Sprintf("Tema %s", label),
				Subtitle:    "Toque para aplicar no aplicativo",
				ActionLabel: "Aplicar tema",
				Data:        map[string]any{"action": "set_theme", "value": mode},
			}},
		}, nil

	case "set_whatsapp_alias":
		normalized, err := domain.NormalizeWhatsAppTriggerAlias(params.Alias)
		if err != nil {
			return &domain.ToolExecutionResult{
				Status:        "ERROR",
				SummaryForLLM: err.Error(),
			}, nil
		}
		if t.waRepo != nil && execCtx != nil && execCtx.UserID != "" {
			if err := t.waRepo.UpdateTriggerAlias(ctx, execCtx.UserID, normalized); err != nil {
				return &domain.ToolExecutionResult{
					Status:        "ERROR",
					SummaryForLLM: fmt.Sprintf("Não foi possível salvar o alias: %v", err),
				}, nil
			}
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Chamamento do WhatsApp atualizado para @%s. O comando @vito continua funcionando como fallback.", normalized),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       fmt.Sprintf("WhatsApp · @%s", normalized),
				Subtitle:    "@vito continua ativo como alternativa",
				ActionLabel: "Abrir WhatsApp",
				Data:        map[string]any{"action": "open_integration", "app_id": "wa", "mode": "settings"},
			}},
		}, nil

	case "connect_integration", "disconnect_integration":
		appID := strings.ToLower(strings.TrimSpace(params.AppID))
		if appID == "" {
			appID = "integrations"
		}
		mode := "connect"
		title := fmt.Sprintf("Conectar %s", strings.ToUpper(appID))
		actionLabel := "Abrir conexão"
		if op == "disconnect_integration" {
			mode = "disconnect"
			title = fmt.Sprintf("Desconectar %s", strings.ToUpper(appID))
			actionLabel = "Gerenciar desconexão"
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Card de ação exibido para %s a integração %s.", mode, appID),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       title,
				Subtitle:    "Gerencie com segurança na tela de Integrações",
				ActionLabel: actionLabel,
				Confirm:     op == "disconnect_integration",
				Data:        map[string]any{"action": "open_integration", "app_id": appID, "mode": mode},
			}},
		}, nil

	default: // "open_screen"
		screen := strings.ToLower(strings.TrimSpace(params.Screen))
		if screen == "" {
			screen = "integrations"
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Atalho gerado para abrir a tela %s.", screen),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       "Abrir configuração",
				Subtitle:    fmt.Sprintf("Seção: %s", screen),
				ActionLabel: "Abrir",
				Data:        map[string]any{"action": "open_screen", "screen": screen},
			}},
		}, nil
	}
}
