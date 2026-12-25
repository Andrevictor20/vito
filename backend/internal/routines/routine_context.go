package routines

import (
	"context"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/routines/catalog"
)

// RoutineLogLister abstrai a leitura do histórico de execuções de uma rotina por usuário.
type RoutineLogLister interface {
	ListTriggerLogs(triggerID, userID string) ([]domain.TriggerLog, error)
}

// RoutineContextBuilder carrega o snapshot completo de uma rotina do usuário para enriquecer o chat principal do Vito.
type RoutineContextBuilder struct {
	botRepo   *BotRepositorySQLite
	logLister RoutineLogLister
	cat       *catalog.Catalog
}

// NewRoutineContextBuilder cria um provedor de contexto de rotina para o motor conversacional principal.
func NewRoutineContextBuilder(botRepo *BotRepositorySQLite, logLister RoutineLogLister, cat *catalog.Catalog) *RoutineContextBuilder {
	return &RoutineContextBuilder{
		botRepo:   botRepo,
		logLister: logLister,
		cat:       cat,
	}
}

// BuildRoutineChatContext monta o bloco estruturado com objetivo, regras, habilidades, memórias, ações e últimas execuções da rotina.
func (b *RoutineContextBuilder) BuildRoutineChatContext(ctx context.Context, userID, botID string) (string, error) {
	if b == nil || b.botRepo == nil {
		return "", nil
	}
	uid := strings.TrimSpace(userID)
	rid := strings.TrimSpace(botID)
	if uid == "" || rid == "" {
		return "", nil
	}

	bot, err := b.botRepo.GetByID(ctx, rid, uid)
	if err != nil || bot == nil {
		return "", err
	}

	statusLabel := "Ativa"
	if bot.Status == domain.TriggerStatusPaused {
		statusLabel = "Pausada"
	}

	scheduleLabel := string(bot.Frequency)
	if strings.TrimSpace(bot.ScheduledTime) != "" {
		scheduleLabel = fmt.Sprintf("%s (%s)", scheduleLabel, strings.TrimSpace(bot.ScheduledTime))
	}

	var sb strings.Builder
	sb.WriteString("### CONTEXTO DA ROTINA SELECIONADA\n")
	sb.WriteString("O usuário iniciou ou está continuando esta conversa diretamente a partir desta rotina:\n")
	sb.WriteString(fmt.Sprintf("- ID da rotina: `%s`\n", bot.ID))
	sb.WriteString(fmt.Sprintf("- Nome: %s\n", bot.Title))
	sb.WriteString(fmt.Sprintf("- Status: %s | Categoria: %s | Frequência: %s\n", statusLabel, valueOrDefault(bot.Category, "Geral"), valueOrDefault(scheduleLabel, "Sob demanda")))
	if bot.QuietOnlyOnChange {
		sb.WriteString("- Modo silencioso: só notifica quando houver novidade\n")
	} else {
		sb.WriteString("- Modo silencioso: notifica em todas as execuções\n")
	}
	if strings.TrimSpace(bot.ModelPref) != "" {
		sb.WriteString(fmt.Sprintf("- Modelo preferido da rotina: %s\n", bot.ModelPref))
	}
	if strings.TrimSpace(bot.Goal) != "" {
		sb.WriteString(fmt.Sprintf("- Objetivo: %s\n", strings.TrimSpace(bot.Goal)))
	}

	if len(bot.Skills) > 0 {
		sb.WriteString("- Habilidades vinculadas:\n")
		for _, sk := range bot.Skills {
			desc := sk.SkillKey
			if b.cat != nil {
				if pkg, ok := b.cat.Skill(sk.SkillKey); ok {
					desc = fmt.Sprintf("%s (v%d) — %s", pkg.Name, sk.Version, pkg.When)
				}
			}
			sb.WriteString(fmt.Sprintf("  * %s\n", desc))
		}
	}

	if len(bot.Actions) > 0 {
		parts := make([]string, 0, len(bot.Actions))
		for _, act := range bot.Actions {
			parts = append(parts, fmt.Sprintf("%s (%s)", act.ActionKey, act.Policy))
		}
		sb.WriteString(fmt.Sprintf("- Ações e políticas: %s\n", strings.Join(parts, ", ")))
	}

	var activeMemories []string
	for _, m := range bot.Memories {
		if m.IsActive && strings.TrimSpace(m.Content) != "" {
			activeMemories = append(activeMemories, strings.TrimSpace(m.Content))
		}
	}
	if len(activeMemories) > 0 {
		sb.WriteString("- Memórias permanentes desta rotina:\n")
		for _, mem := range activeMemories {
			sb.WriteString(fmt.Sprintf("  * %s\n", mem))
		}
	}

	if len(bot.Rules) > 0 {
		sb.WriteString("- Regras configuradas:\n")
		for _, r := range bot.Rules {
			if strings.TrimSpace(r) != "" {
				sb.WriteString(fmt.Sprintf("  * %s\n", strings.TrimSpace(r)))
			}
		}
	}

	if b.logLister != nil {
		if logs, lErr := b.logLister.ListTriggerLogs(bot.ID, uid); lErr == nil && len(logs) > 0 {
			limit := len(logs)
			if limit > 3 {
				limit = 3
			}
			sb.WriteString("- Últimas execuções:\n")
			for _, lg := range logs[:limit] {
				sb.WriteString(fmt.Sprintf("  * %s: %s\n", lg.TriggeredAt.Format("02/01 15:04"), strings.TrimSpace(lg.Message)))
			}
		}
	}

	sb.WriteString("\nDIRETRIZ PARA ESTA ROTINA: Utilize todo o contexto acima imediatamente sem pedir para o usuário repetir objetivo, regras ou histórico. Quando o usuário pedir para lembrar uma preferência específica desta rotina, chame `bot_save_routine_memory`. Quando pedir para alterar objetivo, frequência/horário ou pausar/reativar a rotina, chame `bot_update_routine`.")
	return sb.String(), nil
}

func valueOrDefault(v, fallback string) string {
	trimmed := strings.TrimSpace(v)
	if trimmed == "" {
		return fallback
	}
	return trimmed
}
