package memory

import (
	"encoding/binary"
	"math"
	"regexp"
	"strings"
)

// MaxLessonsPerToolkit impõe o orçamento rígido anti-Skill-Bloat (5–8 regras).
const MaxLessonsPerToolkit = 8

var (
	reEmail = regexp.MustCompile(`[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}`)
	rePhone = regexp.MustCompile(`\+?\d[\d\s\-()]{7,}\d`)
)

// NextPrefConfidence promove uma preferência de "tentative" para "confirmed" após 3 confirmações.
func NextPrefConfidence(confirmCount int) string {
	if confirmCount >= 3 {
		return "confirmed"
	}
	return "tentative"
}

// SanitizeLessonRule remove PII básica antes de persistir uma lição de erro -> retry -> regra.
func SanitizeLessonRule(rule string) string {
	s := reEmail.ReplaceAllString(rule, "[email]")
	s = rePhone.ReplaceAllString(s, "[phone]")
	return strings.TrimSpace(s)
}

// CapLessons aplica o teto rígido por toolkit (anti-Skill-Bloat).
func CapLessons[T any](items []T, limit int) []T {
	if limit <= 0 || limit > MaxLessonsPerToolkit {
		limit = MaxLessonsPerToolkit
	}
	if len(items) <= limit {
		return items
	}
	return items[:limit]
}

// EncodeFloat32Blob serializa um vetor float32 em little-endian (0 CGO para SQLite BLOB).
func EncodeFloat32Blob(vec []float32) []byte {
	buf := make([]byte, len(vec)*4)
	for i, v := range vec {
		binary.LittleEndian.PutUint32(buf[i*4:], math.Float32bits(v))
	}
	return buf
}

// DecodeFloat32Blob desserializa um BLOB little-endian em []float32.
func DecodeFloat32Blob(blob []byte) []float32 {
	if len(blob)%4 != 0 {
		return nil
	}
	out := make([]float32, len(blob)/4)
	for i := range out {
		out[i] = math.Float32frombits(binary.LittleEndian.Uint32(blob[i*4:]))
	}
	return out
}

// CosineSimilarity calcula a similaridade de cosseno pura em Go (< 2ms para 10k vetores).
func CosineSimilarity(a, b []float32) float32 {
	if len(a) == 0 || len(a) != len(b) {
		return 0
	}
	var dot, normA, normB float64
	for i := range a {
		fa, fb := float64(a[i]), float64(b[i])
		dot += fa * fb
		normA += fa * fa
		normB += fb * fb
	}
	if normA == 0 || normB == 0 {
		return 0
	}
	return float32(dot / (math.Sqrt(normA) * math.Sqrt(normB)))
}
