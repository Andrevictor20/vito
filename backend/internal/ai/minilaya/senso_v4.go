package minilaya

import (
	"fmt"
	"strings"
)

// SensoV4Decision unifica em um único contrato calibrado todos os 12 cabeçotes locais:
// - Cognitivos/investigativos (ambiguity, investigate, register, action_risk, effort)
// - Neurais multi-turno (web_search, memory, frustration, model_tier, calibração por canal)
// Elimina blocos duplicados e divergência entre EffortTier e ModelTier.
type SensoV4Decision struct {
	Ready              bool               `json:"ready"`
	AmbiguityScore     float32            `json:"ambiguity_score"`
	InvestigateSources map[string]float32 `json:"investigate_sources,omitempty"`
	UserRegister       string             `json:"user_register"`
	RegisterConfidence float32            `json:"register_confidence"`
	ActionRisk         string             `json:"action_risk"`
	RiskConfidence     float32            `json:"risk_confidence"`
	EffortTier         string             `json:"effort_tier"` // fast_chat | investigative_agent | deep_reasoning
	ModelTier          string             `json:"model_tier"`  // fast | standard | reasoning
	NeedsWebSearch     bool               `json:"needs_web_search"`
	MemoryWorthiness   bool               `json:"memory_worthiness"`
	FrustrationRepair  bool               `json:"frustration_repair"`
	Calibration        ChannelCalibration `json:"calibration"`
}

// EvaluateSensoV4 produz uma única decisão coerente combinando o motor base e o MLP Senso.
// Aplica precedência determinística (FrustrationRepair / ModelTier="reasoning" promovem EffortTier)
// e protege registro PT-BR contra falsos "urgent" em gírias cotidianas (ex.: "Mano, ...").
func EvaluateSensoV4(base TurnDecision, senso SensoDecision, text string) SensoV4Decision {
	out := SensoV4Decision{
		Ready:              base.Ready || senso.Ready,
		AmbiguityScore:     base.AmbiguityScore,
		InvestigateSources: base.InvestigateSources,
		UserRegister:       base.UserRegister,
		RegisterConfidence: base.RegisterConfidence,
		ActionRisk:         base.ActionRisk,
		RiskConfidence:     base.RiskConfidence,
		EffortTier:         base.EffortTier,
		ModelTier:          senso.ModelTier,
		NeedsWebSearch:     senso.NeedsWebSearch,
		MemoryWorthiness:   senso.MemoryWorthiness,
		FrustrationRepair:  senso.FrustrationRepair,
		Calibration:        senso.Calibration,
	}
	if out.UserRegister == "" {
		out.UserRegister = "casual"
	}
	if out.ActionRisk == "" {
		out.ActionRisk = "read_only"
	}
	if out.EffortTier == "" {
		out.EffortTier = "fast_chat"
	}
	if out.ModelTier == "" {
		switch out.EffortTier {
		case "deep_reasoning":
			out.ModelTier = "reasoning"
		case "investigative_agent":
			out.ModelTier = "standard"
		default:
			out.ModelTier = "fast"
		}
	}
	// Precedência única: Senso v4 resolve divergência entre EffortTier e ModelTier.
	if out.FrustrationRepair || out.ModelTier == "reasoning" {
		out.EffortTier = "deep_reasoning"
		out.ModelTier = "reasoning"
	} else if out.EffortTier == "deep_reasoning" {
		out.ModelTier = "reasoning"
	}
	// Correção PT-BR observada em produção: "Mano, ..." sem urgência real não é "urgent".
	lower := strings.ToLower(strings.TrimSpace(text))
	if out.UserRegister == "urgent" && hasCasualSlangPTBR(lower) && !hasRealUrgencyPTBR(lower) {
		out.UserRegister = "slang"
	}
	// Pós-calibração PT-BR: consultas explícitas somente-leitura sem verbo imperativo de escrita
	// nunca podem retornar ActionRisk == "reversible_write" ou "external_or_financial".
	if (out.ActionRisk == "reversible_write" || out.ActionRisk == "external_or_financial") && isExplicitReadOnlyQueryPTBR(lower) && !hasImperativeWriteVerbPTBR(lower) {
		out.ActionRisk = "read_only"
	}
	// Pós-calibração PT-BR: consultas de assinaturas/contas fixas recorrentes exigem investigação financeira real.
	if hasFinanceRecurringCuePTBR(lower) {
		if out.InvestigateSources == nil {
			out.InvestigateSources = make(map[string]float32)
		}
		if out.InvestigateSources["finance"] < 0.92 {
			out.InvestigateSources["finance"] = 0.92
		}
		if out.EffortTier == "fast_chat" {
			out.EffortTier = "investigative_agent"
			if out.ModelTier == "fast" || out.ModelTier == "" {
				out.ModelTier = "standard"
			}
		}
	}
	// Pós-calibração PT-BR: sinais de @menção explícita ([Usar integração: ou múltiplos domínios via vírgula)
	// promovem deterministicamente EffortTier="deep_reasoning" e ModelTier="reasoning".
	if hasExplicitIntegrationMention(text) {
		out.EffortTier = "deep_reasoning"
		out.ModelTier = "reasoning"
	}
	return out
}

