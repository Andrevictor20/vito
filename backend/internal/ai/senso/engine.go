package senso

import (
	"math"
	"strings"
)

var criticalBigrams = []string{
	"não marca", "nao marca", "só vê", "so ve", "dá pra", "da pra", "vale a pena",
	"semana que vem", "quanto sobra", "manda isso", "errou de novo", "não era isso",
	"nao era isso", "boleto vencendo", "agora comprar", "agenda verificar", "prefiro reunião",
	"prefiro reuniao", "meu sócio", "meu socio", "meu chefe", "cotação do", "cotacao do",
}

// Engine é o motor unificado imutável e thread-safe do Vito Senso v5.
type Engine struct {
	ctxDim      int
	bigramDim   int
	hiddenDim   int
	mlpInputDim int
	tokenToID   map[string]int
	idf         []float32
	embScales   []float32
	embInt8     []int8
	linearHeads map[string]*linearHead
	mlpHeads    map[string]*mlpHead
}

// Ready informa se embeddings e cabeçotes foram carregados.
func (e *Engine) Ready() bool {
	return e != nil && len(e.tokenToID) > 0 && (len(e.linearHeads) > 0 || len(e.mlpHeads) > 0)
}

// Embed computa o vetor 256d (média simples não-ponderada + L2) compatível com memory_embeddings do SQLite.
func (e *Engine) Embed(text string) []float32 {
	out := make([]float32, EmbedDim)
	if !e.Ready() {
		return out
	}
	tokens := TokenizePTBR(text)
	hits := 0
	for _, tok := range tokens {
		idx, ok := e.tokenToID[tok]
		if !ok {
			continue
		}
		scale := e.embScales[idx]
		base := idx * EmbedDim
		for j := 0; j < EmbedDim; j++ {
			out[j] += float32(e.embInt8[base+j]) * scale
		}
		hits++
	}
	if hits > 0 {
		invHits := 1.0 / float32(hits)
		for j := 0; j < EmbedDim; j++ {
			out[j] *= invHits
		}
	}
	normalizeL2(out)
	return out
}

// Choose executa inferência calibrada sobre um cabeçote linear multiclasse.
func (e *Engine) Choose(task string, text string, meta MetaFeatures) ChoiceResult {
	if !e.Ready() {
		return ChoiceResult{Probs: map[string]float32{}}
	}
	vec := e.buildLinearInput(text, meta.Channel)
	return e.chooseVec(task, &vec)
}

// Score retorna o valor esperado contínuo (1..N) e a confiança máxima do cabeçote linear de pontuação.
func (e *Engine) Score(task string, text string, meta MetaFeatures) (score float32, confidence float32) {
	if !e.Ready() {
		return 0, 0
	}
	vec := e.buildLinearInput(text, meta.Channel)
	return e.scoreVec(task, &vec)
}

// Decide retorna o veredito booleano e a probabilidade calibrada no cabeçote "detectors".
func (e *Engine) Decide(task string, text string, meta MetaFeatures) (yes bool, prob float32) {
	return e.DecideIn("detectors", task, text, meta)
}

// DecideIn retorna o veredito booleano e a probabilidade calibrada de um label em qualquer cabeçote Noul.
func (e *Engine) DecideIn(headName string, task string, text string, meta MetaFeatures) (yes bool, prob float32) {
	if !e.Ready() {
		return false, 0
	}
	vec := e.buildLinearInput(text, meta.Channel)
	return e.decideVec(headName, task, &vec)
}

