package memory_test

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	aimemory "github.com/andrevmp/vito/backend/internal/ai/memory"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
)

func TestMLY09_SensoEmbedder256dAndSemanticCache(t *testing.T) {
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_senso_v5.bin")
	eng, err := senso.LoadFromFile(binPath)
	if err != nil {
		t.Fatalf("load senso v5: %v", err)
	}

	embedder := aimemory.NewSensoEmbedder(eng)
	vec, err := embedder(context.Background(), "Resumo financeiro do mês")
	if err != nil || len(vec) != senso.EmbedDim {
		t.Fatalf("esperava embedding 256d sem erro, obteve len=%d err=%v", len(vec), err)
	}

	cache := aimemory.NewSemanticCache(eng, 0.90, time.Minute, 16)
	cache.Put("u1", "O que tenho na agenda hoje?", "Você tem 2 reuniões hoje.")

	resp, sim, hit := cache.Lookup("u1", "o q tenho na agenda hoje?")
	if !hit || sim < 0.90 || resp != "Você tem 2 reuniões hoje." {
		t.Fatalf("esperava cache hit semântico para consulta equivalente, obteve hit=%v sim=%.3f resp=%q", hit, sim, resp)
	}
	if _, _, otherUserHit := cache.Lookup("u2", "O que tenho na agenda hoje?"); otherUserHit {
		t.Errorf("cache semântico NÃO deve vazar entre usuários")
	}
}
