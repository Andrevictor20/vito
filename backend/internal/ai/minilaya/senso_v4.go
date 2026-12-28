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
	return out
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
