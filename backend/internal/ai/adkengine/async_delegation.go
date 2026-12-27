package adkengine

import "strings"

// AsyncDelegationAckText é a confirmação rápida enviada em ~1s antes de
// concluir pesquisas profundas ou lotes pesados em segundo plano.
const AsyncDelegationAckText = "Estou levantando isso agora e te aviso assim que fechar."

// ShouldDelegateAsync identifica pedidos pesados de pesquisa profunda ou lotes
// grandes entre domínios que devem ser processados em segundo plano.
func ShouldDelegateAsync(message string) (reason string, ackText string, ok bool) {
	normalized := strings.Join(strings.Fields(strings.ToLower(strings.TrimSpace(message))), " ")
	if normalized == "" {
		return "", "", false
	}

	rules := []struct {
		marker string
		reason string
	}{
		{"pesquisa profunda", "pesquisa profunda"},
		{"deep research", "pesquisa profunda"},
		{"relatório completo", "relatório completo em lote"},
		{"relatorio completo", "relatório completo em lote"},
		{"auditoria completa", "auditoria completa"},
		{"varredura completa", "varredura completa"},
		{"levantamento completo", "levantamento completo"},
		{"cruze todos", "cruzamento amplo entre domínios"},
		{"compare todos", "comparação ampla em lote"},
		{"analise todos os", "análise em lote"},
		{"todos os domínios", "consulta multi-domínio em lote"},
		{"todos os dominios", "consulta multi-domínio em lote"},
		{"todas as faturas", "processamento em lote de faturas"},
		{"todos os emails", "processamento em lote de e-mails"},
	}

	for _, rule := range rules {
		if strings.Contains(normalized, rule.marker) {
			return rule.reason, AsyncDelegationAckText, true
		}
	}

	return "", "", false
}
