package adkengine

import (
	"google.golang.org/adk/v2/tool"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// --- Schemas tipados para Configurações Internas do App (app_settings_manager) ---

type AppSetThemeArgs struct {
	Theme string `json:"theme" jsonschema:"Tema desejado: 'light' (claro), 'dark' (escuro) ou 'system' (sistema)."`
}

type AppSetMascotSkinArgs struct {
	Preset string `json:"preset" jsonschema:"Preset de aparência do mascote Vito: vito, noir, cyber, ocean, amethyst, coral, mint, gold, espresso ou galaxy."`
}

type AppSetMascotColorArgs struct {
	Part  string `json:"part" jsonschema:"Parte do mascote: corpo (fill), contorno (stroke), olhos (eyes), gravata (bowtie), chapeu (hat) ou fita (band)."`
	Color string `json:"color" jsonschema:"Cor em português (azul, vermelho, verde, preto, branco, dourado, roxo, rosa, etc.) ou hex (#RRGGBB)."`
}

type AppSetWhatsAppAliasArgs struct {
	Alias string `json:"alias" jsonschema:"Novo @alias de chamamento no WhatsApp (ex.: assistente, v, bob). O comando @vito continua como fallback."`
}

type AppSetAISettingsArgs struct {
	AutonomyMode    string `json:"autonomy_mode,omitempty" jsonschema:"Modo de autonomia: 'assisted' ou 'proactive'."`
	AutoFocusBlocks *bool  `json:"auto_focus_blocks,omitempty" jsonschema:"Ativar/desativar blocos de foco automáticos."`
	PersonaStyle    string `json:"persona_style,omitempty" jsonschema:"Estilo de resposta: balanced, direct, warm, professional ou relaxed."`
	PreferredVoice  string `json:"preferred_voice,omitempty" jsonschema:"Voz preferida para TTS/voz ao vivo."`
	EmojiPolicy     string `json:"emoji_policy,omitempty" jsonschema:"Política de emojis: none, subtle, moderate ou high."`
	ResponseLength  string `json:"response_length,omitempty" jsonschema:"Tamanho das respostas: short, medium, adaptive ou detailed."`
}

type AppSetNotificationPrefArgs struct {
	Category string `json:"category" jsonschema:"Categoria: agenda, tarefas, financas, bots, resumo ou promo."`
	Enabled  bool   `json:"enabled" jsonschema:"true para ativar ou false para desativar a categoria."`
}

type AppSetPrivacySettingArgs struct {
	Key     string `json:"key" jsonschema:"Chave: ai_processing_enabled ou analytics_enabled."`
	Enabled bool   `json:"enabled" jsonschema:"true para ativar ou false para desativar."`
}

type AppIntegrationActionArgs struct {
	AppID string `json:"app_id" jsonschema:"Identificador da integração (ex.: gmail, gcal, wa, gdrive, slack, notion, github)."`
}

type AppOpenScreenArgs struct {
	Screen string `json:"screen" jsonschema:"Tela desejada: integrations, behavior, voice, notif, priv, help, plans ou profile."`
}

type AppExportDataArgs struct{}

var appSettingsAtomicSpecs = []AtomicToolSpec{
	{AtomicName: "app_set_theme", ToolsetName: domain.ToolsetAppSettings, Operation: "set_theme", Description: "Muda o tema do app Vito entre claro, escuro ou sistema.", ActionKey: "app:settings"},
	{AtomicName: "app_set_mascot_skin", ToolsetName: domain.ToolsetAppSettings, Operation: "set_mascot_skin", Description: "Muda o estilo/preset visual do mascote Vito e sincroniza entre celular e desktop.", ActionKey: "app:settings"},
	{AtomicName: "app_set_mascot_color", ToolsetName: domain.ToolsetAppSettings, Operation: "set_mascot_color", Description: "Altera a cor de uma parte específica do mascote Vito (corpo, olhos, gravata, chapéu, fita ou contorno).", ActionKey: "app:settings"},
	{AtomicName: "app_set_whatsapp_alias", ToolsetName: domain.ToolsetAppSettings, Operation: "set_whatsapp_alias", Description: "Altera o @alias de chamamento do Vito no WhatsApp mantendo @vito como fallback.", ActionKey: "app:settings"},
	{AtomicName: "app_set_ai_settings", ToolsetName: domain.ToolsetAppSettings, Operation: "set_ai_settings", Description: "Atualiza preferências de IA do usuário (autonomia, blocos de foco, estilo, voz, emojis e tamanho das respostas).", ActionKey: "app:settings"},
	{AtomicName: "app_set_notification_pref", ToolsetName: domain.ToolsetAppSettings, Operation: "set_notification_pref", Description: "Liga ou desliga notificações por categoria (agenda, tarefas, finanças, bots, resumo, promo).", ActionKey: "app:settings"},
	{AtomicName: "app_set_privacy_setting", ToolsetName: domain.ToolsetAppSettings, Operation: "set_privacy_setting", Description: "Liga ou desliga chaves de privacidade (processamento com IA ou diagnósticos).", ActionKey: "app:settings"},
	{AtomicName: "app_connect_integration", ToolsetName: domain.ToolsetAppSettings, Operation: "connect_integration", Description: "Abre o card/fluxo seguro para conectar uma integração no Vito (OAuth/QR).", ActionKey: "app:settings"},
	{AtomicName: "app_disconnect_integration", ToolsetName: domain.ToolsetAppSettings, Operation: "disconnect_integration", Description: "Prepara a desconexão segura de uma integração do Vito (exige confirmação humana).", ActionKey: "app:settings"},
	{AtomicName: "app_open_screen", ToolsetName: domain.ToolsetAppSettings, Operation: "open_screen", Description: "Gera atalho para abrir uma tela de configuração interna do app Vito.", ActionKey: "app:settings"},
	{AtomicName: "app_export_data", ToolsetName: domain.ToolsetAppSettings, Operation: "export_data", Description: "Exibe card para exportar todos os dados pessoais do usuário em JSON (LGPD).", ActionKey: "app:settings"},
}

func (b *ToolsetBridge) buildAppSettingsTypedTool(spec AtomicToolSpec, ts domain.DomainToolset) (tool.Tool, bool, error) {
	switch spec.AtomicName {
	case "app_set_theme":
		ft, err := newTypedAtomicTool[AppSetThemeArgs](b, spec, ts)
		return ft, true, err
	case "app_set_mascot_skin":
		ft, err := newTypedAtomicTool[AppSetMascotSkinArgs](b, spec, ts)
		return ft, true, err
	case "app_set_mascot_color":
		ft, err := newTypedAtomicTool[AppSetMascotColorArgs](b, spec, ts)
		return ft, true, err
	case "app_set_whatsapp_alias":
		ft, err := newTypedAtomicTool[AppSetWhatsAppAliasArgs](b, spec, ts)
		return ft, true, err
	case "app_set_ai_settings":
		ft, err := newTypedAtomicTool[AppSetAISettingsArgs](b, spec, ts)
		return ft, true, err
	case "app_set_notification_pref":
		ft, err := newTypedAtomicTool[AppSetNotificationPrefArgs](b, spec, ts)
		return ft, true, err
	case "app_set_privacy_setting":
		ft, err := newTypedAtomicTool[AppSetPrivacySettingArgs](b, spec, ts)
		return ft, true, err
	case "app_connect_integration", "app_disconnect_integration":
		ft, err := newTypedAtomicTool[AppIntegrationActionArgs](b, spec, ts)
		return ft, true, err
	case "app_open_screen":
		ft, err := newTypedAtomicTool[AppOpenScreenArgs](b, spec, ts)
		return ft, true, err
	case "app_export_data":
		ft, err := newTypedAtomicTool[AppExportDataArgs](b, spec, ts)
		return ft, true, err
	default:
		return nil, false, nil
	}
}
