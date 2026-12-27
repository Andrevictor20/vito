package minilaya

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"sync"
	"testing"
)

type goldenParityCase struct {
	Text             string             `json:"text"`
	Channel          string             `json:"channel"`
	Tokens           []string           `json:"tokens"`
	Features         []float32          `json:"features"`
	Embedding        []float32          `json:"embedding"`
	RouteLabel       string             `json:"route_label"`
	RouteConfidence  float32            `json:"route_confidence"`
	EffortLabel      string             `json:"effort_label"`
	EffortConfidence float32            `json:"effort_confidence"`
	UrgencyScore     float32            `json:"urgency_score"`
	Detectors        map[string]float32 `json:"detectors"`
	AmbiguityScore   float32            `json:"ambiguity_score"`
	RegisterLabel    string             `json:"register_label"`
	ActionRiskLabel  string             `json:"action_risk_label"`
	Investigate      map[string]float32 `json:"investigate"`
}

func loadArtifactForTest(t *testing.T) *Engine {
	t.Helper()
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_minilaya.bin")
	eng, err := LoadFromFile(binPath)
	if err != nil {
		t.Fatalf("falha ao carregar vito_minilaya.bin (%s): %v", binPath, err)
	}
	return eng
}

func TestMLY03_GoldenParityAgainstPython(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("testdata", "golden_parity.json"))
	if err != nil {
		t.Fatalf("falha ao ler golden_parity.json: %v", err)
	}
	var cases []goldenParityCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatalf("falha ao decodificar golden_parity.json: %v", err)
	}
	if len(cases) < 15 {
		t.Fatalf("fixture golden_parity.json muito pequena: %d", len(cases))
	}

	eng := loadArtifactForTest(t)
	if !eng.Ready() {
		t.Fatalf("esperava Engine.Ready() == true")
	}

	for i, c := range cases {
		gotTokens := TokenizePTBR(c.Text)
		if !reflect.DeepEqual(gotTokens, c.Tokens) {
			t.Fatalf("caso %d (%q): tokens divergentes\nwant=%v\ngot =%v", i, c.Text, c.Tokens, gotTokens)
		}

		gotFeats := ExtractFeaturesPTBR(c.Text, c.Channel)
		for fIdx, wantF := range c.Features {
			if diff := math.Abs(float64(gotFeats[fIdx] - wantF)); diff > 1e-4 {
				t.Fatalf("caso %d (%q): feature[%d] divergente want=%f got=%f", i, c.Text, fIdx, wantF, gotFeats[fIdx])
			}
		}

		gotEmb := eng.Embed(c.Text)
		if len(gotEmb) != len(c.Embedding) {
			t.Fatalf("caso %d: dimensão de embedding %d != %d", i, len(gotEmb), len(c.Embedding))
		}
		for eIdx, wantE := range c.Embedding {
			if diff := math.Abs(float64(gotEmb[eIdx] - wantE)); diff >= 1e-3 {
				t.Fatalf("caso %d (%q): embedding[%d] diff=%f >= 1e-3", i, c.Text, eIdx, diff)
			}
		}

		meta := MetaFeatures{Channel: c.Channel}
		rRes := eng.Choose("route", c.Text, meta)
		if rRes.Label != c.RouteLabel {
			t.Fatalf("caso %d (%q): route label want=%q got=%q", i, c.Text, c.RouteLabel, rRes.Label)
		}
		if diff := math.Abs(float64(rRes.Confidence - c.RouteConfidence)); diff >= 1e-3 {
			t.Fatalf("caso %d (%q): route confidence diff=%f >= 1e-3 (want=%f got=%f)", i, c.Text, diff, c.RouteConfidence, rRes.Confidence)
		}

		eRes := eng.Choose("effort", c.Text, meta)
		if eRes.Label != c.EffortLabel {
			t.Fatalf("caso %d (%q): effort label want=%q got=%q", i, c.Text, c.EffortLabel, eRes.Label)
		}
		if diff := math.Abs(float64(eRes.Confidence - c.EffortConfidence)); diff >= 1e-3 {
			t.Fatalf("caso %d (%q): effort confidence diff=%f >= 1e-3", i, c.Text, diff)
		}

		uScore, _ := eng.Score("urgency", c.Text, meta)
		if diff := math.Abs(float64(uScore - c.UrgencyScore)); diff >= 1e-3 {
			t.Fatalf("caso %d (%q): urgency score diff=%f >= 1e-3 (want=%f got=%f)", i, c.Text, diff, c.UrgencyScore, uScore)
		}

		for detName, wantProb := range c.Detectors {
			_, gotProb := eng.Decide(detName, c.Text, meta)
			if diff := math.Abs(float64(gotProb - wantProb)); diff >= 1e-3 {
				t.Fatalf("caso %d (%q): detector %s diff=%f >= 1e-3 (want=%f got=%f)", i, c.Text, detName, diff, wantProb, gotProb)
			}
		}

		if c.RegisterLabel != "" {
			dec := EvaluateTurn(eng, TurnSignal{Text: c.Text, Channel: c.Channel})
			if !dec.Ready {
				t.Fatalf("caso %d: EvaluateTurn retornou Ready=false", i)
			}
			if diff := math.Abs(float64(dec.AmbiguityScore - c.AmbiguityScore)); diff >= 1e-3 {
				t.Fatalf("caso %d (%q): ambiguity score diff=%f >= 1e-3 (want=%f got=%f)", i, c.Text, diff, c.AmbiguityScore, dec.AmbiguityScore)
			}
			if dec.UserRegister != c.RegisterLabel {
				t.Fatalf("caso %d (%q): register want=%q got=%q", i, c.Text, c.RegisterLabel, dec.UserRegister)
			}
			if dec.ActionRisk != c.ActionRiskLabel {
				t.Fatalf("caso %d (%q): action_risk want=%q got=%q", i, c.Text, c.ActionRiskLabel, dec.ActionRisk)
			}
			for src, wantProb := range c.Investigate {
				gotProb := dec.InvestigateSources[src]
				if diff := math.Abs(float64(gotProb - wantProb)); diff >= 1e-3 {
					t.Fatalf("caso %d (%q): investigate %s diff=%f >= 1e-3 (want=%f got=%f)", i, c.Text, src, diff, wantProb, gotProb)
				}
			}
		}
	}
}

