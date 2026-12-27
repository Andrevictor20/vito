package minilaya

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

type sensoV3ParityCase struct {
	Text    string                         `json:"text"`
	Channel string                         `json:"channel"`
	Ctx     []float32                      `json:"ctx"`
	Heads   map[string]map[string]any      `json:"heads"`
}

func TestVitoSensoV3_GoldenParityAndLatency(t *testing.T) {
	binPath := filepath.Join("..", "..", "..", "configs", "models", "vito_senso.bin")
	eng, err := LoadSensoV3File(binPath)
	if err != nil {
		t.Fatalf("falha ao carregar vito_senso.bin: %v", err)
	}
	if !eng.Ready() {
		t.Fatal("esperava SensoEngine.Ready() == true")
	}

	raw, err := os.ReadFile(filepath.Join("testdata", "senso_v3_parity.json"))
	if err != nil {
		t.Fatalf("falha ao ler senso_v3_parity.json: %v", err)
	}
	var cases []sensoV3ParityCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatalf("decode parity: %v", err)
	}

	for i, c := range cases {
		var mt MultiTurnContext
		if len(c.Ctx) == 8 {
			mt = MultiTurnContext{
				PrevDomainCalendar: c.Ctx[0], PrevDomainFinance: c.Ctx[1],
				PrevDomainTasks: c.Ctx[2], PrevDomainComms: c.Ctx[3],
				HasPendingConfirm: c.Ctx[4], ScreenLensFinance: c.Ctx[5],
				ScreenLensPlans: c.Ctx[6], TurnCountNorm: c.Ctx[7],
			}
		}
		dec := eng.Evaluate(c.Text, c.Channel, mt)
		if want, ok := c.Heads["model_tier"]["label"].(string); ok && dec.ModelTier != want {
			t.Errorf("caso %d (%q): model_tier want=%q got=%q", i, c.Text, want, dec.ModelTier)
		}
	}

	// Latência real (< 1 ms mesmo em Go sem SIMD)
	const iters = 200
	start := time.Now()
	for i := 0; i < iters; i++ {
		_ = eng.Evaluate("vale a pena comprar um notebook de 4500 agora?", "app_mobile", MultiTurnContext{PrevDomainFinance: 1, ScreenLensFinance: 1})
	}
	avgMs := float64(time.Since(start).Microseconds()) / float64(iters) / 1000.0
	// Tolerância de 10 ms para cobrir overhead (~15-20x) do detector -race no CI; sem -race roda em < 0.3 ms.
	if avgMs >= 10.0 {
		t.Errorf("latência média Vito Senso v3 acima do limite: %.3f ms", avgMs)
	}
	t.Logf("Vito Senso v3 MLP (4 cabeçotes) latência média: %.4f ms/op", avgMs)

	// Calibração por canal
	vCal := GetChannelCalibration("voice")
	wCal := GetChannelCalibration("whatsapp")
	if !vCal.PreferShortVoice || !wCal.StrictRiskGuard {
		t.Fatalf("calibração de canal inválida: voice=%+v whatsapp=%+v", vCal, wCal)
	}
}
