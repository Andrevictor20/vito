package senso

const (
	Magic         = "VSNS"
	FormatVersion = uint32(5)
	EmbedDim      = 256
	NumFeatures   = 30
	InputDim      = EmbedDim + NumFeatures

	HeadTypeChoice = uint8(1)
	HeadTypeScore  = uint8(2)
	HeadTypeNoul   = uint8(3)

	// DefaultInvestigateThreshold define a probabilidade mínima para ativar uma fonte investigativa read-only.
	DefaultInvestigateThreshold = float32(0.55)

	// EmbeddingModelID identifica o espaço vetorial estático compatível com os vetores salvos no SQLite.
	EmbeddingModelID = "senso-256d-v5"
)

// InvestigateSourceNames lista os cabeçotes de investigação pré-turno.
var InvestigateSourceNames = []string{"calendar", "gmail", "whatsapp", "finance", "tasks", "memory"}

// MetaFeatures carrega sinais leves de contexto do turno para inferência pontual.
type MetaFeatures struct {
	Channel string
}

// ChoiceResult representa a saída calibrada de um cabeçote multiclasse (Choice).
type ChoiceResult struct {
	Label      string
	Confidence float32
	Probs      map[string]float32
}

// DecisionEngine define o contrato do motor local unificado Vito Senso v5.
type DecisionEngine interface {
	Ready() bool
	Embed(text string) []float32
	Choose(task string, text string, meta MetaFeatures) ChoiceResult
	Score(task string, text string, meta MetaFeatures) (score float32, confidence float32)
	Decide(task string, text string, meta MetaFeatures) (yes bool, prob float32)
	DecideIn(headName string, task string, text string, meta MetaFeatures) (yes bool, prob float32)
	Evaluate(text, channel string, mtCtx MultiTurnContext) Decision
}

type linearHead struct {
	Name        string
	HeadType    uint8
	Labels      []string
	InputDim    int
	Temperature float32
	Weights     []float32 // row-major [len(Labels)][InputDim]
	Bias        []float32 // [len(Labels)]
}

type mlpHead struct {
	Name   string
	Labels []string
	InDim  int
	W1     []float32 // [hidden][inDim]
	B1     []float32 // [hidden]
	W2     []float32 // [k][hidden]
	B2     []float32 // [k]
}
