package adkengine

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/service/toolsets"
)

type spyOpToolset struct {
	name domain.ToolsetName
	ops  []string
}

func (s *spyOpToolset) Name() domain.ToolsetName { return s.name }
func (s *spyOpToolset) Description() string      { return string(s.name) }
func (s *spyOpToolset) IsWriteOperation(_ string, _ json.RawMessage) (bool, bool, map[string]any) {
	return false, false, nil
}
func (s *spyOpToolset) Execute(_ context.Context, _ *domain.ToolExecutionContext, op string, _ json.RawMessage) (*domain.ToolExecutionResult, error) {
	s.ops = append(s.ops, op)
	return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: "ok " + op}, nil
}

func TestExtractLastUserText_IgnoresVolatileTurnContext(t *testing.T) {
	req := &model.LLMRequest{
		Contents: []*genai.Content{
			genai.NewContentFromText("E se eu quiser ir pro shopping rio anil?", genai.RoleUser),
			genai.NewContentFromText("[CONTEXTO DO TURNO]\n### CONTEXTO PESSOAL\n- Reunião na Avenida Litorânea", genai.RoleUser),
		},
	}

	gotLast := extractLastUserText(req)
	if gotLast != "e se eu quiser ir pro shopping rio anil?" {
		t.Fatalf("extractLastUserText deveria ignorar [CONTEXTO DO TURNO], obteve %q", gotLast)
	}

	gotTurn := resolveTurnUserText(nil, req)
	if strings.Contains(gotTurn, "avenida litorânea") || strings.Contains(gotTurn, "[contexto do turno]") {
		t.Fatalf("resolveTurnUserText não deveria incluir [CONTEXTO DO TURNO], obteve %q", gotTurn)
	}
}

func TestToolSelector_ShoppingRoutePrioritizesMapsOverAppSettings(t *testing.T) {
	relevant := inferRelevantToolsets("e se eu quiser ir pro shopping rio anil?")
	hasMaps := false
	hasAppSettings := false
	for _, ts := range relevant {
		if ts == domain.ToolsetMapsCommute {
			hasMaps = true
		}
		if ts == domain.ToolsetAppSettings {
			hasAppSettings = true
		}
	}
	if !hasMaps {
		t.Fatalf("esperava ToolsetMapsCommute para 'ir pro shopping rio anil', obteve %v", relevant)
	}
	if hasAppSettings {
		t.Fatalf("não esperava ToolsetAppSettings para rota de shopping, obteve %v", relevant)
	}

	relevantPra := inferRelevantToolsets("e se eu quiser ir pra avenida litorânea?")
	for _, ts := range relevantPra {
		if ts == domain.ToolsetAppSettings {
			t.Fatalf("'ir pra avenida litorânea' não deveria acionar ToolsetAppSettings: %v", relevantPra)
		}
	}

	decls := make([]*genai.FunctionDeclaration, 0, 16)
	for _, name := range []string{
		"app_set_theme", "app_open_screen", "app_set_ai_settings",
		"app_set_notification_pref", "app_set_privacy_setting",
		"calendar_list_events", "todo_list_todos",
		"maps_check_route", "maps_leave_alert",
	} {
		decls = append(decls, &genai.FunctionDeclaration{Name: name})
	}
	llmReq := &model.LLMRequest{
		Config: &genai.GenerateContentConfig{
			Tools: []*genai.Tool{{FunctionDeclarations: decls}},
		},
	}
	PruneLLMRequestTools(llmReq, "e se eu quiser ir pro shopping rio anil?", 4)
	kept := map[string]bool{}
	for _, fd := range llmReq.Config.Tools[0].FunctionDeclarations {
		kept[fd.Name] = true
	}
	if !kept["maps_check_route"] {
		t.Fatalf("PruneLLMRequestTools removeu maps_check_route: kept=%v", kept)
	}
}

func TestProbeAndFanOut_UseDomainToolsetOperationsAndSafeMaps(t *testing.T) {
	reg := toolsets.NewToolsetsRegistry()
	cal := &spyOpToolset{name: domain.ToolsetCalendar}
	tasks := &spyOpToolset{name: domain.ToolsetTaskPending}
	fin := &spyOpToolset{name: domain.ToolsetFinance}
	mem := &spyOpToolset{name: domain.ToolsetMemoryProfile}
	maps := &spyOpToolset{name: domain.ToolsetMapsCommute}
	reg.Register(cal)
	reg.Register(tasks)
	reg.Register(fin)
	reg.Register(mem)
	reg.Register(maps)

	dec := senso.Decision{
		Ready:      true,
		ActionRisk: "read_only",
		InvestigateSources: map[string]float32{
			"calendar": 0.95,
			"tasks":    0.95,
			"finance":  0.95,
			"memory":   0.95,
		},
	}
	execCtx := &domain.ToolExecutionContext{
		UserID:       "u1",
		UserLocation: &domain.GeoPoint{Lat: -2.54, Lng: -44.23},
	}
	_ = RunInvestigativeProbeWithDecision(context.Background(), dec, reg, execCtx, "agenda e dinheiro", nil)
	if len(cal.ops) != 1 || cal.ops[0] != "list_events" {
		t.Fatalf("probe calendar esperava op list_events, obteve %v", cal.ops)
	}
	if len(tasks.ops) != 1 || tasks.ops[0] != "list_todos" {
		t.Fatalf("probe tasks esperava op list_todos, obteve %v", tasks.ops)
	}
	if len(fin.ops) != 1 || fin.ops[0] != "get_summary" {
		t.Fatalf("probe finance esperava op get_summary, obteve %v", fin.ops)
	}
	if len(mem.ops) != 1 || mem.ops[0] != "search_memories" {
		t.Fatalf("probe memory esperava op search_memories, obteve %v", mem.ops)
	}

	_ = RunMultiDomainReadFanOut(context.Background(), dec, reg, execCtx, "como está minha agenda e o trânsito até o shopping?", nil, nil)
	if len(maps.ops) > 0 {
		t.Fatalf("fanout não deveria chamar maps_commute sem destino explícito estruturado: %v", maps.ops)
	}
}

