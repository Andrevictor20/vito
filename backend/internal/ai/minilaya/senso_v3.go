package minilaya

import (
	"encoding/binary"
	"fmt"
	"hash/crc32"
	"math"
	"os"
	"strings"
)

const (
	SensoMagic   = "VSNS"
	SensoVersion = uint32(3)
)

var criticalBigramsV3 = []string{
	"não marca", "nao marca", "só vê", "so ve", "dá pra", "da pra", "vale a pena",
	"semana que vem", "quanto sobra", "manda isso", "errou de novo", "não era isso",
	"nao era isso", "boleto vencendo", "agora comprar", "agenda verificar", "prefiro reunião",
	"prefiro reuniao", "meu sócio", "meu socio", "meu chefe", "cotação do", "cotacao do",
}

// MultiTurnContext carrega os 8 sinais leves do turno anterior para o Vito Senso v3.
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
	WebSearchThreshold  float32
	MemoryThreshold     float32
	FrustrationThreshold float32
	PreferShortVoice    bool
	StrictRiskGuard     bool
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

// SensoDecision resume a inferência neural MLP rasa (0-CGO, < 0.3 ms) do Vito Senso v3.
type SensoDecision struct {
	Ready              bool
	NeedsWebSearch     bool
	WebSearchProb      float32
	MemoryWorthiness   bool
	MemoryProb         float32
	FrustrationRepair  bool
	FrustrationProb    float32
	ModelTier          string // fast | balanced | reasoning
	ModelTierConf      float32
	Calibration        ChannelCalibration
}

type mlpHeadV3 struct {
	Name   string
	Labels []string
	InDim  int
	W1     []float32 // [hidden][inDim]
	B1     []float32 // [hidden]
	W2     []float32 // [k][hidden]
	B2     []float32 // [k]
}

// SensoEngine é o motor neural proprietário Vito Senso v3 (MLP rasa + IDF + bigramas + multi-turno).
type SensoEngine struct {
	embedDim    int
	numFeatures int
	ctxDim      int
	bigramDim   int
	hiddenDim   int
	inputDim    int
	tokenToID   map[string]int
	idf         []float32
	embScales   []float32
	embInt8     []int8
	heads       map[string]*mlpHeadV3
}

// Ready informa se o binário vito_senso.bin v3 está carregado.
func (s *SensoEngine) Ready() bool { return s != nil && len(s.heads) > 0 && len(s.tokenToID) > 0 }

// LoadSensoV3File carrega vito_senso.bin validando magic VSNS, versão 3 e CRC32 IEEE.
func LoadSensoV3File(path string) (*SensoEngine, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	return LoadSensoV3Bytes(raw)
}

// LoadSensoV3Bytes decodifica o formato binário VSNS v3.
func LoadSensoV3Bytes(raw []byte) (*SensoEngine, error) {
	if len(raw) < 16 || string(raw[:4]) != SensoMagic {
		return nil, fmt.Errorf("magic inválido em vito_senso.bin")
	}
	if binary.LittleEndian.Uint32(raw[4:8]) != SensoVersion {
		return nil, fmt.Errorf("versão inválida em vito_senso.bin")
	}
	expectedCRC := binary.LittleEndian.Uint32(raw[8:12])
	payloadLen := binary.LittleEndian.Uint32(raw[12:16])
	payload := raw[16:]
	if uint32(len(payload)) != payloadLen || crc32.ChecksumIEEE(payload) != expectedCRC {
		return nil, fmt.Errorf("CRC32 inválido em vito_senso.bin")
	}

	r := &byteReader{buf: payload}
	eDim, err := r.u16()
	if err != nil {
		return nil, err
	}
	nFeat, err := r.u16()
	if err != nil {
		return nil, err
	}
	cDim, err := r.u16()
	if err != nil {
		return nil, err
	}
	bDim, err := r.u16()
	if err != nil {
		return nil, err
	}
	hDim, err := r.u16()
	if err != nil {
		return nil, err
	}
	vSize, err := r.u32()
	if err != nil {
		return nil, err
	}
	tokenToID := make(map[string]int, vSize)
	for i := 0; i < int(vSize); i++ {
		tok, tErr := r.str16()
		if tErr != nil {
			return nil, tErr
		}
		tokenToID[tok] = i
	}
	idf, err := r.f32Slice(int(vSize))
	if err != nil {
		return nil, err
	}
	scales, err := r.f32Slice(int(vSize))
	if err != nil {
		return nil, err
	}
	emb, err := r.i8Slice(int(vSize) * int(eDim))
	if err != nil {
		return nil, err
	}
	nHeads, err := r.u16()
	if err != nil {
		return nil, err
	}
	heads := make(map[string]*mlpHeadV3, nHeads)
	inDimTotal := int(eDim) + int(nFeat) + int(cDim) + int(bDim)
	for h := 0; h < int(nHeads); h++ {
		nLen, err := r.u16()
		if err != nil {
			return nil, err
		}
		k, err := r.u16()
		if err != nil {
			return nil, err
		}
		inD, err := r.u16()
		if err != nil {
			return nil, err
		}
		name, err := r.strExact(int(nLen))
		if err != nil {
			return nil, err
		}
		labels := make([]string, k)
		for idx := 0; idx < int(k); idx++ {
			lbl, lErr := r.str16()
			if lErr != nil {
				return nil, lErr
			}
			labels[idx] = lbl
		}
		w1, err := r.f32Slice(int(hDim) * int(inD))
		if err != nil {
			return nil, err
		}
		b1, err := r.f32Slice(int(hDim))
		if err != nil {
			return nil, err
		}
		w2, err := r.f32Slice(int(k) * int(hDim))
		if err != nil {
			return nil, err
		}
		b2, err := r.f32Slice(int(k))
		if err != nil {
			return nil, err
		}
		heads[name] = &mlpHeadV3{Name: name, Labels: labels, InDim: int(inD), W1: w1, B1: b1, W2: w2, B2: b2}
	}
	return &SensoEngine{
		embedDim: int(eDim), numFeatures: int(nFeat), ctxDim: int(cDim), bigramDim: int(bDim),
		hiddenDim: int(hDim), inputDim: inDimTotal, tokenToID: tokenToID,
		idf: idf, embScales: scales, embInt8: emb, heads: heads,
	}, nil
}

