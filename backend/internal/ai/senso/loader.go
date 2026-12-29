package senso

import (
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"fmt"
	"hash/crc32"
	"io"
	"math"
	"os"
)

const maxDecompressedBytes = 32 * 1024 * 1024

// NoopEngine implementa degradação graciosa quando o binário vito_senso_v5.bin está ausente ou inválido.
type NoopEngine struct{}

func (NoopEngine) Ready() bool { return false }

func (NoopEngine) Embed(_ string) []float32 { return make([]float32, EmbedDim) }

func (NoopEngine) Choose(_ string, _ string, _ MetaFeatures) ChoiceResult {
	return ChoiceResult{Probs: map[string]float32{}}
}

func (NoopEngine) Score(_ string, _ string, _ MetaFeatures) (float32, float32) { return 0, 0 }

func (NoopEngine) Decide(_ string, _ string, _ MetaFeatures) (bool, float32) { return false, 0 }

func (NoopEngine) DecideIn(_ string, _ string, _ string, _ MetaFeatures) (bool, float32) {
	return false, 0
}

func (NoopEngine) Evaluate(_ string, channel string, _ MultiTurnContext) Decision {
	return Decision{
		InvestigateSources: map[string]float32{},
		UserRegister:       "casual",
		ActionRisk:         "read_only",
		EffortTier:         "fast_chat",
		ModelTier:          "fast",
		Calibration:        GetChannelCalibration(channel),
	}
}

// LoadOrNoop tenta carregar o modelo VSNS v5 e degrada para NoopEngine sem interromper o boot.
func LoadOrNoop(path string) (DecisionEngine, error) {
	candidates := []string{path}
	if path == "" {
		candidates = []string{}
		if env := os.Getenv("SENSO_MODEL_PATH"); env != "" {
			candidates = append(candidates, env)
		}
		candidates = append(candidates,
			"./configs/models/vito_senso_v5.bin",
			"/app/models/vito_senso_v5.bin",
		)
	}
	var lastErr error
	for _, p := range candidates {
		if p == "" {
			continue
		}
		eng, err := LoadFromFile(p)
		if err == nil {
			return eng, nil
		}
		lastErr = err
	}
	if lastErr == nil {
		lastErr = fmt.Errorf("nenhum caminho configurado para vito_senso_v5.bin")
	}
	return NoopEngine{}, lastErr
}

// LoadFromFile carrega e valida vito_senso_v5.bin a partir do sistema de arquivos.
func LoadFromFile(path string) (*Engine, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("falha ao ler %s: %w", path, err)
	}
	return LoadFromBytes(raw)
}

