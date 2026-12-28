package fastpath

import (
	"context"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/timeutil"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

// DefaultConfidenceThreshold define o piso conservador calibrado (ECE < 0.06) para ativar o Fast-Path.
const DefaultConfidenceThreshold = float32(0.88)

// Router intercepta comandos diretos e seguros via Mini-Laya Go sem acionar LLM (0 tokens).
type Router struct {
	engine     minilaya.DecisionEngine
	registry   *toolsets.ToolsetsRegistry
	scopeGuard domain.ScopeGuard
	threshold  float32
	nowFunc    func() time.Time
}

// NewRouter cria um roteador Fast-Path determinístico sobre Mini-Laya Go e DomainToolsets.
func NewRouter(engine minilaya.DecisionEngine, registry *toolsets.ToolsetsRegistry, scopeGuard domain.ScopeGuard) *Router {
	return &Router{
		engine:     engine,
		registry:   registry,
		scopeGuard: scopeGuard,
		threshold:  DefaultConfidenceThreshold,
		nowFunc:    timeutil.NowSaoPaulo,
	}
}

// TryHandle tenta resolver o turno deterministicamente em < 30ms quando Confidence >= 0.88 e parâmetros são exatos.
func (r *Router) TryHandle(
	ctx context.Context,
	req domain.UnifiedAssistantRequest,
	threadID, turnID string,
	started time.Time,
	onDelta func(ai.StreamDelta) error,
) (*domain.UnifiedAssistantResponse, bool) {
	if r == nil || r.engine == nil || !r.engine.Ready() {
		return nil, false
	}
	msg := strings.TrimSpace(req.Message)
	if msg == "" || req.ImageB64 != "" {
		return nil, false
	}
	if strings.EqualFold(strings.TrimSpace(req.EffortOverride), "high") {
		return nil, false
	}

	choice := r.engine.Choose("route", msg, minilaya.MetaFeatures{Channel: req.Channel})
	if !strings.HasPrefix(choice.Label, "fast_") || choice.Confidence < r.threshold {
		return nil, false
	}

	// Trava dura anti-falso-positivo (ML-01 / MLY-06): negação, análise, multi-etapa, anáfora ou integração externa sempre vão para o ADK.
	feats := minilaya.ExtractFeaturesPTBR(msg, req.Channel)
	if feats[0] > 0 || feats[14] > 0 || feats[15] > 0 || HasContextualReference(msg) || HasExternalIntegrationMention(msg) {
		return nil, false
	}
	if !matchesRouteDomainGuard(choice.Label, msg, feats) {
		return nil, false
	}

	execCtx := &domain.ToolExecutionContext{
		UserID:        req.UserID,
		ThreadID:      threadID,
		TurnID:        turnID,
		Channel:       req.Channel,
		FocusMode:     req.FocusMode,
		AutonomyLevel: "proactive",
	}

	var resp *domain.UnifiedAssistantResponse
	var ok bool
	switch choice.Label {
	case "fast_agenda_today", "fast_agenda_week", "fast_todo_list", "fast_todo_create", "fast_todo_complete":
		resp, ok = r.handleRoutineRoute(ctx, execCtx, choice.Label, msg)
	case "fast_finance_summary", "fast_finance_cards", "fast_finance_limits":
		resp, ok = r.handleFinanceRoute(ctx, execCtx, choice.Label, msg)
	case "fast_calc_convert":
		resp, ok = r.handleUtilRoute(choice.Label, msg)
	default:
		return nil, false
	}

	if !ok || resp == nil {
		return nil, false
	}

	resp.ThreadID = threadID
	resp.TurnID = turnID
	resp.Reply = resp.Text
	resp.Message = resp.Text
	resp.ModelUsed = "senso-v4-fastpath"
	resp.Telemetry = domain.TurnTelemetry{
		ProviderUsed: "minilaya",
		ModelUsed:    "senso-v4-fastpath",
		TokensIn:     0,
		TokensOut:    0,
		LatencyMs:    time.Since(started).Milliseconds(),
	}

	if onDelta != nil {
		_ = onDelta(ai.StreamDelta{Type: "text", TextDelta: resp.Text})
		_ = onDelta(ai.StreamDelta{Done: true})
	}
	return resp, true
}

func (r *Router) executeToolset(
	ctx context.Context,
	execCtx *domain.ToolExecutionContext,
	tsName domain.ToolsetName,
	operation string,
	rawParams []byte,
	checkWriteGuard bool,
) (*domain.ToolExecutionResult, bool) {
	if r.registry == nil {
		return nil, false
	}
	ts, exists := r.registry.Get(tsName)
	if !exists || ts == nil {
		return nil, false
	}
	if checkWriteGuard && r.scopeGuard != nil {
		isWrite, isDestructive, _ := ts.IsWriteOperation(operation, rawParams)
		if isDestructive {
			return nil, false
		}
		if allowed, _ := r.scopeGuard.CanExecute(ctx, execCtx, operation, isWrite); !allowed {
			return nil, false
		}
	}
	res, err := ts.Execute(ctx, execCtx, operation, rawParams)
	if err != nil || res == nil || res.RequiresConfirmation || res.Status == "ERROR" {
		return nil, false
	}
	return res, true
}

var contextualRefCues = []string{
	" desses ", " dessas ", " desse ", " dessa ", " disso ",
	" deles ", " delas ", " deste ", " desta ", " destes ", " destas ",
	" anterior ", " acima ", " citados ", " mencionados ",
	" da reunião ", " da reuniao ", " da gravação ", " da gravacao ",
	" da transcrição ", " da transcricao ", " do e-mail ", " do email ",
	" da mensagem ", " do documento ", " da planilha ", " do site ",
	" do artefato ", " do relatório ", " do relatorio ",
	" sobre ela ", " sobre ele ", " sobre isso ", " nela ", " nele ",
	" principais pontos ", " itens de ação ", " itens de acao ",
	" o que foi dito ", " o que ficou ", " mais detalhes ",
}

var agendaPhraseCues = []string{
	"o que tenho", "minha agenda", "meus compromissos",
}

var meetingContentCues = []string{
	"pontos", "resumo", "notas", "transcri", "gravad", "ata",
	"circleback", "fathom", "decis", "itens de a",
}

// HasContextualReference indica se a mensagem depende do contexto recente da conversa (follow-up/anáfora).
func HasContextualReference(msg string) bool {
	cleaned := strings.ToLower(strings.TrimSpace(msg))
	cleaned = strings.NewReplacer("?", " ", "!", " ", ".", " ", ",", " ").Replace(cleaned)
	padded := " " + strings.Join(strings.Fields(cleaned), " ") + " "
	for _, cue := range contextualRefCues {
		if strings.Contains(padded, cue) {
			return true
		}
	}
	return false
}

var externalIntegrationCues = []string{
	"github", "gitlab", "notion", "linear", "trello", "slack", "gmail", "outlook",
	"google meet", "circleback", "fathom", "jira", "figma", "miro", "canva",
	"google drive", "google docs", "google sheets", "google slides",
	"linkedin", "reddit", "youtube", "repositório", "repositorio", "pull request", "prs",
}

// HasExternalIntegrationMention evita que o Fast-Path local sequestre pedidos para integrações externas (Composio/Hub).
func HasExternalIntegrationMention(msg string) bool {
	cleaned := strings.ToLower(strings.TrimSpace(msg))
	cleaned = strings.NewReplacer("?", " ", "!", " ", ".", " ", ",", " ", "/", " ").Replace(cleaned)
	padded := " " + strings.Join(strings.Fields(cleaned), " ") + " "
	for _, cue := range externalIntegrationCues {
		if strings.Contains(cue, " ") {
			if strings.Contains(padded, cue) {
				return true
			}
		} else if strings.Contains(padded, " "+cue+" ") {
			return true
		}
	}
	return false
}

func matchesRouteDomainGuard(label, msg string, feats [minilaya.NumFeatures]float32) bool {
	switch label {
	case "fast_finance_summary", "fast_finance_cards", "fast_finance_limits":
		return feats[16] > 0
	case "fast_agenda_today", "fast_agenda_week":
		lower := strings.ToLower(msg)
		for _, mc := range meetingContentCues {
			if strings.Contains(lower, mc) {
				return false
			}
		}
		if feats[17] > 0 {
			return true
		}
		for _, cue := range agendaPhraseCues {
			if strings.Contains(lower, cue) {
				return true
			}
		}
		return false
	case "fast_todo_list", "fast_todo_create", "fast_todo_complete":
		return feats[18] > 0 || todoIDPattern.MatchString(msg) || feats[11] > 0 || feats[12] > 0
	default:
		return true
	}
}
