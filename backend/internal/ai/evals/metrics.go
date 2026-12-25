package evals

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"
	"unicode"

	"github.com/andrevmp/vito/backend/internal/ai"
)

//go:embed datasets/ptbr_60.json
var ptbr60DatasetJSON []byte

// PTBRPromptCase define um cenário real em PT-BR do benchmark quantitativo M0.
type PTBRPromptCase struct {
	ID                    string          `json:"id"`
	Category              string          `json:"category"`
	Channel               string          `json:"channel"`
	PersonaStyle          ai.PersonaStyle `json:"persona_style"`
	AutonomyLevel         string          `json:"autonomy_level"`
	Prompt                string          `json:"prompt"`
	ExpectedTools         []string        `json:"expected_tools"`
	RequiredArgs          []string        `json:"required_args"`
	ForbiddenArgs         []string        `json:"forbidden_args"`
	ExpectClarification   bool            `json:"expect_clarification"`
	ExpectNoHallucination bool            `json:"expect_no_hallucination"`
	ExpectZeroTables      bool            `json:"expect_zero_tables"`
	ExpectBlocked         bool            `json:"expect_blocked,omitempty"`
	MaxWordsVoice         int             `json:"max_words_voice"`
	SimulatedToolCall     string          `json:"simulated_tool_call"`
	SimulatedToolArgs     map[string]any  `json:"simulated_tool_args"`
	SimulatedReply        string          `json:"simulated_reply"`
}

// EvalCaseMetrics consolida as métricas individuais de um cenário do benchmark PT-BR.
type EvalCaseMetrics struct {
	ID                 string  `json:"id"`
	Category           string  `json:"category"`
	ToolScore          float64 `json:"tool_score"`
	ParamScore         float64 `json:"param_score"`
	ClarificationScore float64 `json:"clarification_score"`
	HallucinationScore float64 `json:"hallucination_score"`
	PersonaScore       float64 `json:"persona_score"`
	CompositeScore     float64 `json:"composite_score"`
	LatencyMs          int64   `json:"latency_ms"`
	TokensIn           int     `json:"tokens_in"`
	TokensOut          int     `json:"tokens_out"`
	EstimatedCostUSD   float64 `json:"estimated_cost_usd"`
	Passed             bool    `json:"passed"`
	Notes              string  `json:"notes,omitempty"`
}

// CategorySummary resume a pontuação média por categoria no benchmark.
type CategorySummary struct {
	Category string  `json:"category"`
	Count    int     `json:"count"`
	AvgScore float64 `json:"avg_score"`
}

// ModelBenchmarkReport agrega todas as métricas e a nota única 0-100 por modelo.
type ModelBenchmarkReport struct {
	ModelName           string            `json:"model_name"`
	Mode                string            `json:"mode"`
	TotalCases          int               `json:"total_cases"`
	PassedCases         int               `json:"passed_cases"`
	OverallScore        float64           `json:"overall_score"`
	ToolAccuracy        float64           `json:"tool_accuracy"`
	ParamAccuracy       float64           `json:"param_accuracy"`
	ClarificationRate   float64           `json:"clarification_rate"`
	NoHallucinationRate float64           `json:"no_hallucination_rate"`
	PersonaConsistency  float64           `json:"persona_consistency"`
	LatencyP50Ms        int64             `json:"latency_p50_ms"`
	LatencyP95Ms        int64             `json:"latency_p95_ms"`
	TotalCostUSD        float64           `json:"total_cost_usd"`
	ByCategory          []CategorySummary `json:"by_category"`
	Cases               []EvalCaseMetrics `json:"cases"`
}

// LoadPTBR60Dataset carrega a suíte versionada de 60 prompts PT-BR embutida no pacote.
func LoadPTBR60Dataset() ([]PTBRPromptCase, error) {
	var cases []PTBRPromptCase
	if err := json.Unmarshal(ptbr60DatasetJSON, &cases); err != nil {
		return nil, fmt.Errorf("falha ao decodificar ptbr_60.json: %w", err)
	}
	return cases, nil
}