func TestMLY03_ConcurrentRaceSafety(t *testing.T) {
	eng := loadArtifactForTest(t)
	var wg sync.WaitGroup
	inputs := []string{
		"O que tenho na agenda hoje?",
		"qto gastei no ifood esse mês?",
		"Não marca reunião amanhã às 10h, só vê se o horário tá livre",
		"Boleto vencendo hoje 23793381286000000000300000004000184340000078000",
	}

	for g := 0; g < 16; g++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for i := 0; i < 50; i++ {
				txt := inputs[(id+i)%len(inputs)]
				_ = eng.Embed(txt)
				res := eng.Choose("route", txt, MetaFeatures{Channel: "app_mobile"})
				if res.Label == "" {
					t.Errorf("esperava label não vazio")
				}
				_, _ = eng.Score("urgency", txt, MetaFeatures{})
				_, _ = eng.Decide("boleto", txt, MetaFeatures{})
			}
		}(g)
	}
	wg.Wait()
}

func TestMLY04_GracefulDegradationOnMissingOrCorruptArtifact(t *testing.T) {
	eng, err := LoadOrNoop(filepath.Join(t.TempDir(), "nao_existe.bin"))
	if err == nil {
		t.Fatalf("esperava erro para arquivo inexistente")
	}
	if eng == nil || eng.Ready() {
		t.Fatalf("esperava NoopEngine com Ready() == false")
	}
	if emb := eng.Embed("oi"); len(emb) != EmbedDim {
		t.Errorf("NoopEngine.Embed deve retornar slice de %d floats", EmbedDim)
	}
	if res := eng.Choose("route", "oi", MetaFeatures{}); res.Label != "" || res.Confidence != 0 {
		t.Errorf("NoopEngine.Choose deve retornar vazio, obteve %+v", res)
	}
	if sc, conf := eng.Score("urgency", "oi", MetaFeatures{}); sc != 0 || conf != 0 {
		t.Errorf("NoopEngine.Score deve retornar 0, obteve %f, %f", sc, conf)
	}
	if yes, p := eng.Decide("boleto", "oi", MetaFeatures{}); yes || p != 0 {
		t.Errorf("NoopEngine.Decide deve retornar false/0, obteve %v, %f", yes, p)
	}

	if _, err := LoadFromBytes([]byte("BAD!")); err == nil {
		t.Errorf("esperava erro para magic inválido")
	}

	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_minilaya.bin")
	orig, readErr := os.ReadFile(binPath)
	if readErr != nil {
		t.Fatalf("falha ao ler binário para teste de corrupção: %v", readErr)
	}
	corrupt := append([]byte(nil), orig...)
	corrupt[len(corrupt)-10] ^= 0xFF
	if _, err := LoadFromBytes(corrupt); err == nil {
		t.Errorf("esperava erro de CRC32 para binário corrompido")
	}
	if _, err := LoadFromBytes(orig[:24]); err == nil {
		t.Errorf("esperava erro para binário truncado")
	}
}

func BenchmarkMiniLayaEmbed(b *testing.B) {
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_minilaya.bin")
	eng, err := LoadFromFile(binPath)
	if err != nil {
		b.Fatalf("load: %v", err)
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_ = eng.Embed("Quanto gastei no ifood esse mês no cartão Nubank?")
	}
}

func BenchmarkMiniLayaChoose(b *testing.B) {
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_minilaya.bin")
	eng, err := LoadFromFile(binPath)
	if err != nil {
		b.Fatalf("load: %v", err)
	}
	meta := MetaFeatures{Channel: "app_mobile"}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_ = eng.Choose("route", "Não marca reunião amanhã às 10h, só vê se o horário tá livre", meta)
	}
}