// Evaluate executa todos os cabeçotes lineares e MLP em 1 única passagem de tokenização, features e embeddings.
func (e *Engine) Evaluate(text, channel string, mtCtx MultiTurnContext) Decision {
	cal := GetChannelCalibration(channel)
	out := Decision{
		InvestigateSources: map[string]float32{},
		UserRegister:       "casual",
		ActionRisk:         "read_only",
		EffortTier:         "fast_chat",
		ModelTier:          "balanced",
		Calibration:        cal,
	}
	if !e.Ready() || strings.TrimSpace(text) == "" {
		return out
	}
	out.Ready = true

	// 1 única tokenização, 1 única extração de features, 1 única passagem nos tokens.
	tokens := TokenizePTBR(text)
	feats := ExtractFeaturesPTBR(text, channel)
	var embMean [EmbedDim]float32
	var embIDF [EmbedDim]float32
	hits := 0
	var wSum float32
	for _, tok := range tokens {
		idx, ok := e.tokenToID[tok]
		if !ok {
			continue
		}
		sc := e.embScales[idx]
		w := e.idf[idx]
		scW := sc * w
		base := idx * EmbedDim
		for j := 0; j < EmbedDim; j++ {
			val := float32(e.embInt8[base+j])
			embMean[j] += val * sc
			embIDF[j] += val * scW
		}
		hits++
		wSum += w
	}
	if hits > 0 {
		invHits := 1.0 / float32(hits)
		for j := 0; j < EmbedDim; j++ {
			embMean[j] *= invHits
		}
	}
	normalizeL2(embMean[:])
	if wSum > 0 {
		invW := 1.0 / wSum
		for j := 0; j < EmbedDim; j++ {
			embIDF[j] *= invW
		}
	}
	normalizeL2(embIDF[:])

	// Vetor linear (286d).
	var linVec [InputDim]float32
	copy(linVec[:EmbedDim], embMean[:])
	copy(linVec[EmbedDim:], feats[:])

	out.AmbiguityScore, _ = e.scoreVec("ambiguity", &linVec)
	if regRes := e.chooseVec("register", &linVec); regRes.Label != "" {
		out.UserRegister = regRes.Label
		out.RegisterConfidence = regRes.Confidence
	}
	if riskRes := e.chooseVec("action_risk", &linVec); riskRes.Label != "" {
		out.ActionRisk = riskRes.Label
		out.RiskConfidence = riskRes.Confidence
	}
	for _, src := range InvestigateSourceNames {
		if _, prob := e.decideVec("investigate", src, &linVec); prob > 0 {
			out.InvestigateSources[src] = prob
		}
	}
	effRes := e.chooseVec("effort", &linVec)
	out.EffortRawLabel = effRes.Label
	out.EffortRawConf = effRes.Confidence
	switch {
	case effRes.Label == "high":
		out.EffortTier = "deep_reasoning"
	case out.AmbiguityScore >= 2.5 || out.NeedsInvestigation(DefaultInvestigateThreshold) || effRes.Label == "med":
		out.EffortTier = "investigative_agent"
	default:
		out.EffortTier = "fast_chat"
	}

	// Vetor MLP (embIDF + feats + multi-turno + bigramas).
	mlpVec := make([]float32, e.mlpInputDim)
	copy(mlpVec[:EmbedDim], embIDF[:])
	copy(mlpVec[EmbedDim:EmbedDim+NumFeatures], feats[:])
	cSlice := mtCtx.toSlice()
	cStart := EmbedDim + NumFeatures
	copy(mlpVec[cStart:cStart+e.ctxDim], cSlice[:])
	low := strings.ToLower(text)
	bStart := cStart + e.ctxDim
	for i, bg := range criticalBigrams {
		if i < e.bigramDim && strings.Contains(low, bg) {
			mlpVec[bStart+i] = 1
		}
	}

	if h := e.mlpHeads["needs_web_search"]; h != nil {
		if _, probs := e.evalMLP(h, mlpVec); len(probs) >= 2 {
			out.WebSearchProb = probs[1]
			out.NeedsWebSearch = probs[1] >= cal.WebSearchThreshold
		}
	}
	if h := e.mlpHeads["memory_worthiness"]; h != nil {
		if _, probs := e.evalMLP(h, mlpVec); len(probs) >= 2 {
			out.MemoryProb = probs[1]
			out.MemoryWorthiness = probs[1] >= cal.MemoryThreshold
		}
	}
	if h := e.mlpHeads["frustration_repair"]; h != nil {
		if _, probs := e.evalMLP(h, mlpVec); len(probs) >= 2 {
			out.FrustrationProb = probs[1]
			out.FrustrationRepair = probs[1] >= cal.FrustrationThreshold
		}
	}
	if h := e.mlpHeads["model_tier"]; h != nil {
		lbl, probs := e.evalMLP(h, mlpVec)
		out.ModelTier = lbl
		for _, p := range probs {
			if p > out.ModelTierConf {
				out.ModelTierConf = p
			}
		}
	}

	applyPostCalibrationPTBR(&out, text)
	return out
}

func (e *Engine) buildLinearInput(text, channel string) [InputDim]float32 {
	var vec [InputDim]float32
	emb := e.Embed(text)
	copy(vec[:EmbedDim], emb)
	feats := ExtractFeaturesPTBR(text, channel)
	copy(vec[EmbedDim:], feats[:])
	return vec
}

