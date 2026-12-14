package adkengine

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type mockBgNotifier struct {
	mu    sync.Mutex
	calls []string
}

func (m *mockBgNotifier) RecordProactiveNotification(_ context.Context, userID, channel, workerType, message string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.calls = append(m.calls, userID+"|"+channel+"|"+workerType+"|"+message)
	return nil
}

func TestM6_PlannerMultiStepVsSimple(t *testing.T) {
	simple := ClassifyTurnEffort("oi", "app_mobile", "")
	if plan := BuildExecutionPlan("oi", simple); plan != nil {
		t.Fatalf("esperava nil para turno simples, obteve %+v", plan)
	}

	multi := ClassifyTurnEffort("vê meu saldo e cria uma tarefa de pagar a fatura e avisa no whatsapp", "app_mobile", "")
	if !multi.NeedsPlanner {
		t.Fatalf("esperava NeedsPlanner=true para pedido multi-domínio")
	}
	plan := BuildExecutionPlan("vê meu saldo e cria uma tarefa de pagar a fatura e avisa no whatsapp", multi)
	if plan == nil || !plan.MultiStep || len(plan.Steps) < 2 {
		t.Fatalf("esperava plano multi-etapa válido, obteve %+v", plan)
	}
	if plan.ToJSON() == "" || plan.FormatPlanForContext() == "" {
		t.Fatalf("esperava serialização JSON e bloco de contexto não vazios")
	}
}

func TestM6_VerifierDetectsFalseConfirmationAndErrors(t *testing.T) {
	req := domain.UnifiedAssistantRequest{Message: "Marca reunião amanhã às 10h"}

	// Caso 1: resposta afirma agendamento sem tool executada -> falha na verificação
	res1 := VerifyTurnOutcome(req, nil, nil, false, "Pronto, agendei sua reunião para amanhã às 10h.")
	if res1.Passed || len(res1.MissingWriteActions) == 0 || res1.CorrectedAnswer == "" {
		t.Fatalf("esperava detecção de falsa confirmação, obteve %+v", res1)
	}

	// Caso 2: tool de escrita concluída -> passa
	res2 := VerifyTurnOutcome(req, nil, []domain.ExecutedTool{
		{Tool: "calendar_manager", Operation: "create_event", Status: "COMPLETED"},
	}, false, "Pronto, agendei sua reunião para amanhã às 10h.")
	if !res2.Passed {
		t.Fatalf("esperava verificação aprovada com tool concluída, obteve %+v", res2)
	}

	// Caso 3: requiresConf == true -> passa
	res3 := VerifyTurnOutcome(req, nil, nil, true, "Preparei o evento. Deseja confirmar?")
	if !res3.Passed {
		t.Fatalf("esperava verificação aprovada durante suspensão HITL")
	}

	// Caso 4: tool falhou com ERROR -> registra discrepância
	res4 := VerifyTurnOutcome(req, nil, []domain.ExecutedTool{
		{Tool: "calendar_manager", Operation: "create_event", Status: "ERROR"},
	}, false, "Tentei processar sua agenda.")
	if res4.Passed || len(res4.Discrepancies) == 0 {
		t.Fatalf("esperava discrepância quando tool retorna ERROR, obteve %+v", res4)
	}
}

func TestM6_BackgroundTaskManagerLifecycle(t *testing.T) {
	notifier := &mockBgNotifier{}
	mgr := NewBackgroundTaskManager(notifier, nil)

	id1 := mgr.Submit(context.Background(), "u1", "t1", "app_mobile", "Pesquisa longa", func(ctx context.Context, reportProgress func(string)) (string, error) {
		reportProgress("Coletando fontes...")
		time.Sleep(15 * time.Millisecond)
		return "Relatório concluído com 3 fontes.", nil
	})
	id2 := mgr.Submit(context.Background(), "u1", "t1", "app_mobile", "Exportação", func(ctx context.Context, reportProgress func(string)) (string, error) {
		return "", errors.New("falha simulada")
	})

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		t1, ok1 := mgr.Get(id1)
		t2, ok2 := mgr.Get(id2)
		if ok1 && ok2 && t1.Status == BgTaskCompleted && t2.Status == BgTaskFailed {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}

	t1, _ := mgr.Get(id1)
	if t1.Status != BgTaskCompleted || t1.Result == "" {
		t.Fatalf("esperava tarefa 1 concluída, obteve %+v", t1)
	}
	t2, _ := mgr.Get(id2)
	if t2.Status != BgTaskFailed || t2.Error == "" {
		t.Fatalf("esperava tarefa 2 falha, obteve %+v", t2)
	}
	if list := mgr.ListByUser("u1"); len(list) != 2 {
		t.Fatalf("esperava 2 tarefas para u1, obteve %d", len(list))
	}
	notifier.mu.Lock()
	nCalls := len(notifier.calls)
	notifier.mu.Unlock()
	if nCalls != 2 {
		t.Fatalf("esperava 2 notificações proativas, obteve %d", nCalls)
	}
}

func TestM6_StreamStepClassificationCoversSandboxAndWorkspace(t *testing.T) {
	if dom, lbl := ClassifyToolStep("code_sandbox"); dom != "sandbox" || lbl == "" {
		t.Fatalf("classificação inesperada para code_sandbox: %s / %s", dom, lbl)
	}
	if dom, lbl := ClassifyToolStep("google_workspace"); dom != "workspace" || lbl == "" {
		t.Fatalf("classificação inesperada para google_workspace: %s / %s", dom, lbl)
	}
}
