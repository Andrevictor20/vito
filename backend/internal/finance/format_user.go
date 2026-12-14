package finance

import (
	"fmt"
	"math"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// formatBRL formata um valor numérico no padrão monetário brasileiro (ex.: R$ 1.750,23).
func formatBRL(v float64) string {
	neg := v < 0
	abs := math.Abs(v)
	cents := int64(math.Round(abs * 100))
	intPart := cents / 100
	fracPart := cents % 100

	intStr := fmt.Sprintf("%d", intPart)
	if len(intStr) > 3 {
		var chunks []string
		for len(intStr) > 3 {
			chunks = append([]string{intStr[len(intStr)-3:]}, chunks...)
			intStr = intStr[:len(intStr)-3]
		}
		chunks = append([]string{intStr}, chunks...)
		intStr = strings.Join(chunks, ".")
	}
	if neg {
		return fmt.Sprintf("-R$ %s,%02d", intStr, fracPart)
	}
	return fmt.Sprintf("R$ %s,%02d", intStr, fracPart)
}

var legalSuffixes = []string{
	" - Instituição de Pagamento",
	" - instituicao de pagamento",
	" Instituição de Pagamento",
	" S.A.",
	" S/A",
	" LTDA.",
	" LTDA",
}

// cleanBankLabel remove sufixos jurídicos e normaliza nomes totalmente em maiúsculas.
func cleanBankLabel(raw string) string {
	s := sanitizeFinanceText(strings.TrimSpace(raw))
	if s == "" {
		return ""
	}
	for _, suf := range legalSuffixes {
		if idx := strings.Index(strings.ToLower(s), strings.ToLower(suf)); idx >= 0 {
			s = strings.TrimSpace(s[:idx] + s[idx+len(suf):])
		}
	}
	s = strings.Trim(s, " -·")
	if s != "" && s == strings.ToUpper(s) {
		words := strings.Fields(strings.ToLower(s))
		for i, w := range words {
			runes := []rune(w)
			if len(runes) > 0 {
				runes[0] = []rune(strings.ToUpper(string(runes[0])))[0]
				words[i] = string(runes)
			}
		}
		s = strings.Join(words, " ")
	}
	return s
}

func formatAccountTypePT(t domain.AccountType) string {
	switch strings.ToUpper(strings.TrimSpace(string(t))) {
	case "BANK":
		return "Conta"
	case "CREDIT":
		return "Cartão de crédito"
	case "INVESTMENT":
		return "Investimento"
	case "CASH":
		return "Dinheiro"
	default:
		return "Conta"
	}
}

// formatAccountDisplay gera um rótulo amigável e sem IDs técnicos, evitando duplicação entre nome e banco.
func formatAccountDisplay(acc domain.FinanceAccount) string {
	name := cleanBankLabel(acc.Name)
	inst := cleanBankLabel(acc.InstitutionName)
	typeLabel := formatAccountTypePT(acc.AccountType)

	if name == "" && inst == "" {
		return fmt.Sprintf("**%s**", typeLabel)
	}
	if name == "" {
		return fmt.Sprintf("**%s** (%s)", inst, typeLabel)
	}
	if inst == "" || strings.EqualFold(name, inst) || strings.Contains(strings.ToLower(name), strings.ToLower(inst)) {
		if strings.Contains(strings.ToLower(name), "conta") || strings.Contains(strings.ToLower(name), "cartão") {
			return fmt.Sprintf("**%s**", name)
		}
		return fmt.Sprintf("**%s** (%s)", name, typeLabel)
	}
	if strings.Contains(strings.ToLower(name), "conta") || strings.Contains(strings.ToLower(name), "cartão") {
		return fmt.Sprintf("**%s** · %s", name, inst)
	}
	return fmt.Sprintf("**%s** (%s · %s)", name, inst, typeLabel)
}

func formatFrequencyPT(freq string) string {
	switch strings.ToLower(strings.TrimSpace(freq)) {
	case "monthly", "mensal":
		return "mensal"
	case "weekly", "semanal":
		return "semanal"
	case "yearly", "annual", "anual":
		return "anual"
	default:
		return strings.TrimSpace(freq)
	}
}

func formatLimitScopePT(scope domain.SpendingLimitScope) string {
	switch strings.ToUpper(strings.TrimSpace(string(scope))) {
	case "CATEGORY":
		return "Categoria"
	case "ACCOUNT":
		return "Conta"
	case "MERCHANT":
		return "Estabelecimento"
	case "GLOBAL":
		return "Geral"
	default:
		return "Limite"
	}
}

func formatBudgetKindPT(kind domain.BudgetKind) string {
	switch strings.ToLower(strings.TrimSpace(string(kind))) {
	case "budget", "category_limit":
		return "Orçamento"
	case "goal", "savings_goal":
		return "Meta"
	default:
		return "Meta"
	}
}
