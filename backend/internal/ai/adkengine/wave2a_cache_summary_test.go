package adkengine

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"google.golang.org/adk/v2/model"
	"google.golang.org/adk/v2/session"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
)

func TestWave2A_PruneLLMRequestTools_DeterministicAppendOnly(t *testing.T) {
	decls := []*genai.FunctionDeclaration{
		{Name: "hub_discover_actions"},
		{Name: "web_search"},
		{Name: "finance_get_summary"},
		{Name: "transfer_to_agent"},
		{Name: "calendar_list_events"},
		{Name: "ask_user_options"},
		{Name: "finance_get_cards"},
		{Name: "load_memory"},
		{Name: "calendar_create_event"},
	}
	req := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{{FunctionDeclarations: decls}},
		},
	}

	// total (9) <= maxTools (16): ainda deve ordenar de forma determinística
	PruneLLMRequestTools(req, "como está minha fatura?", HardMaxToolsPerTurn)

	got := make([]string, 0, len(req.Config.Tools[0].FunctionDeclarations))
	for _, fd := range req.Config.Tools[0].FunctionDeclarations {
		got = append(got, fd.Name)
	}
	want := []string{
		"ask_user_options",
		"load_memory",
		"transfer_to_agent",
		"finance_get_cards",
		"finance_get_summary",
		"calendar_create_event",
		"calendar_list_events",
		"hub_discover_actions",
		"web_search",
	}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("ordem inesperada:\n got: %v\nwant: %v", got, want)
	}
}

func TestWave2A_ApplyBeforeModelConfig_NoDuplicateVolatile(t *testing.T) {
	req := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			SystemInstruction: &genai.Content{
				Role:  "system",
				Parts: []*genai.Part{genai.NewPartFromText("SUBAGENT_INST")},
			},
		},
		Contents: []*genai.Content{
			genai.NewContentFromText("Oi", genai.RoleUser),
		},
	}

	ApplyBeforeModelConfig(req, "app_mobile", "auto", "STATIC_PROMPT", "VOLATILE_1")
	ApplyBeforeModelConfig(req, "app_mobile", "auto", "STATIC_PROMPT", "VOLATILE_2")

	if len(req.Contents) != 2 {
		t.Fatalf("esperava 2 conteúdos (sem duplicar bloco volátil), obteve %d", len(req.Contents))
	}
	if req.Contents[1].Parts[0].Text != "[CONTEXTO DO TURNO]\nVOLATILE_2" {
		t.Fatalf("esperava bloco substituído por VOLATILE_2, obteve %q", req.Contents[1].Parts[0].Text)
	}
}

func TestWave2A_UpdateMetaFromResponse_CachedTokensIn(t *testing.T) {
	meta := &TurnExecutionMeta{}
	resp := buildModelLLMResponseWithCache("gemini-2.5-flash", genai.FinishReasonStop, nil, 100, 20, 120, 75)
	updateMetaFromResponse(meta, "google", "gemini-2.5-flash", resp)
	updateMetaFromResponse(meta, "google", "gemini-2.5-flash", resp)
	if meta.CachedTokensIn != 150 {
		t.Fatalf("CachedTokensIn = %d, want 150", meta.CachedTokensIn)
	}
}

