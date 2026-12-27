package minilaya

const (
	Magic         = "MLYA"
	FormatVersion = uint32(1)
	EmbedDim      = 256
	NumFeatures   = 30
	InputDim      = EmbedDim + NumFeatures

	HeadTypeChoice = uint8(1)
	HeadTypeScore  = uint8(2)
	HeadTypeNoul   = uint8(3)
)

// MetaFeatures carrega sinais leves de contexto do turno para inferência do Mini-Laya.
type MetaFeatures struct {
	Channel string
}

// ChoiceResult representa a saída calibrada de um cabeçote multiclasse (Choice).
type ChoiceResult struct {
	Label      string
	Confidence float32
	Probs      map[string]float32
}

// DecisionEngine define o contrato do motor System 1 Mini-Laya Go.
type DecisionEngine interface {
	Ready() bool
	Embed(text string) []float32
	Choose(task string, text string, meta MetaFeatures) ChoiceResult
	Score(task string, text string, meta MetaFeatures) (score float32, confidence float32)
	Decide(task string, text string, meta MetaFeatures) (yes bool, prob float32)
	DecideIn(headName string, task string, text string, meta MetaFeatures) (yes bool, prob float32)
}

type headModel struct {
	Name        string
	HeadType    uint8
	Labels      []string
	InputDim    int
	Temperature float32
	Weights     []float32 // row-major [len(Labels)][InputDim]
	Bias        []float32 // [len(Labels)]
}