// Evaluate executa os 4 cabeçotes MLP em uma única passagem de vetor (< 0.3 ms em Go puro).
func (s *SensoEngine) Evaluate(text, channel string, ctx MultiTurnContext) SensoDecision {
	cal := GetChannelCalibration(channel)
	out := SensoDecision{ModelTier: "balanced", Calibration: cal}
	if !s.Ready() || strings.TrimSpace(text) == "" {
		return out
	}
	out.Ready = true
	vec := s.buildInputVector(text, channel, ctx)
	if h := s.heads["needs_web_search"]; h != nil {
		_, probs := s.evalMLP(h, vec)
		if len(probs) >= 2 {
			out.WebSearchProb = probs[1]
			out.NeedsWebSearch = probs[1] >= cal.WebSearchThreshold
		}
	}
	if h := s.heads["memory_worthiness"]; h != nil {
		_, probs := s.evalMLP(h, vec)
		if len(probs) >= 2 {
			out.MemoryProb = probs[1]
			out.MemoryWorthiness = probs[1] >= cal.MemoryThreshold
		}
	}
	if h := s.heads["frustration_repair"]; h != nil {
		_, probs := s.evalMLP(h, vec)
		if len(probs) >= 2 {
			out.FrustrationProb = probs[1]
			out.FrustrationRepair = probs[1] >= cal.FrustrationThreshold
		}
	}
	if h := s.heads["model_tier"]; h != nil {
		lbl, probs := s.evalMLP(h, vec)
		out.ModelTier = lbl
		for _, p := range probs {
			if p > out.ModelTierConf {
				out.ModelTierConf = p
			}
		}
	}
	return out
}

func (s *SensoEngine) buildInputVector(text, channel string, ctx MultiTurnContext) []float32 {
	vec := make([]float32, s.inputDim)
	// 1. Embeddings ponderados por IDF
	var wSum float32
	for _, tok := range TokenizePTBR(text) {
		idx, ok := s.tokenToID[tok]
		if !ok {
			continue
		}
		w := s.idf[idx]
		sc := s.embScales[idx] * w
		base := idx * s.embedDim
		for j := 0; j < s.embedDim; j++ {
			vec[j] += float32(s.embInt8[base+j]) * sc
		}
		wSum += w
	}
	if wSum > 0 {
		inv := 1.0 / wSum
		for j := 0; j < s.embedDim; j++ {
			vec[j] *= inv
		}
	}
	var normSq float64
	for j := 0; j < s.embedDim; j++ {
		normSq += float64(vec[j]) * float64(vec[j])
	}
	if norm := float32(math.Sqrt(normSq)); norm > 1e-8 {
		inv := 1.0 / norm
		for j := 0; j < s.embedDim; j++ {
			vec[j] *= inv
		}
	}
	// 2. Features sintáticas/pragmáticas PT-BR
	feats := ExtractFeaturesPTBR(text, channel)
	copy(vec[s.embedDim:s.embedDim+s.numFeatures], feats[:])
	// 3. Contexto multi-turno (8 features)
	cSlice := ctx.toSlice()
	cStart := s.embedDim + s.numFeatures
	copy(vec[cStart:cStart+s.ctxDim], cSlice[:])
	// 4. Bigramas críticos PT-BR
	low := strings.ToLower(text)
	bStart := cStart + s.ctxDim
	for i, bg := range criticalBigramsV3 {
		if i < s.bigramDim && strings.Contains(low, bg) {
			vec[bStart+i] = 1
		}
	}
	return vec
}

func (s *SensoEngine) evalMLP(h *mlpHeadV3, x []float32) (string, []float32) {
	hid := make([]float32, s.hiddenDim)
	for i := 0; i < s.hiddenDim; i++ {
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
		row := h.W2[i*s.hiddenDim : (i+1)*s.hiddenDim]
		acc := h.B2[i]
		for j := 0; j < s.hiddenDim; j++ {
			acc += row[j] * hid[j]
		}
		logits[i] = acc
		if acc > maxL {
			maxL = acc
		}
	}
	var sum float32
	for i := 0; i < k; i++ {
		e := float32(math.Exp(float64(logits[i] - maxL)))
		logits[i] = e
		sum += e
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
