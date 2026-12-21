package toolsets

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/google/uuid"
)

var reHexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

var ptBrColorMap = map[string]string{
	"preto": "#0A0A0A", "branco": "#FFFFFF", "vermelho": "#FF3B30", "rubi": "#E11D48",
	"azul": "#0369A1", "celeste": "#38BDF8", "ciano": "#00F5D4", "verde": "#10B981",
	"menta": "#6EE7B7", "amarelo": "#EAB308", "dourado": "#D97706", "ouro": "#FACC15",
	"laranja": "#F97316", "roxo": "#581C87", "lilas": "#818CF8", "lilás": "#818CF8",
	"rosa": "#FF2A85", "coral": "#F43F5E", "cinza": "#71717A", "marrom": "#451A03",
}

var mascotPartLabels = map[string]string{
	"fill": "corpo", "corpo": "corpo",
	"stroke": "contorno", "contorno": "contorno",
	"eyes": "olhos", "olhos": "olhos",
	"bowtie": "gravata", "gravata": "gravata",
	"hat": "chapéu", "chapeu": "chapéu", "chapéu": "chapéu", "cartola": "chapéu",
	"band": "fita do chapéu", "fita": "fita do chapéu",
}

var mascotPartKeys = map[string]string{
	"fill": "fill", "corpo": "fill",
	"stroke": "stroke", "contorno": "stroke",
	"eyes": "eyes", "olhos": "eyes",
	"bowtie": "bowtie", "gravata": "bowtie",
	"hat": "hat", "chapeu": "hat", "chapéu": "hat", "cartola": "hat",
	"band": "band", "fita": "band",
}

func resolveColorHex(raw string) (string, bool) {
	c := strings.ToLower(strings.TrimSpace(raw))
	if reHexColor.MatchString(c) {
		return strings.ToUpper(c), true
	}
	if hex, ok := ptBrColorMap[c]; ok {
		return hex, true
	}
	return "", false
}

type extraAppSettingsParams struct {
	Part                string `json:"part"`
	Color               string `json:"color"`
	AutonomyMode        string `json:"autonomy_mode"`
	AutoFocusBlocks     *bool  `json:"auto_focus_blocks"`
	PersonaStyle        string `json:"persona_style"`
	PreferredVoice      string `json:"preferred_voice"`
	EmojiPolicy         string `json:"emoji_policy"`
	ResponseLength      string `json:"response_length"`
	Category            string `json:"category"`
	Key                 string `json:"key"`
	Enabled             *bool  `json:"enabled"`
}