// SensoV4Runtime unifica o motor base (DecisionEngine) e o MLP Senso (opcional/nil-safe)
// em um único ponto de entrada para avaliação cognitiva e geração de embeddings locais.
type SensoV4Runtime struct {
	Base  DecisionEngine
	Senso *SensoEngine
}

// NewSensoV4Runtime cria um runtime unificado Senso v4.
func NewSensoV4Runtime(base DecisionEngine, senso *SensoEngine) *SensoV4Runtime {
	return &SensoV4Runtime{Base: base, Senso: senso}
}

// Ready informa se pelo menos um dos motores locais está disponível.
func (r *SensoV4Runtime) Ready() bool {
	if r == nil {
		return false
	}
	if r.Base != nil && r.Base.Ready() {
		return true
	}
	if r.Senso != nil && r.Senso.Ready() {
		return true
	}
	return false
}

// Evaluate executa base + senso (se disponível) e devolve uma decisão SensoV4Decision calibrada.
func (r *SensoV4Runtime) Evaluate(text, channel string, multiTurnCtx MultiTurnContext) SensoV4Decision {
	if r == nil {
		return SensoV4Decision{}
	}
	var baseDec TurnDecision
	if r.Base != nil && r.Base.Ready() {
		baseDec = EvaluateTurn(r.Base, TurnSignal{Text: text, Channel: channel})
	}
	var sensoDec SensoDecision
	if r.Senso != nil && r.Senso.Ready() {
		sensoDec = r.Senso.Evaluate(text, channel, multiTurnCtx)
	}
	return EvaluateSensoV4(baseDec, sensoDec, text)
}

// Embed gera o embedding local usando o motor base quando disponível e nil-safe.
func (r *SensoV4Runtime) Embed(text string) []float32 {
	if r == nil || r.Base == nil || !r.Base.Ready() {
		return nil
	}
	return r.Base.Embed(text)
}

// FormatUnifiedBlock gera UM ÚNICO bloco compacto para o contexto volátil do turno.
func (d SensoV4Decision) FormatUnifiedBlock(findings []string) string {
	if !d.Ready {
		return ""
	}
	var b strings.Builder
	fmt.Fprintf(&b, "### VITO SENSO v4 (DECISÃO LOCAL UNIFICADA · tier=%s · esforço=%s)\n", d.ModelTier, d.EffortTier)
	fmt.Fprintf(&b, "- Registro: %s | Risco: %s | Ambiguidade: %.2f/4\n", d.UserRegister, d.ActionRisk, d.AmbiguityScore)
	if d.NeedsWebSearch {
		b.WriteString("- Fato atual/externo detectado: consulte a busca web antes de citar números ou notícias.\n")
	}
	if d.MemoryWorthiness {
		b.WriteString("- Preferência durável detectada: considere salvar na memória e confirmar em 1 frase natural.\n")
	}
	if d.FrustrationRepair {
		b.WriteString("- Sinal de correção/insatisfação: reconheça direto em 1 frase humana e corrija imediatamente.\n")
	}
	if d.Calibration.PreferShortVoice {
		b.WriteString("- Canal de voz: resposta ultra-curta e natural (1–2 frases).\n")
	}
	if d.Calibration.StrictRiskGuard {
		b.WriteString("- Canal de mensageria: reforce confirmação explícita antes de ações externas ou financeiras.\n")
	}
	if len(findings) > 0 {
		b.WriteString("Investigação prévia (leitura segura):\n")
		for _, f := range findings {
			fmt.Fprintf(&b, "- %s\n", f)
		}
	}
	if d.AmbiguityScore >= 2.5 || len(findings) > 0 {
		b.WriteString("Política: resolva direto se seguro; proponha em 1 toque se externo/financeiro; se ainda ambíguo, use `ask_user_options`.\n")
	}
	return strings.TrimSpace(b.String())
}