func (e *Engine) chooseVec(task string, vec *[InputDim]float32) ChoiceResult {
	head := e.linearHeads[task]
	if head == nil {
		return ChoiceResult{Probs: map[string]float32{}}
	}
	probs := evalSoftmaxHead(head, vec)
	bestIdx := 0
	bestProb := float32(-1)
	probMap := make(map[string]float32, len(head.Labels))
	for i, lbl := range head.Labels {
		p := probs[i]
		probMap[lbl] = p
		if p > bestProb {
			bestProb = p
			bestIdx = i
		}
	}
	return ChoiceResult{Label: head.Labels[bestIdx], Confidence: bestProb, Probs: probMap}
}

func (e *Engine) scoreVec(task string, vec *[InputDim]float32) (score float32, confidence float32) {
	head := e.linearHeads[task]
	if head == nil {
		return 0, 0
	}
	probs := evalSoftmaxHead(head, vec)
	var expected, maxP float32
	for i, p := range probs {
		expected += p * float32(i+1)
		if p > maxP {
			maxP = p
		}
	}
	return expected, maxP
}

func (e *Engine) decideVec(headName string, task string, vec *[InputDim]float32) (yes bool, prob float32) {
	head := e.linearHeads[headName]
	if head == nil {
		return false, 0
	}
	targetIdx := -1
	for i, lbl := range head.Labels {
		if lbl == task {
			targetIdx = i
			break
		}
	}
	if targetIdx < 0 {
		return false, 0
	}
	logit := dotRow(head.Weights[targetIdx*InputDim:(targetIdx+1)*InputDim], vec) + head.Bias[targetIdx]
	scaled := logit / head.Temperature
	if scaled > 30 {
		scaled = 30
	} else if scaled < -30 {
		scaled = -30
	}
	p := float32(1.0 / (1.0 + math.Exp(float64(-scaled))))
	return p >= 0.5, p
}

func (e *Engine) evalMLP(h *mlpHead, x []float32) (string, []float32) {
	hid := make([]float32, e.hiddenDim)
	for i := 0; i < e.hiddenDim; i++ {
		row := h.W1[i*h.InDim : (i+1)*h.InDim]
		acc := h.B1[i]
		for j := 0; j < h.InDim; j++ {
			acc += row[j] * x[j]
		}
		if acc > 0 {
			hid[i] = acc
		}
	}
	k := len(h.Labels)
	logits := make([]float32, k)
	maxL := float32(-math.MaxFloat32)
	for i := 0; i < k; i++ {
		row := h.W2[i*e.hiddenDim : (i+1)*e.hiddenDim]
		acc := h.B2[i]
		for j := 0; j < e.hiddenDim; j++ {
			acc += row[j] * hid[j]
		}
		logits[i] = acc
		if acc > maxL {
			maxL = acc
		}
	}
	var sum float32
	for i := 0; i < k; i++ {
		ev := float32(math.Exp(float64(logits[i] - maxL)))
		logits[i] = ev
		sum += ev
	}
	bestIdx := 0
	bestP := float32(-1)
	if sum > 0 {
		inv := 1.0 / sum
		for i := 0; i < k; i++ {
			logits[i] *= inv
			if logits[i] > bestP {
				bestP = logits[i]
				bestIdx = i
			}
		}
	}
	return h.Labels[bestIdx], logits
}

func evalSoftmaxHead(head *linearHead, vec *[InputDim]float32) []float32 {
	k := len(head.Labels)
	logits := make([]float32, k)
	maxLogit := float32(-math.MaxFloat32)
	for i := 0; i < k; i++ {
		row := head.Weights[i*InputDim : (i+1)*InputDim]
		l := (dotRow(row, vec) + head.Bias[i]) / head.Temperature
		logits[i] = l
		if l > maxLogit {
			maxLogit = l
		}
	}
	var sum float32
	for i := 0; i < k; i++ {
		ev := float32(math.Exp(float64(logits[i] - maxLogit)))
		logits[i] = ev
		sum += ev
	}
	if sum > 0 {
		inv := 1.0 / sum
		for i := 0; i < k; i++ {
			logits[i] *= inv
		}
	}
	return logits
}

func dotRow(weights []float32, vec *[InputDim]float32) float32 {
	var acc float32
	for j := 0; j < InputDim; j++ {
		acc += weights[j] * vec[j]
	}
	return acc
}

func normalizeL2(v []float32) {
	var normSq float64
	for _, x := range v {
		normSq += float64(x) * float64(x)
	}
	if norm := float32(math.Sqrt(normSq)); norm > 1e-8 {
		inv := 1.0 / norm
		for i := range v {
			v[i] *= inv
		}
	}
}