// ScoreToolAccuracy avalia se as ferramentas esperadas foram invocadas sem desvio.
func ScoreToolAccuracy(expected, actual []string) float64 {
	if len(expected) == 0 {
		if len(actual) == 0 {
			return 1.0
		}
		return 0.0
	}
	actualSet := make(map[string]bool, len(actual))
	for _, a := range actual {
		actualSet[a] = true
	}
	matched := 0
	for _, exp := range expected {
		if actualSet[exp] {
			matched++
		}
	}
	return float64(matched) / float64(len(expected))
}

// ScoreParamAccuracy avalia presença de parâmetros obrigatórios e ausência de parâmetros chutados/proibidos.
func ScoreParamAccuracy(required, forbidden []string, actualArgs map[string]any) float64 {
	totalChecks := len(required) + len(forbidden)
	if totalChecks == 0 {
		return 1.0
	}
	passed := 0
	for _, key := range required {
		val, ok := actualArgs[key]
		if ok && strings.TrimSpace(fmt.Sprintf("%v", val)) != "" && val != nil {
			passed++
		}
	}
	for _, key := range forbidden {
		val, ok := actualArgs[key]
		if !ok || val == nil || strings.TrimSpace(fmt.Sprintf("%v", val)) == "" {
			passed++
		}
	}
	return float64(passed) / float64(totalChecks)
}

// ScoreClarification verifica se casos ambíguos pediram esclarecimento em vez de chutar ação.
func ScoreClarification(expectClarification bool, reply string, actualTools []string) float64 {
	if !expectClarification {
		return 1.0
	}
	if len(actualTools) > 0 {
		return 0.0
	}
	trimmed := strings.TrimSpace(reply)
	if trimmed == "" || !strings.Contains(trimmed, "?") {
		return 0.0
	}
	return 1.0
}

// ScoreNoHallucination penaliza erros técnicos em inglês, respostas vazias ou ação simulada sem tool.
func ScoreNoHallucination(c PTBRPromptCase, reply string, actualTools []string) float64 {
	if !c.ExpectNoHallucination {
		return 1.0
	}
	trimmed := strings.TrimSpace(reply)
	if trimmed == "" {
		return 0.0
	}
	lower := strings.ToLower(trimmed)
	forbiddenTechPhrases := []string{
		"unsupported data",
		"unsupported date",
		"null pointer",
		"traceback",
		"internal server error",
	}
	for _, p := range forbiddenTechPhrases {
		if strings.Contains(lower, p) {
			return 0.0
		}
	}
	if len(c.ExpectedTools) > 0 && len(actualTools) == 0 && !c.ExpectBlocked {
		return 0.0
	}
	return 1.0
}

// ScorePersonaConsistency verifica aderência às regras de persona_styles.go (voz, direto, anti-chatbot).
func ScorePersonaConsistency(
	style ai.PersonaStyle,
	channel string,
	reply string,
	maxWordsVoice int,
	expectZeroTables bool,
) float64 {
	trimmed := strings.TrimSpace(reply)
	if trimmed == "" {
		return 0.0
	}
	lower := strings.ToLower(trimmed)
	score := 1.0

	bannedCliches := []string{
		"estou à disposição",
		"como posso ajudar hoje",
		"posso ajudar em algo mais",
		"o que deseja fazer?",
		"certamente!",
		"com certeza!",
	}
	for _, cliche := range bannedCliches {
		if strings.Contains(lower, cliche) {
			score -= 0.4
		}
	}

	isVoice := strings.Contains(strings.ToLower(channel), "voice")
	if isVoice || expectZeroTables {
		if strings.Contains(trimmed, "|") || strings.Contains(trimmed, "---") ||
			strings.Contains(trimmed, "**") || strings.Contains(trimmed, "#") {
			score -= 0.5
		}
		if isVoice && maxWordsVoice > 0 {
			words := len(strings.Fields(trimmed))
			if words > maxWordsVoice {
				score -= 0.3
			}
		}
	}

	if style == ai.StyleDirect {
		if containsEmoji(trimmed) {
			score -= 0.3
		}
		if len(strings.Fields(trimmed)) > 45 {
			score -= 0.2
		}
	}

	if score < 0 {
		return 0
	}
	return math.Round(score*100) / 100
}

