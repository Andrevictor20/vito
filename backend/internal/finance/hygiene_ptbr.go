package finance

import (
	"regexp"
	"strings"
	"unicode"
)

// ClosedCategoriesPTBR define a taxonomia fechada de 10 categorias PT-BR do Plano 02.
var ClosedCategoriesPTBR = []string{
	"Alimentação",
	"Mercado",
	"Transporte",
	"Moradia",
	"Saúde",
	"Assinaturas",
	"Lazer",
	"Compras",
	"Educação",
	"Outros",
}

type merchantRule struct {
	re   *regexp.Regexp
	repl string
}

var merchantCleanRules = []merchantRule{
	{regexp.MustCompile(`(?i)^compra\s+no\s+(?:d[eé]bito|cr[eé]dito)\s*\|\s*`), ""},
	{regexp.MustCompile(`(?i)^transfer[eê]ncia\s+recebida\s*\|\s*`), "Pix recebido · "},
	{regexp.MustCompile(`(?i)^transfer[eê]ncia\s+enviada(?:\s+pelo\s+pix)?\s*\|\s*`), "Pix · "},
	{regexp.MustCompile(`(?i)^(?:di|dl|pag|mp|ec|sq|eebanx)\s*\*\s*`), ""},
	{regexp.MustCompile(`(?i)\binfpay\s*\*\s*`), ""},
	{regexp.MustCompile(`(?i)^uber\s*\*?\s*(?:trip|rides|eats|help|pending).*$`), "Uber"},
	{regexp.MustCompile(`(?i)^uberrides.*$`), "Uber"},
	{regexp.MustCompile(`(?i)^ifd\s*\*\s*.*$`), "iFood"},
	{regexp.MustCompile(`(?i)^ifood\b.*$`), "iFood"},
	{regexp.MustCompile(`(?i)^pag\s*\*\s*`), ""},
	{regexp.MustCompile(`(?i)^nu\s+pagamentos(?:\s+s\.?a\.?)?.*$`), "Nubank"},
	{regexp.MustCompile(`(?i)^banco\s+inter(?:\s+s\.?a\.?)?.*$`), "Inter"},
	{regexp.MustCompile(`(?i)^amazon\s*(?:prime|br|mktplc).*$`), "Amazon Prime"},
	{regexp.MustCompile(`(?i)^google\s*(?:\*\s*)?(?:one|storage|google one).*$`), "Google One"},
	{regexp.MustCompile(`(?i)^spotify\b.*$`), "Spotify"},
	{regexp.MustCompile(`(?i)^netflix\b.*$`), "Netflix"},
	{regexp.MustCompile(`(?i)^claro\s*(?:residencial|internet|movel|tv)?\b.*$`), "Claro"},
	{regexp.MustCompile(`(?i)^drogaria\s+s(?:a|ã)o\s+paulo.*$`), "Drogaria São Paulo"},
}

var trailingNoiseRe = regexp.MustCompile(`\s*[-•*]+\s*$`)
var multiSpaceRe = regexp.MustCompile(`\s+`)

// CleanMerchantNamePTBR remove ruídos bancários e devolve nome limpo e legível.
func CleanMerchantNamePTBR(raw string) string {
	orig := strings.TrimSpace(raw)
	if orig == "" {
		return "Movimentação"
	}
	cleaned := multiSpaceRe.ReplaceAllString(orig, " ")
	for _, r := range merchantCleanRules {
		if r.re.MatchString(cleaned) {
			cleaned = strings.TrimSpace(r.re.ReplaceAllString(cleaned, r.repl))
		}
	}
	cleaned = strings.TrimSpace(trailingNoiseRe.ReplaceAllString(cleaned, ""))
	if cleaned == "" {
		return orig
	}
	if cleaned == strings.ToUpper(cleaned) && len([]rune(cleaned)) > 4 {
		cleaned = titleCasePTBR(cleaned)
	}
	return cleaned
}

