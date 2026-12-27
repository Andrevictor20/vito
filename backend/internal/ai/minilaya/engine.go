package minilaya

import (
	"math"
)

// Engine é o motor de inferência imutável e thread-safe do Mini-Laya Go.
type Engine struct {
	tokenToID map[string]int
	embScales []float32
	embInt8   []int8
	heads     map[string]*headModel
}

// Ready informa se a tabela de embeddings e cabeçotes foram carregados.
func (e *Engine) Ready() bool {
	return e != nil && len(e.tokenToID) > 0 && len(e.heads) > 0
}

// Embed computa o vetor 256d normalizado L2 a partir da tabela estática INT8.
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
	var normSq float64
	for j := 0; j < EmbedDim; j++ {
		v := float64(out[j])
		normSq += v * v
	}
	norm := float32(math.Sqrt(normSq))
	if norm > 1e-8 {
		invNorm := 1.0 / norm
		for j := 0; j < EmbedDim; j++ {
			out[j] *= invNorm
		}
	}
	return out
}

// Choose executa inferência calibrada sobre um cabeçote multiclasse ("route", "effort", "register", "action_risk").
func (e *Engine) Choose(task string, text string, meta MetaFeatures) ChoiceResult {
	if !e.Ready() {
		return ChoiceResult{Probs: map[string]float32{}}
	}
	vec := e.buildInput280(text, meta.Channel)
	return e.chooseVec(task, &vec)
}

func (e *Engine) chooseVec(task string, vec *[InputDim]float32) ChoiceResult {
	head := e.heads[task]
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
	return ChoiceResult{
		Label:      head.Labels[bestIdx],
		Confidence: bestProb,
		Probs:      probMap,
	}
}

// Score retorna o valor esperado contínuo (1..N) e a confiança máxima do cabeçote de pontuação.
func (e *Engine) Score(task string, text string, meta MetaFeatures) (score float32, confidence float32) {
	if !e.Ready() {
		return 0, 0
	}
	vec := e.buildInput280(text, meta.Channel)
	return e.scoreVec(task, &vec)
}

func (e *Engine) scoreVec(task string, vec *[InputDim]float32) (score float32, confidence float32) {
	head := e.heads[task]
	if head == nil {
		return 0, 0
	}
	probs := evalSoftmaxHead(head, vec)
	var expected float32
	var maxP float32
	for i, p := range probs {
		expected += p * float32(i+1)
		if p > maxP {
			maxP = p
		}
	}
	return expected, maxP
}

// Decide retorna o veredito booleano e a probabilidade calibrada de um detector (Noul) no cabeçote "detectors".
func (e *Engine) Decide(task string, text string, meta MetaFeatures) (yes bool, prob float32) {
	return e.DecideIn("detectors", task, text, meta)
}

// DecideIn retorna o veredito booleano e a probabilidade calibrada de um label em qualquer cabeçote Noul (ex.: "investigate").
func (e *Engine) DecideIn(headName string, task string, text string, meta MetaFeatures) (yes bool, prob float32) {
	if !e.Ready() {
		return false, 0
	}
	vec := e.buildInput280(text, meta.Channel)
	return e.decideVec(headName, task, &vec)
}

func (e *Engine) decideVec(headName string, task string, vec *[InputDim]float32) (yes bool, prob float32) {
	head := e.heads[headName]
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

func (e *Engine) buildInput280(text, channel string) [InputDim]float32 {
	var vec [InputDim]float32
	emb := e.Embed(text)
	copy(vec[:EmbedDim], emb)
	feats := ExtractFeaturesPTBR(text, channel)
	copy(vec[EmbedDim:], feats[:])
	return vec
}

func evalSoftmaxHead(head *headModel, vec *[InputDim]float32) []float32 {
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
		eVal := float32(math.Exp(float64(logits[i] - maxLogit)))
		logits[i] = eVal
		sum += eVal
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