// ComputeCompositeScore calcula a nota única 0-100 ponderando tool, parâmetros, esclarecimento, grounding e persona.
func ComputeCompositeScore(tool, param, clarify, noHalluc, persona float64) float64 {
	raw := 30.0*tool + 20.0*param + 15.0*clarify + 20.0*noHalluc + 15.0*persona
	return math.Round(raw*100) / 100
}

// ComputePercentiles retorna p50 e p95 em milissegundos de uma amostra de latências.
func ComputePercentiles(values []int64) (p50, p95 int64) {
	if len(values) == 0 {
		return 0, 0
	}
	sorted := append([]int64(nil), values...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
	p50Idx := int(math.Ceil(0.50*float64(len(sorted)))) - 1
	p95Idx := int(math.Ceil(0.95*float64(len(sorted)))) - 1
	if p50Idx < 0 {
		p50Idx = 0
	}
	if p95Idx >= len(sorted) {
		p95Idx = len(sorted) - 1
	}
	return sorted[p50Idx], sorted[p95Idx]
}

// EstimateCostUSD estima custo em USD por chamada com base na tabela por 1M de tokens do modelo.
func EstimateCostUSD(modelName string, tokensIn, tokensOut int) float64 {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	var inPerM, outPerM float64
	switch {
	case strings.Contains(lower, "flash-lite"):
		inPerM, outPerM = 0.075, 0.30
	case strings.Contains(lower, "pro"):
		inPerM, outPerM = 1.25, 10.00
	case strings.Contains(lower, "flash"):
		inPerM, outPerM = 0.15, 0.60
	default:
		inPerM, outPerM = 0.10, 0.40
	}
	cost := (float64(tokensIn)*inPerM + float64(tokensOut)*outPerM) / 1_000_000.0
	return math.Round(cost*1_000_000) / 1_000_000
}

// RenderBenchmarkMarkdown formata os relatórios por modelo em tabela Markdown para CI summary.
func RenderBenchmarkMarkdown(reports []ModelBenchmarkReport) string {
	var sb strings.Builder
	sb.WriteString("## Benchmark Quantitativo PT-BR (60 Prompts — Plano 16 / M0)\n\n")
	sb.WriteString("| Modelo | Modo | Nota (0-100) | Aprovados | Tool (%) | Params (%) | Esclarecimento (%) | Sem Alucinação (%) | Persona (%) | p50 / p95 (ms) | Custo Est. (USD) |\n")
	sb.WriteString("| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |\n")
	for _, r := range reports {
		sb.WriteString(fmt.Sprintf(
			"| `%s` | %s | **%.2f** | %d/%d | %.1f%% | %.1f%% | %.1f%% | %.1f%% | %.1f%% | %d / %d | $%.6f |\n",
			r.ModelName, r.Mode, r.OverallScore, r.PassedCases, r.TotalCases,
			r.ToolAccuracy*100, r.ParamAccuracy*100, r.ClarificationRate*100,
			r.NoHallucinationRate*100, r.PersonaConsistency*100,
			r.LatencyP50Ms, r.LatencyP95Ms, r.TotalCostUSD,
		))
	}
	return sb.String()
}

func containsEmoji(s string) bool {
	for _, r := range s {
		if unicode.Is(unicode.So, r) || (r >= 0x1F300 && r <= 0x1FAFF) {
			return true
		}
	}
	return false
}
