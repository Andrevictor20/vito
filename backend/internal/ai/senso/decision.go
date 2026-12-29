package senso

import (
	"fmt"
	"math"
	"strings"
)

// MultiTurnContext carrega os 8 sinais leves do turno anterior.
type MultiTurnContext struct {
	PrevDomainCalendar float32
	PrevDomainFinance  float32
	PrevDomainTasks    float32
	PrevDomainComms    float32
	HasPendingConfirm  float32
	ScreenLensFinance  float32
	ScreenLensPlans    float32
	TurnCountNorm      float32
}

func (c MultiTurnContext) toSlice() [8]float32 {
	return [8]float32{
		c.PrevDomainCalendar, c.PrevDomainFinance, c.PrevDomainTasks, c.PrevDomainComms,
		c.HasPendingConfirm, c.ScreenLensFinance, c.ScreenLensPlans, c.TurnCountNorm,
	}
}

// ChannelCalibration ajusta limiares de decisão de acordo com o canal (App, Voz, WhatsApp/Telegram).
type ChannelCalibration struct {
	WebSearchThreshold   float32
	MemoryThreshold      float32
	FrustrationThreshold float32
	PreferShortVoice     bool
	StrictRiskGuard      bool
}

// GetChannelCalibration retorna a calibração específica do canal.
func GetChannelCalibration(channel string) ChannelCalibration {
	ch := strings.ToLower(strings.TrimSpace(channel))
	switch {
	case strings.Contains(ch, "voice"):
		return ChannelCalibration{WebSearchThreshold: 0.78, MemoryThreshold: 0.80, FrustrationThreshold: 0.65, PreferShortVoice: true}
	case ch == "whatsapp" || ch == "telegram":
		return ChannelCalibration{WebSearchThreshold: 0.72, MemoryThreshold: 0.75, FrustrationThreshold: 0.68, StrictRiskGuard: true}
	default:
		return ChannelCalibration{WebSearchThreshold: 0.70, MemoryThreshold: 0.72, FrustrationThreshold: 0.68}
	}
}

// Decision unifica em um único contrato calibrado todos os cabeçotes lineares e MLP do Vito Senso v5.
type Decision struct {
	Ready              bool               `json:"ready"`
	AmbiguityScore     float32            `json:"ambiguity_score"`
	InvestigateSources map[string]float32 `json:"investigate_sources,omitempty"`
	UserRegister       string             `json:"user_register"`
	RegisterConfidence float32            `json:"register_confidence"`
	ActionRisk         string             `json:"action_risk"`
	RiskConfidence     float32            `json:"risk_confidence"`
	EffortTier         string             `json:"effort_tier"` // fast_chat | investigative_agent | deep_reasoning
	EffortRawLabel     string             `json:"effort_raw_label"`
	EffortRawConf      float32            `json:"effort_raw_conf"`
	ModelTier          string             `json:"model_tier"` // fast | standard | reasoning
	ModelTierConf      float32            `json:"model_tier_conf"`
	NeedsWebSearch     bool               `json:"needs_web_search"`
	WebSearchProb      float32            `json:"web_search_prob"`
	MemoryWorthiness   bool               `json:"memory_worthiness"`
	MemoryProb         float32            `json:"memory_prob"`
	FrustrationRepair  bool               `json:"frustration_repair"`
	FrustrationProb    float32            `json:"frustration_prob"`
	Calibration        ChannelCalibration `json:"calibration"`
}

// NeedsInvestigation informa se há fonte de leitura recomendada acima do limiar.
func (d Decision) NeedsInvestigation(threshold float32) bool {
	if threshold <= 0 {
		threshold = DefaultInvestigateThreshold
	}
	for _, p := range d.InvestigateSources {
		if p >= threshold {
			return true
		}
	}
	return false
}

// TopInvestigateSources retorna as fontes ordenadas que atingiram o limiar mínimo.
func (d Decision) TopInvestigateSources(threshold float32) []string {
	if threshold <= 0 {
		threshold = DefaultInvestigateThreshold
	}
	var out []string
	for _, src := range InvestigateSourceNames {
		if p, ok := d.InvestigateSources[src]; ok && p >= threshold {
			out = append(out, src)
		}
	}
	return out
}

// FormatUnifiedBlock gera UM ÚNICO bloco compacto para o contexto volátil do turno.
func (d Decision) FormatUnifiedBlock(findings []string) string {
	if !d.Ready {
		return ""
	}
	var b strings.Builder
	fmt.Fprintf(&b, "### VITO SENSO v5 (DECISÃO LOCAL UNIFICADA · tier=%s · esforço=%s)\n", d.ModelTier, d.EffortTier)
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

// CosineSimilarity calcula a similaridade cosseno entre dois vetores de mesma dimensão.
func CosineSimilarity(a, b []float32) float32 {
	if len(a) == 0 || len(a) != len(b) {
		return 0
	}
	var dot, na, nb float64
	for i := range a {
		va, vb := float64(a[i]), float64(b[i])
		dot += va * vb
		na += va * va
		nb += vb * vb
	}
	if na <= 1e-16 || nb <= 1e-16 {
		return 0
	}
	return float32(dot / (math.Sqrt(na) * math.Sqrt(nb)))
}

func applyPostCalibrationPTBR(out *Decision, text string) {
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
	// Precedência única: resolve divergência entre EffortTier e ModelTier.
	if out.FrustrationRepair || out.ModelTier == "reasoning" {
		out.EffortTier = "deep_reasoning"
		out.ModelTier = "reasoning"
	} else if out.EffortTier == "deep_reasoning" {
		out.ModelTier = "reasoning"
	}
	lower := strings.ToLower(strings.TrimSpace(text))
	if out.UserRegister == "urgent" && hasCasualSlangPTBR(lower) && !hasRealUrgencyPTBR(lower) {
		out.UserRegister = "slang"
	}
	if (out.ActionRisk == "reversible_write" || out.ActionRisk == "external_or_financial") && isExplicitReadOnlyQueryPTBR(lower) && !hasImperativeWriteVerbPTBR(lower) {
		out.ActionRisk = "read_only"
	}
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
	if hasExplicitIntegrationMention(text) {
		out.EffortTier = "deep_reasoning"
		out.ModelTier = "reasoning"
	}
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