func TestWave2A_OpenAICompatLLM_CachedTokensSyncAndStream(t *testing.T) {
	// Sync
	srvSync := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, `{
			"model": "gpt-4o-mini",
			"choices": [{"finish_reason": "stop", "message": {"content": "ok"}}],
			"usage": {"prompt_tokens": 200, "completion_tokens": 10, "total_tokens": 210, "prompt_tokens_details": {"cached_tokens": 140}}
		}`)
	}))
	defer srvSync.Close()

	llmSync := NewOpenAICompatLLM("openai", "gpt-4o-mini", srvSync.URL, "sk-test")
	metaSync := &TurnExecutionMeta{}
	req := &model.LLMRequest{Contents: []*genai.Content{genai.NewContentFromText("oi", genai.RoleUser)}}
	for _, err := range llmSync.GenerateContent(WithTurnExecutionMeta(context.Background(), metaSync), req, false) {
		if err != nil {
			t.Fatalf("sync erro: %v", err)
		}
	}
	if metaSync.CachedTokensIn != 140 {
		t.Fatalf("sync CachedTokensIn = %d, want 140", metaSync.CachedTokensIn)
	}

	// Stream
	srvStream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = fmt.Fprint(w, "data: {\"model\":\"gpt-4o-mini\",\"choices\":[{\"delta\":{\"content\":\"ok\"},\"finish_reason\":\"stop\"}]}\n\n")
		_, _ = fmt.Fprint(w, "data: {\"model\":\"gpt-4o-mini\",\"choices\":[],\"usage\":{\"prompt_tokens\":180,\"completion_tokens\":8,\"prompt_tokens_details\":{\"cached_tokens\":120}}}\n\n")
		_, _ = fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer srvStream.Close()

	llmStream := NewOpenAICompatLLM("openai", "gpt-4o-mini", srvStream.URL, "sk-test")
	metaStream := &TurnExecutionMeta{}
	for _, err := range llmStream.GenerateContent(WithTurnExecutionMeta(context.Background(), metaStream), req, true) {
		if err != nil {
			t.Fatalf("stream erro: %v", err)
		}
	}
	if metaStream.CachedTokensIn != 120 {
		t.Fatalf("stream CachedTokensIn = %d, want 120", metaStream.CachedTokensIn)
	}
}

func TestWave2A_AnthropicLLM_CacheControlAndCachedTokens(t *testing.T) {
	var gotPayload map[string]any
	srvSync := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&gotPayload)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, `{
			"model": "claude-sonnet-4-20250514",
			"stop_reason": "end_turn",
			"content": [{"type": "text", "text": "ok"}],
			"usage": {"input_tokens": 90, "output_tokens": 15, "cache_read_input_tokens": 60}
		}`)
	}))
	defer srvSync.Close()

	llm := NewAnthropicLLM("claude-sonnet-4-20250514", "sk-ant-test", WithAnthropicBaseURL(srvSync.URL))
	req := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			SystemInstruction: &genai.Content{Parts: []*genai.Part{genai.NewPartFromText("STATIC_SYS")}},
			Tools: []*genai.Tool{{
				FunctionDeclarations: []*genai.FunctionDeclaration{
					{Name: "tool_a", Description: "A"},
					{Name: "tool_b", Description: "B"},
				},
			}},
		},
		Contents: []*genai.Content{genai.NewContentFromText("oi", genai.RoleUser)},
	}
	metaSync := &TurnExecutionMeta{}
	for _, err := range llm.GenerateContent(WithTurnExecutionMeta(context.Background(), metaSync), req, false) {
		if err != nil {
			t.Fatalf("anthropic sync erro: %v", err)
		}
	}
	sysBlocks, ok := gotPayload["system"].([]any)
	if !ok || len(sysBlocks) != 1 {
		t.Fatalf("system deveria ser slice de blocos, obteve %T: %+v", gotPayload["system"], gotPayload["system"])
	}
	firstSys, _ := sysBlocks[0].(map[string]any)
	if cc, _ := firstSys["cache_control"].(map[string]any); cc["type"] != "ephemeral" {
		t.Fatalf("system[0].cache_control esperado ephemeral, obteve %+v", firstSys["cache_control"])
	}
	toolsArr, _ := gotPayload["tools"].([]any)
	lastTool, _ := toolsArr[len(toolsArr)-1].(map[string]any)
	if cc, _ := lastTool["cache_control"].(map[string]any); cc["type"] != "ephemeral" {
		t.Fatalf("última tool deveria ter cache_control ephemeral, obteve %+v", lastTool["cache_control"])
	}
	if metaSync.CachedTokensIn != 60 {
		t.Fatalf("anthropic sync CachedTokensIn = %d, want 60", metaSync.CachedTokensIn)
	}

	// Stream
	srvStream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = fmt.Fprint(w, "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"model\":\"claude-sonnet-4-20250514\",\"usage\":{\"input_tokens\":50,\"output_tokens\":1,\"cache_read_input_tokens\":42}}}\n\n")
		_, _ = fmt.Fprint(w, "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\"}}\n\n")
		_, _ = fmt.Fprint(w, "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"ok\"}}\n\n")
		_, _ = fmt.Fprint(w, "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"},\"usage\":{\"output_tokens\":5}}\n\n")
		_, _ = fmt.Fprint(w, "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n")
	}))
	defer srvStream.Close()

	llmStream := NewAnthropicLLM("claude-sonnet-4-20250514", "sk-ant-test", WithAnthropicBaseURL(srvStream.URL))
	metaStream := &TurnExecutionMeta{}
	for _, err := range llmStream.GenerateContent(WithTurnExecutionMeta(context.Background(), metaStream), req, true) {
		if err != nil {
			t.Fatalf("anthropic stream erro: %v", err)
		}
	}
	if metaStream.CachedTokensIn != 42 {
		t.Fatalf("anthropic stream CachedTokensIn = %d, want 42", metaStream.CachedTokensIn)
	}
}

