package adkengine

import (
	"context"
	"errors"
	"iter"
	"net/http"
	"testing"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/platform/config"
)

func TestIsNonFatalADKRunnerError(t *testing.T) {
	compactionErr := errors.New(`context compaction failed: post-invocation: sliding-window summarization failed: summarizer returned no usable content (finish reason "MAX_TOKENS")`)
	if !isCompactionError(compactionErr) {
		t.Fatalf("esperava isCompactionError=true para %q", compactionErr)
	}
	if !isNonFatalADKRunnerError(compactionErr) {
		t.Fatalf("esperava isNonFatalADKRunnerError=true para erro de compactação")
	}

	maxCallsErr := errors.New("max number of llm calls exceeded")
	if isCompactionError(maxCallsErr) {
		t.Fatalf("esperava isCompactionError=false para max calls")
	}
	if !isNonFatalADKRunnerError(maxCallsErr) {
		t.Fatalf("esperava isNonFatalADKRunnerError=true para max calls")
	}

	fatalErr := errors.New("erro na chamada ao pool do servidor: HTTP 500")
	if isNonFatalADKRunnerError(fatalErr) {
		t.Fatalf("esperava isNonFatalADKRunnerError=false para erro real de provedor")
	}
	if isNonFatalADKRunnerError(nil) {
		t.Fatalf("esperava isNonFatalADKRunnerError=false para nil")
	}
}

type fakeThinkingRejectingLLM struct {
	calls int
}

func (f *fakeThinkingRejectingLLM) Name() string { return "gemini-3.5-flash-lite" }

func (f *fakeThinkingRejectingLLM) Capabilities() model.Capabilities { return model.Capabilities{} }

func (f *fakeThinkingRejectingLLM) GenerateContent(_ context.Context, req *model.LLMRequest, _ bool) iter.Seq2[*model.LLMResponse, error] {
	return func(yield func(*model.LLMResponse, error) bool) {
		f.calls++
		if req != nil && req.Config != nil && req.Config.ThinkingConfig != nil {
			yield(nil, genai.APIError{Code: http.StatusBadRequest, Message: "Request contains an invalid argument."})
			return
		}
		yield(&model.LLMResponse{
			Content: genai.NewContentFromText("Oi! Tudo certo por aqui.", genai.RoleModel),
		}, nil)
	}
}

func TestGeminiBYOKLLM_RetriesWithoutThinkingConfigOnHTTP400(t *testing.T) {
	inner := &fakeThinkingRejectingLLM{}
	g := &GeminiBYOKLLM{
		modelID: "gemini-3.5-flash-lite",
		inner:   inner,
	}

	budget := int32(0)
	origReq := &model.LLMRequest{
		Contents: []*genai.Content{genai.NewContentFromText("@vito oi", genai.RoleUser)},
		Config: &genai.GenerateContentConfig{
			ThinkingConfig: &genai.ThinkingConfig{
				IncludeThoughts: false,
				ThinkingBudget:  &budget,
			},
		},
	}

	var gotText string
	var gotErr error
	for resp, err := range g.GenerateContent(context.Background(), origReq, false) {
		if err != nil {
			gotErr = err
			break
		}
		if resp != nil && resp.Content != nil && len(resp.Content.Parts) > 0 {
			gotText += resp.Content.Parts[0].Text
		}
	}

	if gotErr != nil {
		t.Fatalf("não esperava erro após retry sem ThinkingConfig, obteve: %v", gotErr)
	}
	if gotText != "Oi! Tudo certo por aqui." {
		t.Fatalf("resposta inesperada: %q", gotText)
	}
	if inner.calls != 2 {
		t.Fatalf("esperava 2 tentativas (com e sem ThinkingConfig), obteve %d", inner.calls)
	}
	if origReq.Config.ThinkingConfig == nil {
		t.Fatalf("cloneLLMRequestWithoutThinking não deve mutar req.Config original")
	}
}

func TestConfig_DefaultGeminiReasoningModelNotDeprecated(t *testing.T) {
	t.Setenv("GEMINI_REASONING_MODEL", "")
	t.Setenv("GEMINI_MODEL", "")
	t.Setenv("GEMINI_FAST_MODEL", "")

	cfg := config.Load()
	if cfg.GeminiReasoningModel == "gemini-2.5-flash" {
		t.Fatalf("default de GEMINI_REASONING_MODEL não pode ser gemini-2.5-flash (HTTP 404)")
	}
	if cfg.GeminiReasoningModel != "gemini-3.5-flash-lite" {
		t.Fatalf("esperava gemini-3.5-flash-lite, obteve %q", cfg.GeminiReasoningModel)
	}
}
