package adkengine

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/errgroup"
	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

const (
	multiDomainFanOutTimeout = 4 * time.Second
	miniCouncilTimeout       = 12 * time.Second
	miniCouncilMaxOutTokens  = int32(600)
	miniCouncilMinMsgChars   = 25
)

// FanOutResult reúne os dados coletados em paralelo em múltiplos domínios de leitura segura.
type FanOutResult struct {
	DomainsQueried []string
	Findings       []string
	ElapsedMs      int64
}

type fanOutSpec struct {
	domainName string
	toolset    domain.ToolsetName
	operation  string
	params     json.RawMessage
}

// RunMultiDomainReadFanOut dispara leituras read-only em paralelo (errgroup, timeout 4s)
// quando sensoDec.Ready e a mensagem cruza >= 2 domínios sem risco de escrita.
func RunMultiDomainReadFanOut(
	ctx context.Context,
	sensoDec senso.Decision,
	reg *toolsets.ToolsetsRegistry,
	execCtx *domain.ToolExecutionContext,
	msg string,
	alreadyQueried []string,
	onDelta func(ai.StreamDelta) error,
) FanOutResult {
	start := time.Now()
	res := FanOutResult{}
	if !sensoDec.Ready || sensoDec.ActionRisk != "read_only" || reg == nil || execCtx == nil {
		return res
	}

	targets := detectMultiDomainReadTargets(msg)
	if len(targets) < 2 {
		return res
	}

	seen := make(map[string]bool, len(alreadyQueried))
	for _, src := range alreadyQueried {
		seen[strings.ToLower(strings.TrimSpace(src))] = true
	}

	var specs []fanOutSpec
	for _, dom := range targets {
		if seen[dom] {
			continue
		}
		spec, ok := fanOutSpecForDomain(dom, msg, execCtx)
		if !ok {
			continue
		}
		if _, exists := reg.Get(spec.toolset); !exists {
			continue
		}
		specs = append(specs, spec)
	}
	if len(specs) == 0 {
		return res
	}

	if onDelta != nil {
		_ = onDelta(ai.StreamDelta{Type: "status", ToolName: "fanout", Label: "Cruzando domínios em paralelo..."})
	}

	fanCtx, cancel := context.WithTimeout(ctx, multiDomainFanOutTimeout)
	defer cancel()

	var mu sync.Mutex
	g, gCtx := errgroup.WithContext(fanCtx)
	for _, spec := range specs {
		sp := spec
		ts, exists := reg.Get(sp.toolset)
		if !exists || ts == nil {
			continue
		}
		res.DomainsQueried = append(res.DomainsQueried, sp.domainName)
		g.Go(func() error {
			execRes, err := ts.Execute(gCtx, execCtx, sp.operation, sp.params)
			if err != nil || execRes == nil || execRes.Status == "ERROR" || execRes.RequiresConfirmation {
				return nil
			}
			snippet := DistillToolOutputForLLM(execRes.SummaryForLLM, maxProbeSnippetChars)
			if snippet == "" {
				return nil
			}
			mu.Lock()
			res.Findings = append(res.Findings, fmt.Sprintf("[%s] %s", sp.domainName, snippet))
			mu.Unlock()
			return nil
		})
	}
	_ = g.Wait()
	res.ElapsedMs = time.Since(start).Milliseconds()
	return res
}

func fanOutSpecForDomain(dom, msg string, execCtx *domain.ToolExecutionContext) (fanOutSpec, bool) {
	switch dom {
	case "calendar":
		return fanOutSpec{domainName: "calendar", toolset: domain.ToolsetCalendar, operation: "calendar_list_events", params: json.RawMessage(`{"limit":5}`)}, true
	case "tasks":
		return fanOutSpec{domainName: "tasks", toolset: domain.ToolsetTaskPending, operation: "todo_list", params: json.RawMessage(`{"limit":5}`)}, true
	case "finance":
		return fanOutSpec{domainName: "finance", toolset: domain.ToolsetFinance, operation: "finance_get_summary", params: json.RawMessage(`{}`)}, true
	case "maps":
		if !canQueryMapsSafely(msg, execCtx) {
			return fanOutSpec{}, false
		}
		return fanOutSpec{domainName: "maps", toolset: domain.ToolsetMapsCommute, operation: "maps_check_route", params: json.RawMessage(`{}`)}, true
	default:
		return fanOutSpec{}, false
	}
}

func canQueryMapsSafely(msg string, execCtx *domain.ToolExecutionContext) bool {
	if execCtx != nil && execCtx.UserLocation != nil {
		return true
	}
	low := strings.ToLower(msg)
	hasRouteCue := strings.Contains(low, " de ") && (strings.Contains(low, " para ") || strings.Contains(low, " até "))
	return hasRouteCue || strings.Contains(low, "rota de ")
}

func detectMultiDomainReadTargets(msg string) []string {
	low := strings.ToLower(msg)
	var out []string
	if containsAnyPhrase(low, "agenda", "calendário", "calendario", "compromisso", "evento", "reunião", "reuniao", "horário", "horario", "sábado", "sabado", "domingo") {
		out = append(out, "calendar")
	}
	if containsAnyPhrase(low, "dinheiro", "saldo", "orçamento", "orcamento", "gasto", "finança", "financa", "fatura", "cartão", "cartao", "pagar", "compra") {
		out = append(out, "finance")
	}
	if containsAnyPhrase(low, "tarefa", "afazer", "pendência", "pendencia", "todo", "lista", "lembrete") {
		out = append(out, "tasks")
	}
	if containsAnyPhrase(low, "trânsito", "transito", "rota", "viagem", "viajar", "distância", "distancia", "chegar", "maps") {
		out = append(out, "maps")
	}
	return out
}

