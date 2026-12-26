package finance

import "strings"

type brCatalogEntry struct {
	pattern    string
	name       string
	kind       string
	isVariable bool
}

var brRecurringCatalog = []brCatalogEntry{
	{"spotify", "Spotify", "subscription", false},
	{"amazon prime", "Amazon Prime", "subscription", false},
	{"prime video", "Amazon Prime", "subscription", false},
	{"google one", "Google One", "subscription", false},
	{"google storage", "Google One", "subscription", false},
	{"netflix", "Netflix", "subscription", false},
	{"youtube", "YouTube Premium", "subscription", false},
	{"disney", "Disney+", "subscription", false},
	{"globoplay", "Globoplay", "subscription", false},
	{"icloud", "iCloud", "subscription", false},
	{"smartfit", "Smart Fit", "subscription", false},
	{"smart fit", "Smart Fit", "subscription", false},
	{"wellhub", "Wellhub", "subscription", false},
	{"gympass", "Gympass", "subscription", false},
	{"totalpass", "TotalPass", "subscription", false},
	{"claro", "Claro", "telecom", true},
	{"nio", "Nio", "telecom", true},
	{"vivo", "Vivo", "telecom", true},
	{"tim ", "TIM", "telecom", true},
	{"oi fibra", "Oi Fibra", "telecom", true},
	{"brisanet", "Brisanet", "telecom", true},
	{"desktop", "Desktop Internet", "telecom", true},
	{"algar", "Algar", "telecom", true},
	{"unifique", "Unifique", "telecom", true},
	{"cpfl", "Energia (CPFL)", "utility", true},
	{"energisa", "Energia (Energisa)", "utility", true},
	{"celesc", "Energia (Celesc)", "utility", true},
	{"coelba", "Energia (Coelba)", "utility", true},
	{"celpe", "Energia (Celpe)", "utility", true},
	{"edp", "Energia (EDP)", "utility", true},
	{"enel", "Energia (Enel)", "utility", true},
	{"cemig", "Energia (Cemig)", "utility", true},
	{"copel", "Energia (Copel)", "utility", true},
	{"neoenergia", "Energia (Neoenergia)", "utility", true},
	{"equatorial", "Energia (Equatorial)", "utility", true},
	{"light", "Energia (Light)", "utility", true},
	{"energia", "Energia elétrica", "utility", true},
	{"cedae", "Água (Cedae)", "utility", true},
	{"compesa", "Água (Compesa)", "utility", true},
	{"casan", "Água (Casan)", "utility", true},
	{"corsan", "Água (Corsan)", "utility", true},
	{"saae", "Conta de água (SAAE)", "utility", true},
	{"sabesp", "Água (Sabesp)", "utility", true},
	{"copasa", "Água (Copasa)", "utility", true},
	{"sanepar", "Água (Sanepar)", "utility", true},
	{"embasa", "Água (Embasa)", "utility", true},
	{"cagece", "Água (Cagece)", "utility", true},
	{"caesb", "Água (Caesb)", "utility", true},
	{"agua", "Conta de água", "utility", true},
	{"água", "Conta de água", "utility", true},
	{"saneamento", "Conta de água", "utility", true},
	{"comgas", "Gás (Comgás)", "utility", true},
	{"unimed", "Plano de saúde (Unimed)", "utility", false},
	{"condominio", "Condomínio", "utility", true},
	{"condomínio", "Condomínio", "utility", true},
	{"aluguel", "Aluguel", "utility", false},
	{"gas", "Gás", "utility", true},
	{"gás", "Gás", "utility", true},
}

func matchBRCatalog(text string) (brCatalogEntry, bool) {
	tl := strings.ToLower(strings.TrimSpace(text))
	for _, entry := range brRecurringCatalog {
		if strings.Contains(tl, entry.pattern) {
			return entry, true
		}
	}
	return brCatalogEntry{}, false
}

func isGenericPaymentLabel(name string) bool {
	nl := strings.ToLower(strings.TrimSpace(name))
	return strings.Contains(nl, "pagto debito automatico") ||
		strings.Contains(nl, "debito automatico") ||
		strings.Contains(nl, "débito automático") ||
		strings.Contains(nl, "pgto debito") ||
		strings.Contains(nl, "pagamento efetuado")
}

func dueDaysClose(a, b int) bool {
	if a <= 0 || b <= 0 {
		return false
	}
	d := a - b
	if d < 0 {
		d = -d
	}
	return d <= 5 || d >= 26
}

// dedupeRecurringBills remove duplicados com mesmo valor exato (±1 centavo) e vencimento próximo (≤ 5 dias),
// sempre preferindo o lançamento mais descritivo (ex.: "cp parc shopping inter" sobre "Pagto Debito Automatico").
func dedupeRecurringBills(items []RecurringBill) []RecurringBill {
	out := make([]RecurringBill, 0, len(items))
	for _, cand := range items {
		if cand.Kind == "card_bill" {
			out = append(out, cand)
			continue
		}
		merged := false
		for i := range out {
			ex := out[i]
			if ex.Kind == "card_bill" {
				continue
			}
			sameAmt := absDiff(ex.ExpectedAmountCents, cand.ExpectedAmountCents) <= 1 && cand.ExpectedAmountCents > 0
			if sameAmt && dueDaysClose(ex.DueDay, cand.DueDay) {
				if isGenericPaymentLabel(ex.Name) && !isGenericPaymentLabel(cand.Name) {
					out[i] = cand
				}
				merged = true
				break
			}
		}
		if !merged {
			out = append(out, cand)
		}
	}
	return out
}
