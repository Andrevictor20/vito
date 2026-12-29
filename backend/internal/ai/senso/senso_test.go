package senso

import (
	"encoding/binary"
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

const modelRelPath = "../../../configs/models/vito_senso_v5.bin"

func TestModelBinarySizeAndHeaderValidation(t *testing.T) {
	info, err := os.Stat(modelRelPath)
	if err != nil {
		t.Fatalf("stat %s: %v", modelRelPath, err)
	}
	if info.Size() > 750*1024 {
		t.Fatalf("vito_senso_v5.bin excedeu 750 KB: %d bytes", info.Size())
	}

	raw, err := os.ReadFile(modelRelPath)
	if err != nil {
		t.Fatalf("read model: %v", err)
	}
	// Magic inválido.
	badMagic := append([]byte(nil), raw...)
	copy(badMagic[:4], "XXXX")
	if _, err := LoadFromBytes(badMagic); err == nil {
		t.Fatal("esperava erro para magic inválido")
	}
	// Versão inválida.
	badVer := append([]byte(nil), raw...)
	binary.LittleEndian.PutUint32(badVer[4:8], 99)
	if _, err := LoadFromBytes(badVer); err == nil {
		t.Fatal("esperava erro para versão inválida")
	}
	// CRC32 inválido.
	badCRC := append([]byte(nil), raw...)
	badCRC[len(badCRC)-1] ^= 0xFF
	if _, err := LoadFromBytes(badCRC); err == nil {
		t.Fatal("esperava erro para CRC32 inválido")
	}
}

func TestLoadOrNoopFallback(t *testing.T) {
	eng, err := LoadOrNoop(filepath.Join(t.TempDir(), "nao_existe.bin"))
	if err == nil {
		t.Fatal("esperava erro ao carregar caminho inexistente")
	}
	if eng.Ready() {
		t.Fatal("NoopEngine não deve reportar Ready() == true")
	}
	dec := eng.Evaluate("oi", "app", MultiTurnContext{})
	if dec.Ready || dec.UserRegister != "casual" || dec.ActionRisk != "read_only" {
		t.Fatalf("Evaluate em NoopEngine retornou decisão inesperada: %+v", dec)
	}
}

type goldenLinearCase struct {
	Text      string             `json:"text"`
	Channel   string             `json:"channel"`
	Embedding []float32          `json:"embedding"`
	Route     string             `json:"route_label"`
	Effort    string             `json:"effort_label"`
	Urgency   float32            `json:"urgency_score"`
	Detectors map[string]float32 `json:"detectors"`
}

func TestGoldenLinearParity(t *testing.T) {
	eng, err := LoadFromFile(modelRelPath)
	if err != nil {
		t.Fatalf("LoadFromFile: %v", err)
	}
	raw, err := os.ReadFile("testdata/golden_parity.json")
	if err != nil {
		t.Fatalf("read golden_parity.json: %v", err)
	}
	var cases []goldenLinearCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatalf("unmarshal golden_parity.json: %v", err)
	}
	for i, tc := range cases {
		emb := eng.Embed(tc.Text)
		if len(emb) != len(tc.Embedding) {
			t.Fatalf("case %d: emb len %d != %d", i, len(emb), len(tc.Embedding))
		}
		for j := range emb {
			if math.Abs(float64(emb[j]-tc.Embedding[j])) > 1e-4 {
				t.Fatalf("case %d: emb[%d] diff %f", i, j, emb[j]-tc.Embedding[j])
			}
		}
		if len(tc.Route) > 0 {
			route := eng.Choose("route", tc.Text, MetaFeatures{Channel: tc.Channel})
			if route.Label != tc.Route {
				t.Fatalf("case %d (%q): route %q != %q", i, tc.Text, route.Label, tc.Route)
			}
		}
		if len(tc.Effort) > 0 {
			effort := eng.Choose("effort", tc.Text, MetaFeatures{Channel: tc.Channel})
			if effort.Label != tc.Effort {
				t.Fatalf("case %d (%q): effort %q != %q", i, tc.Text, effort.Label, tc.Effort)
			}
		}
		if tc.Urgency > 0 {
			urg, _ := eng.Score("urgency", tc.Text, MetaFeatures{Channel: tc.Channel})
			if math.Abs(float64(urg-tc.Urgency)) > 1e-3 {
				t.Fatalf("case %d (%q): urgency %f != %f", i, tc.Text, urg, tc.Urgency)
			}
		}
		for name, expectedP := range tc.Detectors {
			_, p := eng.Decide(name, tc.Text, MetaFeatures{Channel: tc.Channel})
			if math.Abs(float64(p-expectedP)) > 1e-3 {
				t.Fatalf("case %d (%q): detector %s %f != %f", i, tc.Text, name, p, expectedP)
			}
		}
	}
}

type goldenMLPHead struct {
	Label string  `json:"label"`
	Conf  float32 `json:"conf"`
}

type goldenMLPCase struct {
	Text    string                   `json:"text"`
	Channel string                   `json:"channel"`
	Ctx     [8]float32               `json:"ctx"`
	Heads   map[string]goldenMLPHead `json:"heads"`
}

