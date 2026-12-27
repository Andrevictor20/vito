package minilaya

import (
	"encoding/binary"
	"fmt"
	"hash/crc32"
	"math"
	"os"
)

// NoopEngine implementa degradação graciosa quando o binário vito_minilaya.bin está ausente ou inválido.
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

// LoadOrNoop tenta carregar o modelo Mini-Laya e degrada para NoopEngine sem interromper o boot.
func LoadOrNoop(path string) (DecisionEngine, error) {
	eng, err := LoadFromFile(path)
	if err != nil {
		return NoopEngine{}, err
	}
	return eng, nil
}

// LoadFromFile carrega e valida vito_minilaya.bin a partir do sistema de arquivos.
func LoadFromFile(path string) (*Engine, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("falha ao ler %s: %w", path, err)
	}
	return LoadFromBytes(raw)
}

// LoadFromBytes decodifica e valida magic, versão e CRC32 do binário Mini-Laya v1.
func LoadFromBytes(raw []byte) (*Engine, error) {
	if len(raw) < 16 || string(raw[:4]) != Magic {
		return nil, fmt.Errorf("magic inválido em vito_minilaya.bin")
	}
	version := binary.LittleEndian.Uint32(raw[4:8])
	if version != FormatVersion {
		return nil, fmt.Errorf("versão não suportada: %d", version)
	}
	expectedCRC := binary.LittleEndian.Uint32(raw[8:12])
	payloadLen := binary.LittleEndian.Uint32(raw[12:16])
	payload := raw[16:]
	if uint32(len(payload)) != payloadLen || crc32.ChecksumIEEE(payload) != expectedCRC {
		return nil, fmt.Errorf("checksum CRC32 ou tamanho inválido em vito_minilaya.bin")
	}

	r := &byteReader{buf: payload}
	embedDim, err := r.u16()
	if err != nil {
		return nil, err
	}
	numFeatures, err := r.u16()
	if err != nil {
		return nil, err
	}
	if embedDim != EmbedDim || numFeatures != NumFeatures {
		return nil, fmt.Errorf("dimensões incompatíveis: embed=%d features=%d", embedDim, numFeatures)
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

	embScales, err := r.f32Slice(vocabSize)
	if err != nil {
		return nil, err
	}
	embInt8, err := r.i8Slice(vocabSize * EmbedDim)
	if err != nil {
		return nil, err
	}

	numHeadsU16, err := r.u16()
	if err != nil {
		return nil, err
	}
	heads := make(map[string]*headModel, numHeadsU16)
	for h := 0; h < int(numHeadsU16); h++ {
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
		if k <= 0 || inDim != InputDim || temp <= 0 {
			return nil, fmt.Errorf("cabeçote %q inválido (k=%d inDim=%d temp=%f)", name, k, inDim, temp)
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
		heads[name] = &headModel{
			Name:        name,
			HeadType:    headType,
			Labels:      labels,
			InputDim:    inDim,
			Temperature: temp,
			Weights:     weights,
			Bias:        bias,
		}
	}

	return &Engine{
		tokenToID: tokenToID,
		embScales: embScales,
		embInt8:   embInt8,
		heads:     heads,
	}, nil
}

type byteReader struct {
	buf []byte
	pos int
}

func (b *byteReader) ensure(n int) error {
	if n < 0 || b.pos+n > len(b.buf) {
		return fmt.Errorf("EOF inesperado no payload Mini-Laya (pos=%d need=%d len=%d)", b.pos, n, len(b.buf))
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
