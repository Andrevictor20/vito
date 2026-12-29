package adkengine

import (
	"strings"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"
)

// TurnIntent classifica a intenção cognitiva do turno para roteamento de esforço e modelo.
type TurnIntent string

const (
	IntentSimple    TurnIntent = "simple"
	IntentAction    TurnIntent = "action"
	IntentAnalysis  TurnIntent = "analysis"
	IntentMultiStep TurnIntent = "multi_step"
)

// EffortDecision resume o resultado do roteamento de esforço e escolha de tier de modelo.
type EffortDecision struct {
	Intent               TurnIntent
	ThinkingBudget       int32
	PreferReasoningModel bool
	NeedsPlanner         bool
	Source               string
}

// EffortClassifier permite plugar classificadores locais (ex.: Vito Senso v5) antes do fallback por regras.
type EffortClassifier interface {
	Classify(text, channel string) (EffortDecision, bool)
}

var activeEffortClassifier EffortClassifier

// SetEffortClassifier registra um classificador primário opcional (ex.: Vito Senso v5).
func SetEffortClassifier(c EffortClassifier) {
	activeEffortClassifier = c
}

// ClassifyTurnEffort decide a intenção, o ThinkingBudget e se o turno requer modelo de raciocínio.
func ClassifyTurnEffort(text, channel, effortOverride string) EffortDecision {
	return ClassifyTurnEffortWithDecision(text, channel, effortOverride, senso.Decision{})
}

// ClassifyTurnEffortWithDecision reutiliza uma senso.Decision já calculada no turno sem re-inferência.
func ClassifyTurnEffortWithDecision(text, channel, effortOverride string, dec senso.Decision) EffortDecision {
	lowerChannel := strings.ToLower(strings.TrimSpace(channel))
	isFastChannel := strings.Contains(lowerChannel, "voice") || lowerChannel == "whatsapp"
	override := strings.ToLower(strings.TrimSpace(effortOverride))

	switch override {
	case "none", "0", "off":
		return EffortDecision{Intent: IntentSimple, ThinkingBudget: 0, Source: "override"}
	case "low":
		budget := int32(512)
		if isFastChannel {
			budget = 256
		}
		return EffortDecision{Intent: IntentAction, ThinkingBudget: budget, Source: "override"}
	case "med", "medium":
		budget := int32(2048)
		if isFastChannel {
			budget = 512
		}
		return EffortDecision{Intent: IntentAnalysis, ThinkingBudget: budget, PreferReasoningModel: !isFastChannel, Source: "override"}
	case "high":
		budget := int32(8192)
		if isFastChannel {
			budget = 512
		}
		return EffortDecision{Intent: IntentMultiStep, ThinkingBudget: budget, PreferReasoningModel: true, Source: "override"}
	}

	if dec.Ready {
		if d, ok := EffortDecisionFromSensoDecision(dec, channel); ok {
			return d
		}
	}

	if activeEffortClassifier != nil {
		if d, ok := activeEffortClassifier.Classify(text, channel); ok {
			return d
		}
	}

	lower := strings.ToLower(strings.TrimSpace(text))
	intent := inferRuleBasedIntent(lower)

	if isFastChannel {
		switch intent {
		case IntentAction:
			return EffortDecision{Intent: intent, ThinkingBudget: 256, Source: "rules_fast"}
		case IntentAnalysis, IntentMultiStep:
			return EffortDecision{Intent: intent, ThinkingBudget: 512, PreferReasoningModel: intent == IntentMultiStep, Source: "rules_fast"}
		default:
			return EffortDecision{Intent: IntentSimple, ThinkingBudget: 0, Source: "rules_fast"}
		}
	}

	switch intent {
	case IntentMultiStep:
		return EffortDecision{Intent: intent, ThinkingBudget: 2048, PreferReasoningModel: true, NeedsPlanner: true, Source: "rules"}
	case IntentAnalysis:
		return EffortDecision{Intent: intent, ThinkingBudget: 1024, PreferReasoningModel: true, Source: "rules"}
	case IntentAction:
		return EffortDecision{Intent: intent, ThinkingBudget: 512, Source: "rules"}
	default:
		return EffortDecision{Intent: IntentSimple, ThinkingBudget: 0, Source: "rules"}
	}
}