func hasCasualSlangPTBR(s string) bool {
	for _, tok := range []string{"mano", "véi", "vei", "cara,", "bora", "blz", "suave", "dá boa", "da boa"} {
		if strings.Contains(s, tok) {
			return true
		}
	}
	return false
}

func hasRealUrgencyPTBR(s string) bool {
	for _, tok := range []string{"urgente", "agora", "socorro", "emergência", "emergencia", "correndo", "atrasad"} {
		if strings.Contains(s, tok) {
			return true
		}
	}
	return false
}

func isExplicitReadOnlyQueryPTBR(s string) bool {
	for _, tok := range []string{
		"só consulta", "so consulta",
		"não cria nada", "nao cria nada",
		"verifica se", "quais", "me diz",
	} {
		if strings.Contains(s, tok) {
			return true
		}
	}
	return false
}

func hasImperativeWriteVerbPTBR(s string) bool {
	cleaned := s
	for _, neg := range []string{
		"não cria", "nao cria", "não crie", "nao crie", "sem criar",
		"não agenda", "nao agenda", "não agende", "nao agende",
		"não marca", "nao marca", "não marque", "nao marque",
		"não envia", "nao envia", "não envie", "nao envie",
		"não manda", "nao manda", "não mande", "nao mande",
		"não apaga", "nao apaga", "não apague", "nao apague",
		"não remove", "nao remove", "não remova", "nao remova",
		"não altera", "nao altera", "não altere", "nao altere",
		"não cancela", "nao cancela", "não cancele", "nao cancele",
		"não paga", "nao paga", "não pague", "nao pague",
	} {
		cleaned = strings.ReplaceAll(cleaned, neg, "")
	}
	for _, tok := range []string{
		"crie ", "cria ", "agende ", "agenda ", "marque ", "marca ",
		"envie ", "mande ", "manda ", "apague ", "delete ", "remova ",
		"atualize ", "altere ", "cancele ", "pague ", "transfira ",
	} {
		if strings.Contains(cleaned, tok) {
			return true
		}
	}
	return false
}

func hasFinanceRecurringCuePTBR(lower string) bool {
	for _, neg := range []string{"plano do vito", "vito pro", "meu plano", "upgrade"} {
		if strings.Contains(lower, neg) {
			return false
		}
	}
	for _, tok := range []string{
		"assinatura", "assinaturas",
		"conta fixa", "contas fixas",
		"recorrent",
		"despesa fixa", "despesas fixas",
		"gasto fixo", "gastos fixos",
		"mensalidade",
	} {
		if strings.Contains(lower, tok) {
			return true
		}
	}
	return false
}

func hasExplicitIntegrationMention(text string) bool {
	if strings.Contains(text, "[Usar integração:") {
		return true
	}
	lower := strings.ToLower(text)
	if !strings.Contains(lower, ",") || !strings.Contains(lower, "@") {
		return false
	}
	mentions := 0
	for _, part := range strings.Split(lower, ",") {
		if strings.Contains(strings.TrimSpace(part), "@") {
			mentions++
		}
	}
	return mentions >= 2
}
