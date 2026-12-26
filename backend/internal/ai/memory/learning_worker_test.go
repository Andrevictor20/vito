package memory

import (
	"math"
	"strings"
	"testing"
)

func TestLearningWorkerHelpers(t *testing.T) {
	if NextPrefConfidence(2) != "tentative" || NextPrefConfidence(3) != "confirmed" {
		t.Fatal("promoção tentative -> confirmed deve ocorrer na 3ª confirmação")
	}

	san := SanitizeLessonRule("Erro ao enviar para ana@empresa.com tel +55 11 99999-8888")
	if strings.Contains(san, "ana@empresa.com") || strings.Contains(san, "99999-8888") {
		t.Fatalf("PII não foi sanitizada: %s", san)
	}

	capped := CapLessons([]string{"1", "2", "3", "4", "5", "6", "7", "8", "9", "10"}, 8)
	if len(capped) != 8 {
		t.Fatalf("teto anti-Skill-Bloat falhou: len=%d", len(capped))
	}

	v1 := []float32{1, 0, 0.5}
	blob := EncodeFloat32Blob(v1)
	v2 := DecodeFloat32Blob(blob)
	sim := CosineSimilarity(v1, v2)
	if math.Abs(float64(sim-1.0)) > 1e-5 {
		t.Fatalf("similaridade de cosseno deveria ser ~1.0, veio %f", sim)
	}
}
