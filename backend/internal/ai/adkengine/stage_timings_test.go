package adkengine

import (
	"context"
	"sync"
	"testing"
	"time"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/session"
	"google.golang.org/adk/v2/tool"
)

type stubStageTool struct {
	name string
}

func (s stubStageTool) Name() string        { return s.name }
func (s stubStageTool) Description() string { return "stub tool for stage timing test" }
func (s stubStageTool) IsLongRunning() bool { return false }

type stubAgentCtx struct {
	agent.Context
	ctx context.Context
}

func (s stubAgentCtx) Value(key any) any                    { return s.ctx.Value(key) }
func (s stubAgentCtx) AgentName() string                    { return "test_agent" }
func (s stubAgentCtx) UserID() string                       { return "u-1" }
func (s stubAgentCtx) SessionID() string                    { return "s-1" }
func (s stubAgentCtx) ReadonlyState() session.ReadonlyState { return nil }
func (s stubAgentCtx) State() session.State                 { return nil }
func (s stubAgentCtx) Actions() *session.EventActions       { return nil }

func TestStageTiming_AddStageTimingConcurrent(t *testing.T) {
	meta := &TurnExecutionMeta{}
	const workers = 16
	const perWorker = 50
	var wg sync.WaitGroup
	wg.Add(workers)
	for i := 0; i < workers; i++ {
		go func() {
			defer wg.Done()
			for j := 0; j < perWorker; j++ {
				meta.AddStageTiming("tools_ms", 2)
			}
		}()
	}
	wg.Wait()

	meta.Mu.Lock()
	got := meta.StageTimings["tools_ms"]
	meta.Mu.Unlock()

	want := int64(workers * perWorker * 2)
	if got != want {
		t.Fatalf("AddStageTiming tools_ms = %d, want %d", got, want)
	}
}

func TestStageTiming_BeforeAfterToolAccumulatesToolsMs(t *testing.T) {
	meta := &TurnExecutionMeta{}
	col := &TurnCollector{}
	baseCtx := WithTurnExecutionMeta(context.Background(), meta)
	baseCtx = context.WithValue(baseCtx, collectorContextKey{}, col)
	actx := stubAgentCtx{ctx: baseCtx}

	gp := NewGuardrailPlugin(nil, nil, nil, nil)
	var tl tool.Tool = stubStageTool{name: "test_stage_tool"}

	// Simula 2 execuções consecutivas da mesma ferramenta usando BeforeTool + AfterTool.
	for i := 0; i < 2; i++ {
		col.Mu.Lock()
		if col.ToolStarts == nil {
			col.ToolStarts = make(map[string]time.Time)
		}
		col.ToolStarts[tl.Name()] = time.Now().Add(-15 * time.Millisecond)
		col.Mu.Unlock()

		res := map[string]any{
			"status":       "COMPLETED",
			"toolset_name": "test_toolset",
			"operation":    "test_op",
		}
		if _, err := gp.AfterTool(actx, tl, nil, res, nil); err != nil {
			t.Fatalf("AfterTool retornou erro inesperado: %v", err)
		}
	}

	meta.Mu.Lock()
	got := meta.StageTimings["tools_ms"]
	meta.Mu.Unlock()

	if got < 25 {
		t.Fatalf("esperava tools_ms acumulado >= 25ms, obteve %dms", got)
	}
}
