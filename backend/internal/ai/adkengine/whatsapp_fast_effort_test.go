package adkengine

import "testing"

func TestClassifyTurnEffort_WhatsAppPrefersFastLowLatency(t *testing.T) {
	// Saudação/mensagem simples no WhatsApp nunca deve ativar reasoning nem thinking budget.
	simple := ClassifyTurnEffort("oi", "whatsapp", "auto")
	if simple.ThinkingBudget != 0 {
		t.Errorf("whatsapp simples: esperava ThinkingBudget=0, obteve %d", simple.ThinkingBudget)
	}
	if simple.PreferReasoningModel {
		t.Errorf("whatsapp simples: não deveria preferir modelo de reasoning")
	}

	// Mesmo que venha override "high" ou "med" herdado do app, WhatsApp limita o teto de thinking.
	med := ClassifyTurnEffort("oi", "whatsapp", "med")
	if med.ThinkingBudget > 512 {
		t.Errorf("whatsapp com override med: esperava ThinkingBudget<=512, obteve %d", med.ThinkingBudget)
	}
	high := ClassifyTurnEffort("oi", "whatsapp", "high")
	if high.ThinkingBudget > 512 {
		t.Errorf("whatsapp com override high: esperava ThinkingBudget<=512, obteve %d", high.ThinkingBudget)
	}

	// Ação simples no WhatsApp usa thinking enxuto (256) e modelo rápido (não reasoning).
	action := ClassifyTurnEffort("crie uma tarefa de comprar café", "whatsapp", "auto")
	if action.ThinkingBudget != 256 {
		t.Errorf("whatsapp action: esperava ThinkingBudget=256, obteve %d", action.ThinkingBudget)
	}
	if action.PreferReasoningModel {
		t.Errorf("whatsapp action: não deveria preferir modelo de reasoning")
	}
}