// LoadFromBytes decodifica e valida magic, versão, tamanho, CRC32 e payload zlib do binário VSNS v5.
func LoadFromBytes(raw []byte) (*Engine, error) {
	if len(raw) < 16 || string(raw[:4]) != Magic {
		return nil, fmt.Errorf("magic inválido em vito_senso_v5.bin")
	}
	version := binary.LittleEndian.Uint32(raw[4:8])
	if version != FormatVersion {
		return nil, fmt.Errorf("versão não suportada: %d", version)
	}
	expectedCRC := binary.LittleEndian.Uint32(raw[8:12])
	payloadLen := binary.LittleEndian.Uint32(raw[12:16])
	compressed := raw[16:]
	if uint32(len(compressed)) != payloadLen || crc32.ChecksumIEEE(compressed) != expectedCRC {
		return nil, fmt.Errorf("checksum CRC32 ou tamanho inválido em vito_senso_v5.bin")
	}

	zr, err := zlib.NewReader(bytes.NewReader(compressed))
	if err != nil {
		return nil, fmt.Errorf("falha ao abrir zlib em vito_senso_v5.bin: %w", err)
	}
	defer zr.Close()

	payload, err := io.ReadAll(io.LimitReader(zr, maxDecompressedBytes))
	if err != nil {
		return nil, fmt.Errorf("falha ao descomprimir payload VSNS v5: %w", err)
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
	if eDim != EmbedDim || nFeat != NumFeatures {
		return nil, fmt.Errorf("dimensões incompatíveis: embed=%d features=%d", eDim, nFeat)
	}
	vocabSizeU32, err := r.u32()
	if err != nil {
		return nil, err
	}
	vocabSize := int(vocabSizeU32)
	if vocabSize <= 0 || vocabSize > 200000 {
		return nil, fmt.Errorf("vocabSize inválido: %d", vocabSize)
	}

	tokenToID := make(map[string]int, vocabSize)
	for i := 0; i < vocabSize; i++ {
		tok, tErr := r.str16()
		if tErr != nil {
			return nil, tErr
		}
		tokenToID[tok] = i
	}
	idf, err := r.f32Slice(vocabSize)
	if err != nil {
		return nil, err
	}
	embScales, err := r.f32Slice(vocabSize)
	if err != nil {
		return nil, err
	}
	embInt8, err := r.i8Slice(vocabSize * EmbedDim)
	if err != nil {
		return nil, err
	}

	numLinear, err := r.u16()
	if err != nil {
		return nil, err
	}
	linearHeads := make(map[string]*linearHead, numLinear)
	for i := 0; i < int(numLinear); i++ {
		nameLen, err := r.u16()
		if err != nil {
			return nil, err
		}
		headType, err := r.u8()
		if err != nil {
			return nil, err
		}
		kU16, err := r.u16()
		if err != nil {
			return nil, err
		}
		inDimU16, err := r.u16()
		if err != nil {
			return nil, err
		}
		temp, err := r.f32()
		if err != nil {
			return nil, err
		}
		name, err := r.strExact(int(nameLen))
		if err != nil {
			return nil, err
		}
		k := int(kU16)
		inDim := int(inDimU16)
		if k <= 0 || k > 1024 || inDim != InputDim || temp <= 0 {
			return nil, fmt.Errorf("cabeçote linear %q inválido (k=%d inDim=%d temp=%f)", name, k, inDim, temp)
		}
		labels := make([]string, k)
		for idx := 0; idx < k; idx++ {
			lbl, lErr := r.str16()
			if lErr != nil {
				return nil, lErr
			}
			labels[idx] = lbl
		}
		weights, err := r.f32Slice(k * inDim)
		if err != nil {
			return nil, err
		}
		bias, err := r.f32Slice(k)
		if err != nil {
			return nil, err
		}
		linearHeads[name] = &linearHead{
			Name: name, HeadType: headType, Labels: labels,
			InputDim: inDim, Temperature: temp, Weights: weights, Bias: bias,
		}
	}

	numMLP, err := r.u16()
	if err != nil {
		return nil, err
	}
	mlpHeads := make(map[string]*mlpHead, numMLP)
	expectedMLPIn := int(eDim) + int(nFeat) + int(cDim) + int(bDim)
	for i := 0; i < int(numMLP); i++ {
		nameLen, err := r.u16()
		if err != nil {
			return nil, err
		}
		kU16, err := r.u16()
		if err != nil {
			return nil, err
		}
		inDimU16, err := r.u16()
		if err != nil {
			return nil, err
		}
		name, err := r.strExact(int(nameLen))
		if err != nil {
			return nil, err
		}
		k := int(kU16)
		inDim := int(inDimU16)
		if k <= 0 || k > 1024 || inDim != expectedMLPIn {
			return nil, fmt.Errorf("cabeçote MLP %q inválido (k=%d inDim=%d)", name, k, inDim)
		}
		labels := make([]string, k)
		for idx := 0; idx < k; idx++ {
			lbl, lErr := r.str16()
			if lErr != nil {
				return nil, lErr
			}
			labels[idx] = lbl
		}
		w1, err := r.f32Slice(int(hDim) * inDim)
		if err != nil {
			return nil, err
		}
		b1, err := r.f32Slice(int(hDim))
		if err != nil {
			return nil, err
		}
		w2, err := r.f32Slice(k * int(hDim))
		if err != nil {
			return nil, err
		}
		b2, err := r.f32Slice(k)
		if err != nil {
			return nil, err
		}
		mlpHeads[name] = &mlpHead{
			Name: name, Labels: labels, InDim: inDim, W1: w1, B1: b1, W2: w2, B2: b2,
		}
	}

	return &Engine{
		ctxDim:      int(cDim),
		bigramDim:   int(bDim),
		hiddenDim:   int(hDim),
		mlpInputDim: expectedMLPIn,
		tokenToID:   tokenToID,
		idf:         idf,
		embScales:   embScales,
		embInt8:     embInt8,
		linearHeads: linearHeads,
		mlpHeads:    mlpHeads,
	}, nil
}

type byteReader struct {
	buf []byte
	pos int
}

func (b *byteReader) ensure(n int) error {
	if n < 0 || b.pos+n > len(b.buf) {
		return fmt.Errorf("EOF inesperado no payload VSNS v5 (pos=%d need=%d len=%d)", b.pos, n, len(b.buf))
	}
	return nil
}

func (b *byteReader) u8() (uint8, error) {
	if err := b.ensure(1); err != nil {
		return 0, err
	}
	v := b.buf[b.pos]
	b.pos++
	return v, nil
}

func (b *byteReader) u16() (uint16, error) {
	if err := b.ensure(2); err != nil {
		return 0, err
	}
	v := binary.LittleEndian.Uint16(b.buf[b.pos : b.pos+2])
	b.pos += 2
	return v, nil
}

func (b *byteReader) u32() (uint32, error) {
	if err := b.ensure(4); err != nil {
		return 0, err
	}
	v := binary.LittleEndian.Uint32(b.buf[b.pos : b.pos+4])
	b.pos += 4
	return v, nil
}

func (b *byteReader) f32() (float32, error) {
	u, err := b.u32()
	if err != nil {
		return 0, err
	}
	return math.Float32frombits(u), nil
}

func (b *byteReader) strExact(n int) (string, error) {
	if err := b.ensure(n); err != nil {
		return "", err
	}
	s := string(b.buf[b.pos : b.pos+n])
	b.pos += n
	return s, nil
}

func (b *byteReader) str16() (string, error) {
	n, err := b.u16()
	if err != nil {
		return "", err
	}
	return b.strExact(int(n))
}

func (b *byteReader) f32Slice(count int) ([]float32, error) {
	if err := b.ensure(count * 4); err != nil {
		return nil, err
	}
	out := make([]float32, count)
	for i := 0; i < count; i++ {
		out[i] = math.Float32frombits(binary.LittleEndian.Uint32(b.buf[b.pos : b.pos+4]))
		b.pos += 4
	}
	return out, nil
}

func (b *byteReader) i8Slice(count int) ([]int8, error) {
	if err := b.ensure(count); err != nil {
		return nil, err
	}
	out := make([]int8, count)
	for i := 0; i < count; i++ {
		out[i] = int8(b.buf[b.pos+i])
	}
	b.pos += count
	return out, nil
}