func titleCasePTBR(s string) string {
	lower := strings.ToLower(s)
	var b strings.Builder
	b.Grow(len(lower))
	startWord := true
	for _, r := range lower {
		if unicode.IsSpace(r) || r == '-' || r == '/' {
			startWord = true
			b.WriteRune(r)
			continue
		}
		if startWord {
			b.WriteRune(unicode.ToUpper(r))
			startWord = false
		} else {
			b.WriteRune(r)
		}
	}
	return b.String()
}

var categoryExactMap = map[string]string{
	"groceries":             "Mercado",
	"supermarket":           "Mercado",
	"mercado":               "Mercado",
	"supermercado":          "Mercado",
	"taxi and ride-hailing": "Transporte",
	"transportation":        "Transporte",
	"transport":             "Transporte",
	"transporte":            "Transporte",
	"ride":                  "Transporte",
	"fuel":                  "Transporte",
	"gas station":           "Transporte",
	"parking":               "Transporte",
	"restaurants":           "Alimentação",
	"restaurant":            "Alimentação",
	"food":                  "Alimentação",
	"alimentação":           "Alimentação",
	"alimentacao":           "Alimentação",
	"dining":                "Alimentação",
	"restaurantes":          "Alimentação",
	"delivery":              "Alimentação",
	"pharmacy":              "Saúde",
	"health":                "Saúde",
	"healthcare":            "Saúde",
	"saúde":                 "Saúde",
	"saude":                 "Saúde",
	"medical":               "Saúde",
	"subscriptions":         "Assinaturas",
	"subscription":          "Assinaturas",
	"assinaturas":           "Assinaturas",
	"digital":               "Assinaturas",
	"streaming":             "Assinaturas",
	"video streaming":       "Assinaturas",
	"music streaming":       "Assinaturas",
	"telecommunications":    "Moradia",
	"internet":              "Moradia",
	"telecom":               "Moradia",
	"housing":               "Moradia",
	"utilities":             "Moradia",
	"moradia":               "Moradia",
	"rent":                  "Moradia",
	"energia":               "Moradia",
	"agua":                  "Moradia",
	"água":                  "Moradia",
	"entertainment":         "Lazer",
	"lazer":                 "Lazer",
	"leisure":               "Lazer",
	"movies":                "Lazer",
	"shopping":              "Compras",
	"compras":               "Compras",
	"retail":                "Compras",
	"clothing":              "Compras",
	"school":                "Educação",
	"education":             "Educação",
	"educação":              "Educação",
	"educacao":              "Educação",
	"books":                 "Educação",
}

// MapCategoryClosedPTBR mapeia qualquer categoria Pluggy ou PT-BR para uma das 10 categorias fechadas.
func MapCategoryClosedPTBR(rawCategory, merchantClean string) string {
	key := strings.ToLower(strings.TrimSpace(rawCategory))
	if pt, ok := categoryExactMap[key]; ok {
		return pt
	}
	for en, pt := range categoryExactMap {
		if key != "" && strings.Contains(key, en) {
			return pt
		}
	}

	// Inferência leve por estabelecimento conhecido quando a categoria vier vazia/genérica.
	ml := strings.ToLower(merchantClean)
	switch {
	case strings.Contains(ml, "uber") || strings.Contains(ml, "99"):
		return "Transporte"
	case strings.Contains(ml, "ifood") || strings.Contains(ml, "rappi"):
		return "Alimentação"
	case strings.Contains(ml, "spotify") || strings.Contains(ml, "netflix") ||
		strings.Contains(ml, "google one") || strings.Contains(ml, "amazon prime"):
		return "Assinaturas"
	case strings.Contains(ml, "drogaria") || strings.Contains(ml, "farmacia") || strings.Contains(ml, "farmácia"):
		return "Saúde"
	case strings.Contains(ml, "claro") || strings.Contains(ml, "nio") || strings.Contains(ml, "vivo") ||
		strings.Contains(ml, "tim") || strings.Contains(ml, "enel") || strings.Contains(ml, "sabesp") ||
		strings.Contains(ml, "cemig") || strings.Contains(ml, "copasa") || strings.Contains(ml, "energia") ||
		strings.Contains(ml, "água") || strings.Contains(ml, "agua") || strings.Contains(ml, "condom"):
		return "Moradia"
	case strings.Contains(ml, "mercado") || strings.Contains(ml, "carrefour") || strings.Contains(ml, "pao de acucar"):
		return "Mercado"
	}
	return "Outros"
}