func TestWave2A_SQLiteSessionService_RollingSummaryPersistence(t *testing.T) {
	db, err := database.Open(t.TempDir() + "/test_summary.db")
	if err != nil {
		t.Fatalf("erro ao abrir sqlite: %v", err)
	}
	defer db.Close()
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES ('u1', 'User', 'u1@example.com', 'hash', datetime('now'), datetime('now'))`); err != nil {
		t.Fatalf("erro ao criar usuário: %v", err)
	}

	convRepo := repository.NewConversationStoreRepository(db)
	svc := NewSQLiteSessionService(convRepo)
	ctx := context.Background()

	createResp, err := svc.Create(ctx, &session.CreateRequest{
		AppName:   adkAppName,
		UserID:    "u1",
		SessionID: "t_summary_1",
	})
	if err != nil {
		t.Fatalf("Create erro: %v", err)
	}

	for i := 1; i <= 14; i++ {
		text := fmt.Sprintf("Mensagem %d", i)
		if i == 2 {
			text = "Orçamento aprovado de R$ 1.250,00 em https://exemplo.com/proposta"
		}
		ev := &session.Event{
			ID:     fmt.Sprintf("ev_%d", i),
			Author: "user",
			LLMResponse: model.LLMResponse{
				Content: genai.NewContentFromText(text, genai.RoleUser),
			},
		}
		if err := svc.AppendEvent(ctx, createResp.Session, ev); err != nil {
			t.Fatalf("AppendEvent %d erro: %v", i, err)
		}
	}

	summary := svc.GetRollingSummary(ctx, "u1", "t_summary_1")
	if summary == "" {
		t.Fatal("esperava rolling_summary preenchido após >12 eventos")
	}
	if len([]rune(summary)) > rollingSummaryMaxRunes {
		t.Fatalf("rolling_summary excedeu %d chars: %d", rollingSummaryMaxRunes, len([]rune(summary)))
	}
	if !strings.Contains(summary, "https://exemplo.com/proposta") || !strings.Contains(summary, "R$ 1.250,00") {
		t.Fatalf("rolling_summary perdeu URL ou valor do T2: %q", summary)
	}

	// Recarrega do SQLite em uma nova instância (simula restart/cache miss)
	svc2 := NewSQLiteSessionService(convRepo)
	getResp, err := svc2.Get(ctx, &session.GetRequest{
		AppName:   adkAppName,
		UserID:    "u1",
		SessionID: "t_summary_1",
	})
	if err != nil {
		t.Fatalf("Get após reload erro: %v", err)
	}
	if getResp.Session.Events().Len() == 0 {
		t.Fatal("esperava evento de resumo reinjetado ao recarregar do SQLite")
	}
	firstEv := getResp.Session.Events().At(0)
	if !isRollingSummaryEvent(firstEv) {
		t.Fatalf("primeiro evento deveria ser o resumo rolante, obteve %+v", firstEv)
	}
}