func (t *AppSettingsToolset) executeExtra(
	ctx context.Context,
	execCtx *domain.ToolExecutionContext,
	op string,
	rawParams json.RawMessage,
) (*domain.ToolExecutionResult, error) {
	var p extraAppSettingsParams
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &p)
	}
	userID := ""
	if execCtx != nil {
		userID = execCtx.UserID
	}

	switch op {
	case "set_mascot_color":
		partKey, ok := mascotPartKeys[strings.ToLower(strings.TrimSpace(p.Part))]
		if !ok {
			return &domain.ToolExecutionResult{
				Status:        "ERROR",
				SummaryForLLM: "Parte inválida. Use: corpo, contorno, olhos, gravata, chapéu ou fita.",
			}, nil
		}
		hex, ok := resolveColorHex(p.Color)
		if !ok {
			return &domain.ToolExecutionResult{
				Status:        "ERROR",
				SummaryForLLM: "Cor inválida. Informe um nome de cor (ex.: azul, vermelho, preto, dourado) ou hex (#RRGGBB).",
			}, nil
		}
		skinMap := map[string]any{
			"preset": "custom", "fill": "auto", "stroke": "auto",
			"eyes": "auto", "bowtie": "auto", "hat": "auto", "band": "auto",
		}
		if t.aiSettingsRepo != nil && userID != "" {
			if cur, err := t.aiSettingsRepo.GetSettings(userID); err == nil && cur != nil {
				if cur.MascotSkinJSON != "" {
					_ = json.Unmarshal([]byte(cur.MascotSkinJSON), &skinMap)
				}
				skinMap["preset"] = "custom"
				skinMap[partKey] = hex
				encoded, _ := json.Marshal(skinMap)
				cur.MascotSkinJSON = string(encoded)
				_ = t.aiSettingsRepo.UpsertSettings(cur)
			}
		} else {
			skinMap[partKey] = hex
		}
		encoded, _ := json.Marshal(skinMap)
		label := mascotPartLabels[partKey]
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Cor de %s do Vito alterada para %s e sincronizada.", label, hex),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       fmt.Sprintf("Vito · %s", label),
				Subtitle:    fmt.Sprintf("Cor aplicada: %s", hex),
				ActionLabel: "Aplicar agora",
				Data:        map[string]any{"action": "set_mascot_skin", "preset": "custom", "skin_json": string(encoded)},
			}},
		}, nil

	case "set_ai_settings":
		if t.aiSettingsRepo == nil || userID == "" {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Repositório de configurações de IA indisponível."}, nil
		}
		cur, err := t.aiSettingsRepo.GetSettings(userID)
		if err != nil || cur == nil {
			cur = domain.DefaultAISettings(userID)
		}
		changed := []string{}
		if m := strings.ToLower(strings.TrimSpace(p.AutonomyMode)); m == "assisted" || m == "proactive" {
			cur.AutonomyMode = domain.AutonomyMode(m)
			changed = append(changed, "autonomia="+m)
		}
		if p.AutoFocusBlocks != nil {
			cur.AutoFocusBlocks = *p.AutoFocusBlocks
			changed = append(changed, fmt.Sprintf("blocos_foco=%v", *p.AutoFocusBlocks))
		}
		if s := strings.TrimSpace(p.PersonaStyle); s != "" {
			cur.PersonaStyle = s
			changed = append(changed, "estilo="+s)
		}
		if v := strings.TrimSpace(p.PreferredVoice); v != "" {
			cur.PreferredVoice = v
			changed = append(changed, "voz="+v)
		}
		if e := strings.TrimSpace(p.EmojiPolicy); e != "" {
			cur.EmojiPolicy = e
			changed = append(changed, "emojis="+e)
		}
		if l := strings.TrimSpace(p.ResponseLength); l != "" {
			cur.ResponseLength = l
			changed = append(changed, "tamanho="+l)
		}
		if len(changed) == 0 {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Nenhuma preferência de IA válida informada."}, nil
		}
		if err := t.aiSettingsRepo.UpsertSettings(cur); err != nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: fmt.Sprintf("Erro ao salvar preferências de IA: %v", err)}, nil
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: "Preferências de IA atualizadas: " + strings.Join(changed, ", "),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       "Preferências de IA atualizadas",
				Subtitle:    strings.Join(changed, " · "),
				ActionLabel: "Ver perfil",
				Data:        map[string]any{"action": "open_screen", "screen": "behavior"},
			}},
		}, nil

	case "set_notification_pref":
		if t.notifRepo == nil || userID == "" {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Repositório de notificações indisponível."}, nil
		}
		if p.Enabled == nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Informe se deseja ligar ou desligar a categoria."}, nil
		}
		prefs, err := t.notifRepo.GetPreferences(ctx, userID)
		if err != nil || prefs == nil {
			prefs = &domain.NotificationPreferences{UserID: userID}
		}
		cat := strings.ToLower(strings.TrimSpace(p.Category))
		switch cat {
		case "agenda":
			prefs.Agenda = *p.Enabled
		case "tarefas":
			prefs.Tarefas = *p.Enabled
		case "financas", "finanças":
			prefs.Financas = *p.Enabled
			cat = "financas"
		case "bots", "rotinas":
			prefs.Bots = *p.Enabled
			cat = "bots"
		case "resumo", "resumos":
			prefs.Resumo = *p.Enabled
			cat = "resumo"
		case "promo", "ofertas", "novidades":
			prefs.Promo = *p.Enabled
			cat = "promo"
		default:
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Categoria inválida. Use: agenda, tarefas, financas, bots, resumo ou promo."}, nil
		}
		if err := t.notifRepo.UpsertPreferences(ctx, prefs); err != nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: fmt.Sprintf("Erro ao salvar notificações: %v", err)}, nil
		}
		state := "desativadas"
		if *p.Enabled {
			state = "ativadas"
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Notificações de %s %s.", cat, state),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       fmt.Sprintf("Notificações · %s", cat),
				Subtitle:    fmt.Sprintf("Agora %s", state),
				ActionLabel: "Gerenciar",
				Data:        map[string]any{"action": "open_screen", "screen": "notif"},
			}},
		}, nil

	case "set_privacy_setting":
		if t.complianceRepo == nil || userID == "" {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Repositório de privacidade indisponível."}, nil
		}
		if p.Enabled == nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Informe se deseja ativar ou desativar a configuração."}, nil
		}
		priv, err := t.complianceRepo.GetPrivacySettings(ctx, userID)
		if err != nil || priv == nil {
			priv = domain.DefaultPrivacySettings(userID)
		}
		key := strings.ToLower(strings.TrimSpace(p.Key))
		label := ""
		switch key {
		case "ai_processing_enabled", "ia", "ai":
			priv.AIProcessingEnabled = *p.Enabled
			label = "Processamento com IA"
		case "analytics_enabled", "diagnosticos", "diagnósticos", "analytics":
			priv.AnalyticsEnabled = *p.Enabled
			label = "Análises e diagnósticos"
		default:
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Chave inválida. Use ai_processing_enabled ou analytics_enabled."}, nil
		}
		if err := t.complianceRepo.UpsertPrivacySettings(ctx, priv); err != nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: fmt.Sprintf("Erro ao atualizar privacidade: %v", err)}, nil
		}
		state := "desativado"
		if *p.Enabled {
			state = "ativado"
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("%s %s.", label, state),
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       label,
				Subtitle:    fmt.Sprintf("Status: %s", state),
				ActionLabel: "Ver privacidade",
				Data:        map[string]any{"action": "open_screen", "screen": "priv"},
			}},
		}, nil

	case "export_data":
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: "Card exibido para baixar/compartilhar todos os seus dados em JSON (LGPD).",
			Cards: []domain.ChatCard{{
				ID:          uuid.NewString(),
				Type:        "app_action",
				Title:       "Exportar meus dados (LGPD)",
				Subtitle:    "Gera um arquivo JSON sem senhas ou tokens",
				ActionLabel: "Exportar JSON",
				Data:        map[string]any{"action": "export_data"},
			}},
		}, nil
	}

	return nil, nil
}
