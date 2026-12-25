package routines_test

import (
	"path/filepath"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	bots "github.com/andrevmp/vito/backend/internal/routines"
)

func TestMLY09_SemanticNoiseGateFiltersNoiseAndDegradesGracefully(t *testing.T) {
	// 1. Degradação graciosa sem binário
	noopGate := bots.NewSemanticNoiseGate(minilaya.NoopEngine{}, 0)
	if wake, _, _ := noopGate.ShouldWakeLLM("Monitorar passagens para Recife", "qualquer texto"); !wake {
		t.Fatalf("esperava wake=true em degradação graciosa com NoopEngine")
	}

	// 2. Com Mini-Laya real carregado
	binPath := filepath.Join("..", "..", "configs", "models", "vito_minilaya.bin")
	eng, err := minilaya.LoadFromFile(binPath)
	if err != nil {
		t.Fatalf("load minilaya: %v", err)
	}
	gate := bots.NewSemanticNoiseGate(eng, 0.30)

	wakeHit, simHit, _ := gate.ShouldWakeLLM(
		"Monitorar passagens aéreas para Recife em promoção",
		"Passagens aéreas para Recife com queda de preço hoje",
	)
	if !wakeHit || simHit < 0.30 {
		t.Errorf("item aderente ao objetivo deveria acordar LLM (wake=%v sim=%.3f)", wakeHit, simHit)
	}

	noiseItems := []string{
		"Política de cookies atualizada no rodapé do site",
		"Termos de uso e privacidade alterados em 2024",
		"Receita caseira de bolo de cenoura com cobertura",
		"Confira nossa central de ajuda e perguntas frequentes",
		"Promoção de ração para cachorro em loja parceira",
		"Horário de atendimento do suporte no feriado",
		"Novidades de futebol no campeonato estadual",
		"Guia completo de jardinagem em apartamento",
		"Manutenção programada de servidor na madrugada",
		"Newsletter semanal de cinema e séries",
	}
	wokenNoise := 0
	for _, item := range noiseItems {
		if w, _, _ := gate.ShouldWakeLLM("Monitorar passagens aéreas para Recife", item); w {
			wokenNoise++
		}
	}
	if wokenNoise > 1 {
		t.Errorf("esperava redução >=90%% de ruído antes do LLM (acordou %d/10 itens irrelevantes)", wokenNoise)
	}
}