// IsBillPaymentKeyword detecta pagamento de fatura por texto determinístico (fallback de 1 ponta).
func IsBillPaymentKeyword(desc, cat string) bool {
	d := strings.ToLower(desc)
	c := strings.ToLower(cat)
	if strings.Contains(c, "credit card payment") || strings.Contains(c, "pagamento de fatura") {
		return true
	}
	keywords := []string{
		"pagamento de fatura",
		"pagamento fatura",
		"pgto fatura",
		"pagto fatura",
		"fatura cartao",
		"fatura cartão",
		"pagamento efetuado",
		"debito automatico fatura",
		"débito automático fatura",
	}
	for _, kw := range keywords {
		if strings.Contains(d, kw) {
			return true
		}
	}
	return false
}

// IsInternalTransferKeyword detecta transferência interna por texto ou CPF/nome do próprio titular.
func IsInternalTransferKeyword(desc, cat string, selfIdentifiers []string) bool {
	d := strings.ToLower(desc)
	c := strings.ToLower(cat)
	if strings.Contains(c, "same person transfer") ||
		strings.Contains(c, "internal transfer") ||
		strings.Contains(c, "transferência interna") {
		return true
	}
	for _, kw := range []string{
		"transferência interna",
		"transferencia interna",
		"mesma titularidade",
		"entre contas proprias",
		"entre contas próprias",
	} {
		if strings.Contains(d, kw) {
			return true
		}
	}
	if strings.Contains(d, "pix") || strings.Contains(d, "transf") {
		dDigits := onlyDigits(d)
		for _, id := range selfIdentifiers {
			idTrim := strings.ToLower(strings.TrimSpace(id))
			if idTrim == "" {
				continue
			}
			idDigits := onlyDigits(idTrim)
			if len(idDigits) >= 11 && strings.Contains(dDigits, idDigits) {
				return true
			}
			if len([]rune(idTrim)) >= 5 && strings.Contains(d, idTrim) {
				return true
			}
		}
	}
	return false
}

func onlyDigits(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// NormalizeIssuerShortName simplifica razões sociais de bancos/emissores.
func NormalizeIssuerShortName(raw string) string {
	s := strings.TrimSpace(raw)
	sl := strings.ToLower(s)
	switch {
	case sl == "" || sl == "meu pluggy" || sl == "meupluggy" || sl == "pluggy":
		return ""
	case strings.Contains(sl, "nu pagamentos") || strings.Contains(sl, "nubank"):
		return "Nubank"
	case strings.Contains(sl, "banco inter") || sl == "inter":
		return "Inter"
	default:
		return CleanMerchantNamePTBR(s)
	}
}

var categoryPTBRMap = map[string]string{
	"transfers":       "Transferências",
	"transfer":        "Transferência",
	"food":            "Alimentação",
	"food & drink":    "Alimentação",
	"groceries":       "Mercado",
	"transport":       "Transporte",
	"transportation":  "Transporte",
	"housing":         "Moradia",
	"health":          "Saúde",
	"healthcare":      "Saúde",
	"subscriptions":   "Assinaturas",
	"entertainment":   "Lazer",
	"shopping":        "Compras",
	"education":       "Educação",
	"other":           "Outros",
	"others":          "Outros",
	"salary":          "Salário",
	"investments":     "Investimentos",
	"taxes":           "Impostos",
	"utilities":       "Contas",
	"bills":           "Contas",
	"services":        "Serviços",
	"travel":          "Viagem",
}

// TranslateCategoryPTBR traduz nomes de categorias em inglês (ex: Pluggy) para PT-BR.
func TranslateCategoryPTBR(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "Outros"
	}
	if mapped, ok := categoryPTBRMap[strings.ToLower(trimmed)]; ok {
		return mapped
	}
	return trimmed
}
