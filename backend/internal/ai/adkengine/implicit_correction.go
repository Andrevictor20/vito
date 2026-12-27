package adkengine

import (
	"fmt"
	"strings"
)

// ImplicitCorrection representa uma correção explícita detectada no turno (0 tokens) para aprendizado contínuo.
type ImplicitCorrection struct {
	Category string
	RuleText string
}

// DetectImplicitCorrection identifica correções de estilo, pessoas ou finanças feitas pelo usuário no chat.
func DetectImplicitCorrection(text string) (ImplicitCorrection, bool) {
	raw := strings.TrimSpace(text)
	if raw == "" {
		return ImplicitCorrection{}, false
	}
	low := strings.ToLower(raw)

	switch {
	case strings.Contains(low, "fala mais curto") || strings.Contains(low, "seja mais curto") || strings.Contains(low, "mais direto"):
		return ImplicitCorrection{Category: "estilo", RuleText: "Preferência do usuário: respostas mais curtas e diretas."}, true
	case strings.Contains(low, "sem gíria") || strings.Contains(low, "sem giria") || strings.Contains(low, "menos gíria") || strings.Contains(low, "para de falar mano"):
		return ImplicitCorrection{Category: "estilo", RuleText: "Preferência do usuário: evitar gírias e manter PT-BR cordial e limpo."}, true
	case strings.Contains(low, "não conta esse gasto") || strings.Contains(low, "nao conta esse gasto") || strings.Contains(low, "ignora esse gasto"):
		return ImplicitCorrection{Category: "financas", RuleText: fmt.Sprintf("Correção financeira informada pelo usuário: %s", raw)}, true
	case strings.Contains(low, "é do trabalho") || strings.Contains(low, "e do trabalho") || strings.Contains(low, "é da família") || strings.Contains(low, "e da familia"):
		return ImplicitCorrection{Category: "pessoa", RuleText: fmt.Sprintf("Vínculo de contato informado pelo usuário: %s", raw)}, true
	default:
		return ImplicitCorrection{}, false
	}
}

// FormatCorrectionHint formata a correção para injeção no contexto volátil do turno (com transparência de aprendizado).
func (c ImplicitCorrection) FormatCorrectionHint() string {
	if c.RuleText == "" {
		return ""
	}
	return fmt.Sprintf("### APRENDIZADO IMPLÍCITO DETECTADO\n- [%s] %s\n- Aplique já nesta resposta e confirme de forma natural em 1 frase que anotou a preferência (lembrando que pode desfazer em 'Memória do Vito').", c.Category, c.RuleText)
}
