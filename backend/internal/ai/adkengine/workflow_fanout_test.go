package adkengine

import (
	"context"
	"encoding/json"
	"errors"
	"iter"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

type stubFanOutToolset struct {
	name    domain.ToolsetName
	delay   time.Duration
	summary string
	calls   atomic.Int32
}

func (s *stubFanOutToolset) Name() domain.ToolsetName { return s.name }
func (s *stubFanOutToolset) Description() string      { return "stub" }
func (s *stubFanOutToolset) IsWriteOperation(string, json.RawMessage) (bool, bool, map[string]any) {
	return false, false, nil
}
func (s *stubFanOutToolset) Execute(ctx context.Context, _ *domain.ToolExecutionContext, _ string, _ json.RawMessage) (*domain.ToolExecutionResult, error) {
	s.calls.Add(1)
	select {
	case <-time.After(s.delay):
		return &domain.ToolExecutionResult{Status: "OK", SummaryForLLM: s.summary}, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func TestFanOutParallelMultiDomain(t *testing.T) {
	reg := toolsets.NewToolsetsRegistry()
	cal := &stubFanOutToolset{name: domain.ToolsetCalendar, delay: 120 * time.Millisecond, summary: "Reunião sábado às 10h"}
	fin := &stubFanOutToolset{name: domain.ToolsetFinance, delay: 120 * time.Millisecond, summary: "Saldo livre R$ 1.200"}
	tsk := &stubFanOutToolset{name: domain.ToolsetTaskPending, delay: 120 * time.Millisecond, summary: "2 tarefas pendentes"}
	reg.Register(cal)
	reg.Register(fin)
	reg.Register(tsk)

	dec := senso.Decision{Ready: true, ActionRisk: "read_only"}
	res := RunMultiDomainReadFanOut(
		context.Background(),
		dec,
		reg,
		&domain.ToolExecutionContext{UserID: "u1"},
		"posso viajar sábado considerando agenda, tarefas e dinheiro?",
		nil,
		nil,
	)

	if len(res.Findings) != 3 {
		t.Fatalf("esperava 3 findings, obteve %d (%v)", len(res.Findings), res.Findings)
	}
	if res.ElapsedMs >= 300 {
		t.Fatalf("execução parece serial (%dms >= 300ms)", res.ElapsedMs)
	}
	if cal.calls.Load() != 1 || fin.calls.Load() != 1 || tsk.calls.Load() != 1 {
		t.Fatalf("esperava 1 chamada em cada domínio")
	}
}

func TestFanOutSkipsDuplicateAndWriteRisk(t *testing.T) {
	reg := toolsets.NewToolsetsRegistry()
	cal := &stubFanOutToolset{name: domain.ToolsetCalendar, delay: 10 * time.Millisecond, summary: "Evento X"}
	fin := &stubFanOutToolset{name: domain.ToolsetFinance, delay: 10 * time.Millisecond, summary: "Saldo Y"}
	reg.Register(cal)
	reg.Register(fin)

	// Risco de escrita não dispara fan-out.
	writeDec := senso.Decision{Ready: true, ActionRisk: "external_or_financial"}
	if out := RunMultiDomainReadFanOut(context.Background(), writeDec, reg, &domain.ToolExecutionContext{}, "agenda e dinheiro", nil, nil); len(out.Findings) != 0 {
		t.Fatalf("esperava 0 findings para ActionRisk != read_only, obteve %d", len(out.Findings))
	}

	// Domínio já consultado pelo probe não é duplicado.
	readDec := senso.Decision{Ready: true, ActionRisk: "read_only"}
	out := RunMultiDomainReadFanOut(context.Background(), readDec, reg, &domain.ToolExecutionContext{}, "agenda e dinheiro", []string{"calendar"}, nil)
	if len(out.Findings) != 1 || !strings.Contains(out.Findings[0], "[finance]") {
		t.Fatalf("esperava apenas finance, obteve %v", out.Findings)
	}
}

func TestMiniCouncilEligibility(t *testing.T) {
	deep := EffortDecision{Intent: IntentMultiStep}
	dec := senso.Decision{EffortTier: "deep_reasoning"}
	q := "vale a pena comprar este notebook agora considerando meu orçamento?"

	if ShouldUseMiniCouncil("voice", deep, dec, 0, q) {
		t.Fatal("voice não deve usar mini-conselho")
	}
	if ShouldUseMiniCouncil("whatsapp", deep, dec, 0, q) {
		t.Fatal("whatsapp não deve usar mini-conselho")
	}
	if ShouldUseMiniCouncil("app_mobile", deep, dec, 1, q) {
		t.Fatal("@mention não deve usar mini-conselho")
	}
	if !ShouldUseMiniCouncil("app_mobile", deep, dec, 0, q) {
		t.Fatal("app_mobile analítico deveria usar mini-conselho")
	}
}

type stubCouncilLLM struct {
	calls atomic.Int32
	fail  bool
}

func (s *stubCouncilLLM) Name() string { return "stub-council" }
func (s *stubCouncilLLM) Capabilities() model.Capabilities { return model.Capabilities{} }

func (s *stubCouncilLLM) GenerateContent(_ context.Context, req *model.LLMRequest, _ bool) iter.Seq2[*model.LLMResponse, error] {
	n := s.calls.Add(1)
	return func(yield func(*model.LLMResponse, error) bool) {
		if s.fail && n == 2 {
			yield(nil, errors.New("429 quota exceeded"))
			return
		}
		txt := "perspectiva gerada"
		if req != nil && len(req.Contents) > 0 && len(req.Contents[0].Parts) > 0 && strings.Contains(req.Contents[0].Parts[0].Text, "Perspectiva A") {
			txt = "síntese final combinada"
		}
		yield(&model.LLMResponse{Content: genai.NewContentFromText(txt, genai.RoleModel)}, nil)
	}
}

func TestMiniCouncilSuccessAndGracefulDegradation(t *testing.T) {
	okLLM := &stubCouncilLLM{}
	out, ok := RunMiniCouncil(context.Background(), okLLM, "vale a pena viajar sábado?", "[finance] saldo R$ 1.200")
	if !ok || !strings.Contains(out, "síntese final combinada") {
		t.Fatalf("esperava síntese final, obteve ok=%v out=%q", ok, out)
	}
	if okLLM.calls.Load() != 3 {
		t.Fatalf("esperava 3 chamadas (2 perspectivas + síntese), obteve %d", okLLM.calls.Load())
	}

	failLLM := &stubCouncilLLM{fail: true}
	if out, ok := RunMiniCouncil(context.Background(), failLLM, "vale a pena viajar sábado?", ""); ok || out != "" {
		t.Fatalf("esperava degradação graciosa em 429, obteve ok=%v out=%q", ok, out)
	}
}
