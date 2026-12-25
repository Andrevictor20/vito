package service

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestResolveExportFilter(t *testing.T) {
	now := time.Date(2026, 12, 25, 15, 0, 0, 0, time.UTC)

	fDefault, err := ResolveExportFilter(ExportFilterInput{}, now)
	if err != nil || fDefault.Period != domain.ExportPeriod90d || fDefault.From == nil || fDefault.To == nil {
		t.Fatalf("default filter inválido: %+v err=%v", fDefault, err)
	}

	f30, err := ResolveExportFilter(ExportFilterInput{Period: "30d"}, now)
	if err != nil || f30.Period != domain.ExportPeriod30d {
		t.Fatalf("30d inválido: %+v err=%v", f30, err)
	}

	fAll, err := ResolveExportFilter(ExportFilterInput{Period: "all"}, now)
	if err != nil || fAll.Period != domain.ExportPeriodAll || fAll.From != nil || fAll.To != nil {
		t.Fatalf("all inválido: %+v err=%v", fAll, err)
	}

	fCustom, err := ResolveExportFilter(ExportFilterInput{
		Period: "custom",
		From:   "2026-10-01",
		To:     "2026-10-31",
	}, now)
	if err != nil || fCustom.From == nil || fCustom.To == nil {
		t.Fatalf("custom inválido: %+v err=%v", fCustom, err)
	}
	if fCustom.From.Format("2006-01-02 15:04:05") != "2026-10-01 00:00:00" ||
		fCustom.To.Format("2006-01-02 15:04:05") != "2026-10-31 23:59:59" {
		t.Fatalf("bordas de data custom incorretas: from=%v to=%v", fCustom.From, fCustom.To)
	}

	if _, err := ResolveExportFilter(ExportFilterInput{
		Period: "custom",
		From:   "2026-12-01",
		To:     "2026-11-01",
	}, now); !errors.Is(err, ErrInvalidExportFilter) {
		t.Fatalf("esperava ErrInvalidExportFilter para from>to, obteve %v", err)
	}
}

func TestRenderLGPDExportPDF(t *testing.T) {
	now := time.Now().UTC()
	emptyBundle := &domain.LGPDExportBundle{
		RequestID:  "req-empty-1",
		Kind:       domain.ComplianceKindExportPDF,
		Status:     "completed",
		ExportedAt: now,
		Filter: domain.ExportFilter{
			Period: domain.ExportPeriod90d,
			Label:  "26/09/2026 a 25/12/2026 (últimos 90 dias)",
		},
		Data: domain.LGPDExportData{
			User: &domain.User{
				ID:        "u1",
				Name:      "André Souza",
				Email:     "andre@exemplo.com",
				CreatedAt: now,
			},
		},
	}

	pdfBytes, err := RenderLGPDExportPDF(emptyBundle)
	if err != nil {
		t.Fatalf("falha ao gerar PDF vazio: %v", err)
	}
	if !bytes.HasPrefix(pdfBytes, []byte("%PDF-")) || len(pdfBytes) < 500 {
		t.Fatalf("PDF inválido gerado: len=%d", len(pdfBytes))
	}

	fullBundle := &domain.LGPDExportBundle{
		RequestID:  "req-full-2",
		Kind:       domain.ComplianceKindExportPDF,
		Status:     "completed",
		ExportedAt: now,
		Filter: domain.ExportFilter{
			Period: domain.ExportPeriodAll,
			Label:  "Todo o histórico desde o início",
		},
		Data: domain.LGPDExportData{
			User: &domain.User{ID: "u1", Name: "André Souza", Email: "andre@exemplo.com", CreatedAt: now},
			FinanceAccounts: []domain.ExportedFinanceAccount{
				{ID: "a1", InstitutionName: "Nubank", AccountType: "BANK", Name: "Conta Corrente", Balance: 3420.50, CurrencyCode: "BRL"},
			},
			FinanceTransactions: []domain.ExportedFinanceTransaction{
				{ID: "t1", Description: "Supermercado Pão de Açúcar", Amount: -189.90, Category: "Alimentação", OccurredAt: now},
			},
			Events: []domain.Event{
				{ID: "e1", Title: "Reunião trimestral", Location: "Meet", Category: "Trabalho", StartAt: now},
			},
			Todos: []domain.Todo{
				{ID: "td1", Title: "Revisar metas financeiras", Status: "pending", Category: "Finanças", CreatedAt: now},
			},
			Memories: []domain.Memory{
				{ID: "m1", Content: "Prefere reuniões pela manhã.", Category: "preference", CreatedAt: now},
			},
			ChatMessages: []domain.ExportedChatMessage{
				{ID: "cm1", Sender: "user", Text: "Como estão meus gastos este mês?", CreatedAt: now},
			},
			ChatMessagesCount: 1,
		},
	}

	fullBytes, err := RenderLGPDExportPDF(fullBundle)
	if err != nil {
		t.Fatalf("falha ao gerar PDF populado: %v", err)
	}
	if !bytes.HasPrefix(fullBytes, []byte("%PDF-")) || len(fullBytes) <= len(pdfBytes) {
		t.Fatalf("PDF populado deveria ser maior que vazio: full=%d empty=%d", len(fullBytes), len(pdfBytes))
	}
}

func TestExportPDFTokenValidation(t *testing.T) {
	svc := NewStoreComplianceService(nil)
	if _, _, err := svc.RenderExportPDFByToken(context.Background(), "token-inexistente"); !errors.Is(err, ErrExportTokenInvalid) {
		t.Fatalf("esperava ErrExportTokenInvalid, obteve %v", err)
	}
}