func TestGoldenMLPParity(t *testing.T) {
	eng, err := LoadFromFile(modelRelPath)
	if err != nil {
		t.Fatalf("LoadFromFile: %v", err)
	}
	raw, err := os.ReadFile("testdata/mlp_parity.json")
	if err != nil {
		t.Fatalf("read mlp_parity.json: %v", err)
	}
	var cases []goldenMLPCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatalf("unmarshal mlp_parity.json: %v", err)
	}
	for i, tc := range cases {
		mt := MultiTurnContext{
			PrevDomainCalendar: tc.Ctx[0],
			PrevDomainFinance:  tc.Ctx[1],
			PrevDomainTasks:    tc.Ctx[2],
			PrevDomainComms:    tc.Ctx[3],
			HasPendingConfirm:  tc.Ctx[4],
			ScreenLensFinance:  tc.Ctx[5],
			ScreenLensPlans:    tc.Ctx[6],
			TurnCountNorm:      tc.Ctx[7],
		}
		dec := eng.Evaluate(tc.Text, tc.Channel, mt)
		check := func(name string, gotProb float32) {
			exp, ok := tc.Heads[name]
			if !ok {
				return
			}
			expYesProb := exp.Conf
			if exp.Label == "no" {
				expYesProb = 1.0 - exp.Conf
			}
			if math.Abs(float64(gotProb-expYesProb)) > 1e-3 {
				t.Fatalf("case %d (%q): %s got=%f exp=%f (label=%s conf=%f)", i, tc.Text, name, gotProb, expYesProb, exp.Label, exp.Conf)
			}
		}
		check("needs_web_search", dec.WebSearchProb)
		check("memory_worthiness", dec.MemoryProb)
		check("frustration_repair", dec.FrustrationProb)
	}
}

func TestPostCalibrationPTBR(t *testing.T) {
	slang := Decision{UserRegister: "urgent", ActionRisk: "read_only", EffortTier: "fast_chat"}
	applyPostCalibrationPTBR(&slang, "Mano, me diz o que tem na agenda amanhã")
	if slang.UserRegister != "slang" {
		t.Fatalf("esperava slang, obteve %s", slang.UserRegister)
	}

	ro := Decision{ActionRisk: "external_or_financial", EffortTier: "fast_chat"}
	applyPostCalibrationPTBR(&ro, "Só consulta minha fatura, não cria nada")
	if ro.ActionRisk != "read_only" {
		t.Fatalf("esperava read_only, obteve %s", ro.ActionRisk)
	}

	fin := Decision{EffortTier: "fast_chat", ModelTier: "fast"}
	applyPostCalibrationPTBR(&fin, "Quais são minhas assinaturas e contas fixas?")
	if fin.InvestigateSources["finance"] < 0.92 {
		t.Fatalf("esperava finance >= 0.92, obteve %f", fin.InvestigateSources["finance"])
	}

	plan := Decision{EffortTier: "fast_chat", ModelTier: "fast"}
	applyPostCalibrationPTBR(&plan, "Como está meu plano do vito pro?")
	if plan.InvestigateSources["finance"] >= 0.92 {
		t.Fatalf("meu plano do vito não deve ativar finance, obteve %f", plan.InvestigateSources["finance"])
	}

	integ := Decision{Ready: true, EffortTier: "fast_chat", ModelTier: "fast"}
	applyPostCalibrationPTBR(&integ, "Cruza @Trello, @GitHub e resume o status")
	if integ.EffortTier != "deep_reasoning" || integ.ModelTier != "reasoning" {
		t.Fatalf("esperava deep_reasoning/reasoning, obteve %s/%s", integ.EffortTier, integ.ModelTier)
	}

	block := integ.FormatUnifiedBlock([]string{"2 PRs abertos"})
	if !strings.Contains(block, "VITO SENSO v5") {
		t.Fatalf("cabeçalho inesperado em FormatUnifiedBlock: %s", block)
	}
}

func TestEvaluatePerformanceAndConcurrency(t *testing.T) {
	eng, err := LoadFromFile(modelRelPath)
	if err != nil {
		t.Fatalf("LoadFromFile: %v", err)
	}
	const iters = 100
	start := time.Now()
	for i := 0; i < iters; i++ {
		_ = eng.Evaluate("Mano, quais são minhas contas fixas e o dólar hoje?", "app", MultiTurnContext{})
	}
	avg := time.Since(start) / iters
	t.Logf("Evaluate médio (%d iterações): %v", iters, avg)
	if avg > 10*time.Millisecond {
		t.Fatalf("Evaluate médio excessivo: %v", avg)
	}

	var wg sync.WaitGroup
	for g := 0; g < 16; g++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 20; i++ {
				_ = eng.Evaluate("Resumo da agenda de amanhã", "app", MultiTurnContext{})
				_ = eng.Embed("Resumo da agenda de amanhã")
			}
		}()
	}
	wg.Wait()
}
