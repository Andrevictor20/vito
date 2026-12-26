package adkengine

import (
	"encoding/json"
	"fmt"
	"strings"
)

// TurnDynamicContext contém o contexto dinâmico enxuto injetado apenas no turno atual
// pelo BeforeModelCallback, preservando o System Prompt principal 100% estático (Prefix Cache).
type TurnDynamicContext struct {
	Channel        string
	ChannelStyle   string
	ForcedToolkit  string
	RecentToolkits []string
	WorkspaceHints []string
	ExpressL2Doc   string
	CachedSchemas  map[string]string
	NeedsConnect   string
}

// BuildTurnInjectionBlock monta o bloco dinâmico enxuto para o turno atual.
func BuildTurnInjectionBlock(ctx TurnDynamicContext) string {
	var b strings.Builder
	if ctx.Channel != "" {
		b.WriteString("[channel=")
		b.WriteString(ctx.Channel)
		if ctx.ChannelStyle == "voice" {
			b.WriteString(" style=voice (respostas curtas, sem listas longas nem markdown)")
		}
		b.WriteString("]\n")
	}
	if ctx.ForcedToolkit != "" {
		b.WriteString(fmt.Sprintf("[forced_toolkit=%s]\n", ctx.ForcedToolkit))
	}
	if len(ctx.RecentToolkits) > 0 {
		b.WriteString("[recent_toolkits=")
		b.WriteString(strings.Join(ctx.RecentToolkits, ","))
		b.WriteString("]\n")
	}
	if len(ctx.WorkspaceHints) > 0 {
		b.WriteString("[workspace_entities]\n")
		for _, h := range ctx.WorkspaceHints {
			b.WriteString("- ")
			b.WriteString(h)
			b.WriteByte('\n')
		}
	}
	if ctx.ExpressL2Doc != "" {
		b.WriteString("[express_skill_l2]\n")
		b.WriteString(ctx.ExpressL2Doc)
		b.WriteByte('\n')
	}
	if len(ctx.CachedSchemas) > 0 {
		b.WriteString("[cached_schemas]\n")
		for name, s := range ctx.CachedSchemas {
			b.WriteString("- ")
			b.WriteString(name)
			b.WriteString(": ")
			b.WriteString(s)
			b.WriteByte('\n')
		}
	}
	if ctx.NeedsConnect != "" {
		b.WriteString(fmt.Sprintf("[jit_connect=%s] Emita UIBlock integration_connect em vez de responder que não tem acesso.\n", ctx.NeedsConnect))
	}
	return strings.TrimSpace(b.String())
}

// BeforeToolDecision representa o resultado do BeforeToolCallback do Vito 2.0.
type BeforeToolDecision struct {
	Allowed       bool
	SyntheticText string
	ProgressLabel string
	EmitApproval  bool
}

// EvaluateBeforeToolV2 aplica trava de forced_toolkit, approve_first e rótulo de progresso vivo.
func EvaluateBeforeToolV2(forcedToolkit, targetToolkit, toolName string, approveFirst bool) BeforeToolDecision {
	forced := strings.ToLower(strings.TrimSpace(forcedToolkit))
	target := strings.ToLower(strings.TrimSpace(targetToolkit))
	if forced != "" && target != "" && forced != target {
		return BeforeToolDecision{
			Allowed:       false,
			SyntheticText: fmt.Sprintf("Escopo travado em %q neste turno. Use apenas ferramentas de %q.", forced, forced),
		}
	}
	if approveFirst {
		return BeforeToolDecision{
			Allowed:       false,
			EmitApproval:  true,
			SyntheticText: "Aguardando aprovação do usuário",
		}
	}
	return BeforeToolDecision{
		Allowed:       true,
		ProgressLabel: ToolProgressLabel(target, toolName),
	}
}

// ToolProgressLabel produz texto curto em PT-BR para tool.progress / TOOL_PROGRESS.
func ToolProgressLabel(toolkit, toolName string) string {
	switch strings.ToLower(strings.TrimSpace(toolkit)) {
	case "googlecalendar":
		return "Checando Google Agenda..."
	case "notion":
		return "Buscando no Notion..."
	case "linear":
		return "Consultando o Linear..."
	case "gmail":
		return "Verificando seus e-mails..."
	case "slack":
		return "Checando o Slack..."
	case "trello":
		return "Consultando o Trello..."
	case "github":
		return "Verificando o GitHub..."
	case "whatsapp":
		return "Consultando o WhatsApp..."
	}
	if strings.TrimSpace(toolName) != "" {
		return "Executando " + toolName + "..."
	}
	return "Trabalhando nisso..."
}

// AfterToolResult encapsula o pós-processamento determinístico do AfterToolCallback.
type AfterToolResult struct {
	PrunedJSON       json.RawMessage
	InvalidateEntity bool
	ToolkitUsed      string
}

// ProcessAfterToolV2 poda JSON, detecta 404 para self-healing e registra proveniência determinística.
func ProcessAfterToolV2(toolkit string, statusCode int, raw json.RawMessage) AfterToolResult {
	return AfterToolResult{
		PrunedJSON:       PruneToolPayload(toolkit, raw),
		InvalidateEntity: statusCode == 404 || statusCode == 410,
		ToolkitUsed:      strings.ToLower(strings.TrimSpace(toolkit)),
	}
}