func inferRuleBasedIntent(lower string) TurnIntent {
	if lower == "" {
		return IntentSimple
	}

	domains := countMentionedDomains(lower)
	multiConnectors := []string{" e depois ", " e cria ", " e crie ", " e agenda ", " e agende ", " e envia ", " e envie ", " e manda ", " e mande "}
	hasConnector := false
	for _, c := range multiConnectors {
		if strings.Contains(lower, c) {
			hasConnector = true
			break
		}
	}
	// Nota: inferRelevantToolsets retorna pares do mesmo domínio (ex.: Calendar+MeetingBooking)
	// e 3 toolsets padrão quando nenhum domínio é detectado; por isso a detecção de multi-step
	// usa countMentionedDomains (>= 2) e conectores explícitos.
	if domains >= 2 || hasConnector {
		return IntentMultiStep
	}

	implicitOrAnalytical := []string{
		"o que eu deveria fazer", "o que fazer hoje", "por onde começo", "por onde comeco",
		"me ajuda a decidir", "melhor forma", "tô gastando", "to gastando", "estou gastando",
		"analis", "planej", "compar", "estratég", "estrateg",
		"reorganiz", "conflit", "relatóri", "relatori", "parcela",
		"posso comprar", "vale a pena", "melhor cart", "melhor op",
		"prioriz", "por que", "por quê", "sugira", "sugest", "diagnost",
		"economiz", "se cortasse", "vale mais a pena",
		"aquele esquema", "esse esquema", "o negócio", "o negocio", "aquele lance",
		"será que", "sera que", "dá pra", "da pra", "fecha isso", "aquilo lá", "aquilo la",
	}
	for _, kw := range implicitOrAnalytical {
		if strings.Contains(lower, kw) {
			return IntentAnalysis
		}
	}
	if len(lower) > 140 {
		return IntentAnalysis
	}

	if containsActionVerb(lower) {
		return IntentAction
	}

	return IntentSimple
}

func containsActionVerb(lower string) bool {
	unambiguous := []string{
		"marque ", "marcar ", "agende ", "agendar ", "crie ",
		"adiciona ", "adicione ", "anota ", "anote ", "bota ", "bote ",
		"cancela ", "cancele ", "exclui ", "exclua ", "apaga ", "apague ",
		"conclui ", "conclua ", "manda ", "mande ", "envia ", "envie ",
		"reagenda ", "reagende ", "lembra ", "lembre ", "pesquisa ", "pesquise ",
	}
	for _, verb := range unambiguous {
		if strings.Contains(lower, verb) || strings.HasPrefix(lower, strings.TrimSpace(verb)) {
			return true
		}
	}

	// Formas que também são substantivos ("na agenda", "minha agenda", "a marca")
	// só contam como verbo imperativo quando não precedidas de artigo/preposição/possessivo.
	ambiguous := []string{"agenda ", "marca ", "cria "}
	nounPrefixes := []string{"na ", "da ", "a ", "minha ", "sua ", "essa ", "esta ", "pela "}
	for _, verb := range ambiguous {
		if strings.HasPrefix(lower, verb) {
			return true
		}
		if idx := strings.Index(lower, " "+verb); idx >= 0 {
			before := lower[:idx+1]
			isNoun := false
			for _, np := range nounPrefixes {
				if strings.HasSuffix(before, np) {
					isNoun = true
					break
				}
			}
			if !isNoun {
				return true
			}
		}
	}
	return false
}

func extractLastUserText(llmReq *model.LLMRequest) string {
	if llmReq == nil {
		return ""
	}
	for i := len(llmReq.Contents) - 1; i >= 0; i-- {
		c := llmReq.Contents[i]
		if c == nil || c.Role != genai.RoleUser {
			continue
		}
		var candidate strings.Builder
		for _, p := range c.Parts {
			if p != nil && p.Text != "" {
				candidate.WriteByte(' ')
				candidate.WriteString(strings.ToLower(p.Text))
			}
		}
		trimmed := strings.TrimSpace(candidate.String())
		if isSyntheticTurnContextText(trimmed) {
			continue
		}
		return trimmed
	}
	return ""
}

func extractRecentTurnContextText(llmReq *model.LLMRequest, maxUserTurns int) string {
	if llmReq == nil || maxUserTurns <= 0 {
		return ""
	}
	collected := make([]string, 0, maxUserTurns)
	for i := len(llmReq.Contents) - 1; i >= 0 && len(collected) < maxUserTurns; i-- {
		c := llmReq.Contents[i]
		if c == nil || c.Role != genai.RoleUser {
			continue
		}
		var candidate strings.Builder
		for _, p := range c.Parts {
			if p != nil && p.Text != "" {
				candidate.WriteByte(' ')
				candidate.WriteString(strings.ToLower(p.Text))
			}
		}
		trimmed := strings.TrimSpace(candidate.String())
		if isSyntheticTurnContextText(trimmed) {
			continue
		}
		collected = append(collected, trimmed)
	}
	if len(collected) == 0 {
		return ""
	}
	return strings.Join(collected, " ")
}

func resolveTurnUserText(ctx agent.Context, llmReq *model.LLMRequest) string {
	if text := extractRecentTurnContextText(llmReq, 3); text != "" {
		return text
	}
	if ctx == nil || ctx.UserContent() == nil {
		return ""
	}
	var candidate strings.Builder
	for _, p := range ctx.UserContent().Parts {
		if p != nil && p.Text != "" {
			candidate.WriteByte(' ')
			candidate.WriteString(strings.ToLower(p.Text))
		}
	}
	trimmed := strings.TrimSpace(candidate.String())
	if isSyntheticTurnContextText(trimmed) {
		return ""
	}
	return trimmed
}

func isSyntheticTurnContextText(trimmed string) bool {
	return trimmed == "" ||
		strings.HasPrefix(trimmed, "for context:") ||
		strings.HasPrefix(trimmed, "[contexto do turno]")
}