func TestTryHandlePendingConfirmation_IgnoresQuestionAndStaleAbandonedPending(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "test_facade_conf.db"))
	if err != nil {
		t.Fatalf("falha ao abrir sqlite: %v", err)
	}
	defer db.Close()

	userRepo := repository.NewUserRepository(db)
	userID := "user-conf-reg-1"
	_ = userRepo.Create(&domain.User{
		ID: userID, Name: "André", Email: "andre@example.com", PasswordHash: "h",
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})
	convRepo := repository.NewConversationStoreRepository(db)
	_, _ = convRepo.GetOrCreateThread(context.Background(), userID, "app_mobile", "thread-maps")
	_, _ = convRepo.GetOrCreateThread(context.Background(), userID, "app_mobile", "thread-old")

	gate := service.NewConfirmationGateService(db)
	pendingSame, err := gate.CreatePending(context.Background(), &service.CreatePendingRequest{
		UserID:        userID,
		ThreadID:      "thread-maps",
		Channel:       "app_mobile",
		ToolsetName:   "task_and_pending_manager",
		Operation:     "delete_todo",
		ArgumentsJSON: `{"todo_id":"todo-1"}`,
		TTL:           30 * time.Minute,
	})
	if err != nil {
		t.Fatalf("falha ao criar pendência: %v", err)
	}

	facade := &ADKLoopFacade{
		cfg: FacadeConfig{
			ConfirmationGate: gate,
			ConvRepo:         convRepo,
		},
	}

	// 1. Frase iniciada com "Não entendi..." nunca pode cancelar a exclusão pendente
	resp, handled, err := facade.tryHandlePendingConfirmation(
		context.Background(),
		domain.UnifiedAssistantRequest{
			UserID:   userID,
			ThreadID: "thread-maps",
			Channel:  "app_mobile",
			Message:  "Não entendi por que trouxe o mapa da avenida litorânea",
		},
		userID, "thread-maps", "turn-q", time.Now().UTC(), nil,
	)
	if err != nil || handled || resp != nil {
		t.Fatalf("frase de dúvida iniciada com 'Não entendi...' não deveria ser interceptada: handled=%v resp=%+v err=%v", handled, resp, err)
	}
	stillPending, _ := gate.GetByID(context.Background(), pendingSame.ID, userID)
	if stillPending == nil || stillPending.Status != service.StatusSuspended {
		t.Fatalf("pendência deveria continuar SUSPENDED, obteve %+v", stillPending)
	}

	// 2. Se o usuário seguiu a conversa com outro turno na mesma thread, um "não" ou "sim" posterior
	// por texto não deve sequestrar a pendência abandonada anteriormente.
	_ = convRepo.CreateTurn(context.Background(), &repository.ConversationTurn{
		ID:        "turn-after-1",
		ThreadID:  "thread-maps",
		UserID:    userID,
		Channel:   "app_mobile",
		Role:      "user",
		Content:   "E se eu quiser ir pro shopping rio anil?",
		CreatedAt: pendingSame.CreatedAt.Add(2 * time.Second),
	})

	respStale, handledStale, errStale := facade.tryHandlePendingConfirmation(
		context.Background(),
		domain.UnifiedAssistantRequest{
			UserID:   userID,
			ThreadID: "thread-maps",
			Channel:  "app_mobile",
			Message:  "não",
		},
		userID, "thread-maps", "turn-stale", time.Now().UTC(), nil,
	)
	if errStale != nil || handledStale || respStale != nil {
		t.Fatalf("pendência abandonada após novo turno do usuário não deveria interceptar 'não': handled=%v resp=%+v err=%v", handledStale, respStale, errStale)
	}

	// 3. Clique explícito em rejeitar pelo ID ainda funciona normalmente
	respBtn, handledBtn, errBtn := facade.tryHandlePendingConfirmation(
		context.Background(),
		domain.UnifiedAssistantRequest{
			UserID:          userID,
			ThreadID:        "thread-maps",
			Channel:         "app_mobile",
			RejectPendingID: pendingSame.ID,
			Message:         "cancelar",
		},
		userID, "thread-maps", "turn-btn", time.Now().UTC(), nil,
	)
	if errBtn != nil || !handledBtn || respBtn == nil {
		t.Fatalf("RejectPendingID explícito deveria cancelar normalmente: handled=%v err=%v", handledBtn, errBtn)
	}
}