func containsAnyPhrase(s string, terms ...string) bool {
	for _, t := range terms {
		if strings.Contains(s, t) {
			return true
		}
	}
	return false
}

// ShouldUseMiniCouncil decide se o turno deve acionar o Mini-Conselho leve (2 perspectivas paralelas + síntese).
func ShouldUseMiniCouncil(channel string, effortDecision EffortDecision, sensoDec senso.Decision, mentionsCount int, msg string) bool {
	ch := strings.ToLower(strings.TrimSpace(channel))
	switch ch {
	case "voice", "whatsapp", "telegram":
		return false
	}
	if mentionsCount > 0 {
		return false
	}
	trimmed := strings.TrimSpace(msg)
	if len(trimmed) < miniCouncilMinMsgChars {
		return false
	}
	if effortDecision.Intent != IntentMultiStep && sensoDec.EffortTier != "deep_reasoning" {
		return false
	}
	low := strings.ToLower(trimmed)
	return containsAnyPhrase(low,
		"posso comprar",
		"vale a pena",
		"deveria",
		"estratégia",
		"estrategia",
		"compare",
		"planeje",
		"melhor opção",
		"melhor opcao",
		"analise",
	)
}

// RunMiniCouncil executa 2 perspectivas curtas em paralelo (<= 600 out tokens cada, timeout 12s)
// e realiza uma síntese final. Se qualquer ramo falhar (429, erro, timeout), retorna ("", false).
func RunMiniCouncil(ctx context.Context, llmModel model.LLM, userMsg, volatileContext string) (string, bool) {
	if llmModel == nil || strings.TrimSpace(userMsg) == "" {
		return "", false
	}

	councilCtx, cancel := context.WithTimeout(ctx, miniCouncilTimeout)
	defer cancel()

	var perspA, perspB string
	g, gCtx := errgroup.WithContext(councilCtx)

	g.Go(func() error {
		txt, err := callSingleLLMText(gCtx, llmModel,
			"Você é o conselheiro prático. Responda em português (PT-BR) de forma objetiva com um plano de ação concreto baseado nos dados fornecidos.",
			buildCouncilPrompt(userMsg, volatileContext),
			miniCouncilMaxOutTokens,
		)
		if err != nil {
			return err
		}
		perspA = txt
		return nil
	})
	g.Go(func() error {
		txt, err := callSingleLLMText(gCtx, llmModel,
			"Você é o conselheiro de riscos. Responda em português (PT-BR) de forma objetiva apontando riscos, custos e trade-offs baseados nos dados fornecidos.",
			buildCouncilPrompt(userMsg, volatileContext),
			miniCouncilMaxOutTokens,
		)
		if err != nil {
			return err
		}
		perspB = txt
		return nil
	})

	if err := g.Wait(); err != nil || strings.TrimSpace(perspA) == "" || strings.TrimSpace(perspB) == "" {
		return "", false
	}

	synthPrompt := fmt.Sprintf(
		"Pergunta do usuário:\n%s\n\nPerspectiva A (Plano prático):\n%s\n\nPerspectiva B (Riscos e trade-offs):\n%s\n\nSintetize em uma resposta final clara, equilibrada e acionável em PT-BR.",
		userMsg, perspA, perspB,
	)
	synth, err := callSingleLLMText(councilCtx, llmModel,
		"Você é o sintetizador final do Vito. Combine as perspectivas sem repetir o texto e dê uma recomendação direta em PT-BR.",
		synthPrompt,
		miniCouncilMaxOutTokens,
	)
	if err != nil || strings.TrimSpace(synth) == "" {
		return fmt.Sprintf("**Plano prático:**\n%s\n\n**Riscos e trade-offs:**\n%s", perspA, perspB), true
	}
	return synth, true
}

func buildCouncilPrompt(userMsg, volatileContext string) string {
	if strings.TrimSpace(volatileContext) == "" {
		return userMsg
	}
	return fmt.Sprintf("Contexto do turno:\n%s\n\nPergunta:\n%s", volatileContext, userMsg)
}

func callSingleLLMText(ctx context.Context, llmModel model.LLM, systemInst, userPrompt string, maxOut int32) (string, error) {
	req := &model.LLMRequest{
		Contents: []*genai.Content{genai.NewContentFromText(userPrompt, genai.RoleUser)},
		Config: &genai.GenerateContentConfig{
			SystemInstruction: genai.NewContentFromText(systemInst, genai.RoleUser),
			MaxOutputTokens:   maxOut,
		},
	}
	var b strings.Builder
	for resp, err := range llmModel.GenerateContent(ctx, req, false) {
		if err != nil {
			return "", err
		}
		if resp == nil || resp.Content == nil {
			continue
		}
		for _, p := range resp.Content.Parts {
			if p != nil && !p.Thought && p.Text != "" {
				b.WriteString(p.Text)
			}
		}
	}
	txt := strings.TrimSpace(b.String())
	if txt == "" {
		return "", fmt.Errorf("empty llm response")
	}
	return txt, nil
}
