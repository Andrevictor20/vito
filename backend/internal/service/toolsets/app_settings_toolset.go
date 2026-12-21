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
// Ações de servidor (alias do WhatsApp, skin do mascote) são persistidas diretamente;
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
	return "Controla configurações internas do Vito pelo chat: mudar tema, aparência/preset ou cor individual do mascote, alterar @alias do WhatsApp, preferências de IA (autonomia, tamanho, emojis, estilo, voz), categorias de notificação, chaves de privacidade, exportação de dados LGPD, conectar/desconectar integrações e abrir telas."
}

func (t *AppSettingsToolset) IsWriteOperation(op string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	preview := make(map[string]any)
	_ = json.Unmarshal(rawParams, &preview)
	switch op {
	case "disconnect_integration":
		return true, true, preview
	case "set_whatsapp_alias", "set_mascot_skin", "set_mascot_color", "set_ai_settings", "set_notification_pref", "set_privacy_setting":
		return true, false, preview
	default:
		return false, false, preview
	}
}

var mascotPresetPalettes = map[string]string{
	"vito":     `{"preset":"vito","fill":"auto","stroke":"auto","eyes":"auto","bowtie":"auto","hat":"auto","band":"auto"}`,
	"noir":     `{"preset":"noir","fill":"#141416","stroke":"#F5F5F5","eyes":"#F5F5F5","bowtie":"#FF3B30","hat":"#09090B","band":"#FF3B30"}`,
	"cyber":    `{"preset":"cyber","fill":"#0D1322","stroke":"#00F5D4","eyes":"#00F5D4","bowtie":"#FF2A85","hat":"#1E293B","band":"#FF2A85"}`,
	"ocean":    `{"preset":"ocean","fill":"#E0F2FE","stroke":"#0369A1","eyes":"#0C4A6E","bowtie":"#F43F5E","hat":"#0C4A6E","band":"#38BDF8"}`,
	"amethyst": `{"preset":"amethyst","fill":"#F3E8FF","stroke":"#581C87","eyes":"#3B0764","bowtie":"#D97706","hat":"#3B0764","band":"#FACC15"}`,
	"coral":    `{"preset":"coral","fill":"#FFE4E6","stroke":"#9F1239","eyes":"#4C0519","bowtie":"#0D9488","hat":"#881337","band":"#FDA4AF"}`,
	"mint":     `{"preset":"mint","fill":"#D1FAE5","stroke":"#065F46","eyes":"#064E3B","bowtie":"#10B981","hat":"#064E3B","band":"#6EE7B7"}`,
	"gold":     `{"preset":"gold","fill":"#18181B","stroke":"#EAB308","eyes":"#FACC15","bowtie":"#E11D48","hat":"#27272A","band":"#FACC15"}`,
	"espresso": `{"preset":"espresso","fill":"#FEF3C7","stroke":"#451A03","eyes":"#451A03","bowtie":"#B45309","hat":"#451A03","band":"#FCD34D"}`,
	"galaxy":   `{"preset":"galaxy","fill":"#1E1B4B","stroke":"#818CF8","eyes":"#C7D2FE","bowtie":"#F472B6","hat":"#312E81","band":"#38BDF8"}`,
}

func (t *AppSettingsToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, op string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var params struct {
		Theme  string `json:"theme"`
		Preset string `json:"preset"`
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

	case "set_mascot_skin":
		preset := strings.ToLower(strings.TrimSpace(params.Preset))
		skinJSON, ok := mascotPresetPalettes[preset]
		if !ok {
			preset = "vito"
			skinJSON = mascotPresetPalettes["vito"]
		}
		if t.aiSettingsRepo != nil && execCtx != nil && execCtx.UserID != "" {
			if cur, err := t.aiSettingsRepo.GetSettings(execCtx.UserID); err == nil && cur != nil {
				cur.MascotSkinJSON = skinJSON
				_ = t.aiSettingsRepo.UpsertSettings(cur)
			}
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Aparência do Vito alterada para o estilo %s e sincronizada.", preset),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       fmt.Sprintf("Vito · estilo %s", preset),
				Subtitle:    "Salvo na sua conta e sincronizado",
				ActionLabel: "Aplicar agora",
				Data:        map[string]any{"action": "set_mascot_skin", "preset": preset, "skin_json": skinJSON},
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
