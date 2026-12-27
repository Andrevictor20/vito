package adkengine

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

const investigativeProbeTimeout = 1200 * time.Millisecond
const maxProbeSnippetChars = 320

// InvestigativeProbeResult reúne os sinais pré-coletados em leitura segura antes da resposta do LLM.
type InvestigativeProbeResult struct {
	Decision      minilaya.TurnDecision
	SourcesQueried []string
	Findings      []string
	ProgressLabel string
}

// FormatForContext serializa os achados e a política pós-investigação (Caminhos A/B/C) para o bloco volátil.
func (r InvestigativeProbeResult) FormatForContext() string {
	if !r.Decision.Ready {
		return ""
	}
	var b strings.Builder
	fmt.Fprintf(&b, "### DECISÃO LOCAL DO TURNO (Mini-Laya v2)\n")
	fmt.Fprintf(&b, "- Registro do usuário: %s | Risco estimado: %s | Ambiguidade: %.2f/4\n",
		r.Decision.UserRegister, r.Decision.ActionRisk, r.Decision.AmbiguityScore)
	if len(r.Findings) > 0 {
		b.WriteString("### INVESTIGAÇÃO PRÉVIA (LEITURA SEGURA)\n")
		for _, f := range r.Findings {
			fmt.Fprintf(&b, "- %s\n", f)
		}
	}
	if r.Decision.AmbiguityScore >= 2.5 || len(r.Findings) > 0 {
		b.WriteString("Política pós-investigação:\n")
		b.WriteString("- Caminho A (lacuna resolvida + seguro/reversível): resolva direto e avise com naturalidade.\n")
		b.WriteString("- Caminho B (lacuna resolvida + externo/financeiro): traga a proposta pronta para confirmação em 1 toque.\n")
		b.WriteString("- Caminho C (ainda ambíguo): NUNCA pergunte aberto ('do que você está falando?'); chame `ask_user_options` com 2-4 hipóteses curtas.\n")
	}
	return strings.TrimSpace(b.String())
}

// RunInvestigativeProbe executa leituras 100% read-only em paralelo com timeout curto (~1,2 s).
func RunInvestigativeProbe(
	ctx context.Context,
	eng minilaya.DecisionEngine,
	reg *toolsets.ToolsetsRegistry,
	execCtx *domain.ToolExecutionContext,
	text string,
	channel string,
	onDelta func(ai.StreamDelta) error,
) InvestigativeProbeResult {
	dec := minilaya.EvaluateTurn(eng, minilaya.TurnSignal{Text: text, Channel: channel})
	res := InvestigativeProbeResult{Decision: dec}
	if !dec.Ready {
		return res
	}

	sources := dec.TopInvestigateSources(minilaya.DefaultInvestigateThreshold)
	if len(sources) == 0 || reg == nil || execCtx == nil {
		return res
	}

	// Emite progresso humano discreto apenas quando vai investigar de fato.
	res.ProgressLabel = buildHumanProbeLabel(sources)
	if onDelta != nil && res.ProgressLabel != "" {
		_ = onDelta(ai.StreamDelta{Type: "status", ToolName: "investigative_probe", Label: res.ProgressLabel})
	}

	probeCtx, cancel := context.WithTimeout(ctx, investigativeProbeTimeout)
	defer cancel()

	type probeFinding struct {
		src  string
		text string
	}
	var wg sync.WaitGroup
	ch := make(chan probeFinding, len(sources))

	for _, src := range sources {
		spec, ok := readOnlyProbeSpecFor(src)
		if !ok {
			continue
		}
		ts, exists := reg.Get(spec.toolset)
		if !exists || ts == nil {
			continue
		}
		res.SourcesQueried = append(res.SourcesQueried, src)
		wg.Add(1)
		go func(sourceName string, toolset domain.DomainToolset, op string, params json.RawMessage) {
			defer wg.Done()
			execRes, err := toolset.Execute(probeCtx, execCtx, op, params)
			if err != nil || execRes == nil || execRes.Status == "ERROR" || execRes.RequiresConfirmation {
				return
			}
			snippet := compactProbeText(execRes.SummaryForLLM, maxProbeSnippetChars)
			if snippet != "" {
				ch <- probeFinding{src: sourceName, text: snippet}
			}
		}(src, ts, spec.operation, spec.params)
	}

	wg.Wait()
	close(ch)

	for item := range ch {
		res.Findings = append(res.Findings, fmt.Sprintf("[%s] %s", item.src, item.text))
	}
	return res
}

type probeSpec struct {
	toolset   domain.ToolsetName
	operation string
	params    json.RawMessage
}

func readOnlyProbeSpecFor(source string) (probeSpec, bool) {
	switch source {
	case "calendar":
		return probeSpec{toolset: domain.ToolsetCalendar, operation: "calendar_list_events", params: json.RawMessage(`{"limit":5}`)}, true
	case "tasks":
		return probeSpec{toolset: domain.ToolsetTaskPending, operation: "todo_list", params: json.RawMessage(`{"limit":5}`)}, true
	case "finance":
		return probeSpec{toolset: domain.ToolsetFinance, operation: "finance_get_summary", params: json.RawMessage(`{}`)}, true
	case "memory":
		return probeSpec{toolset: domain.ToolsetMemoryProfile, operation: "memory_search", params: json.RawMessage(`{"limit":3}`)}, true
	default:
		// whatsapp/gmail só entram se houver leitura rápida dedicada no futuro; nunca envia/altera aqui.
		return probeSpec{}, false
	}
}

func buildHumanProbeLabel(sources []string) string {
	var labels []string
	seen := map[string]bool{}
	for _, s := range sources {
		var lbl string
		switch s {
		case "calendar":
			lbl = "agenda"
		case "gmail":
			lbl = "e-mails"
		case "whatsapp":
			lbl = "mensagens"
		case "finance":
			lbl = "finanças"
		case "tasks":
			lbl = "tarefas"
		case "memory":
			lbl = "memória"
		}
		if lbl != "" && !seen[lbl] {
			seen[lbl] = true
			labels = append(labels, lbl)
		}
	}
	if len(labels) == 0 {
		return ""
	}
	if len(labels) == 1 {
		return "Dando uma olhada em " + labels[0] + "..."
	}
	last := labels[len(labels)-1]
	return "Dando uma olhada em " + strings.Join(labels[:len(labels)-1], ", ") + " e " + last + "..."
}

func compactProbeText(s string, maxChars int) string {
	clean := strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
	if clean == "" {
		return ""
	}
	if len(clean) <= maxChars {
		return clean
	}
	return strings.TrimSpace(clean[:maxChars]) + "…"
}
