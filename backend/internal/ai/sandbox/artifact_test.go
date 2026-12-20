package sandbox

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

func TestSandboxToolset_Artifacts(t *testing.T) {
	ts := NewSandboxToolset(Config{Enabled: true})
	ctx := context.Background()

	// 1. HTML artifact creation
	params, _ := json.Marshal(ArtifactInput{
		Title: "Calculadora de Juros",
		Kind:  "html",
		Code:  "<h1>Calc</h1><script>console.log(1)</script>",
	})
	res, err := ts.Execute(ctx, nil, "create_artifact", params)
	if err != nil {
		t.Fatalf("create_artifact falhou: %v", err)
	}
	if res.Status != "COMPLETED" || len(res.Cards) != 1 {
		t.Fatalf("resultado inesperado: %#v", res)
	}
	card := res.Cards[0]
	if card.Type != "artifact" || card.Data["kind"] != "html" || card.Data["version"] != 1 {
		t.Fatalf("card inválido: %#v", card)
	}

	// 2. SVG + update_artifact v2
	updParams, _ := json.Marshal(ArtifactInput{
		ArtifactID: "grafico-vendas",
		Title:      "Gráfico de Vendas",
		Kind:       "svg",
		Code:       `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>`,
		Version:    2,
	})
	updRes, err := ts.Execute(ctx, nil, "update_artifact", updParams)
	if err != nil || updRes.Cards[0].ID != "artifact-grafico-vendas" || updRes.Cards[0].Data["version"] != 2 {
		t.Fatalf("update_artifact inesperado: res=%#v err=%v", updRes, err)
	}

	// 3. Mermaid kind accepted
	mCard, err := BuildArtifactCard(ArtifactInput{Title: "Fluxo", Kind: "mermaid", Code: "graph LR; A-->B;"})
	if err != nil || mCard.Data["kind"] != "mermaid" {
		t.Fatalf("mermaid inválido: card=%#v err=%v", mCard, err)
	}

	// 4. Validações de erro
	if _, err := BuildArtifactCard(ArtifactInput{Title: "", Code: "<p>oi</p>"}); err == nil {
		t.Fatal("esperava erro para title vazio")
	}
	if _, err := BuildArtifactCard(ArtifactInput{Title: "T", Code: ""}); err == nil {
		t.Fatal("esperava erro para code vazio")
	}
	huge := strings.Repeat("a", maxArtifactBytes+1)
	if _, err := BuildArtifactCard(ArtifactInput{Title: "Big", Code: huge}); err == nil {
		t.Fatal("esperava erro para artefato acima de 200 KB")
	}
}
